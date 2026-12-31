"""Compare local, pinned Spyrm and Pythia CLIs. Synthetic fixtures and a CLINC150 subset."""
import argparse
import hashlib
import json
import os
import random
import subprocess
import sys
import time
from pathlib import Path

# Each column is a paraphrase. The last six columns are the blind test.
GROUPS = {
    "billing": [
        "I need my invoice", "Explain this charge", "Send a receipt", "My bill is wrong",
        "I paid twice", "Where is the invoice", "I need a payment plan", "Two charges appeared",
        "Please send a bill", "I was charged extra", "Can I pay monthly", "Email the receipt",
        "I got a duplicate charge", "Can you check the amount billed", "Why was I charged again",
        "My statement shows two payments", "The tax on my invoice looks odd",
        "Is there a receipt for my last payment", "Can I split my bill",
        "This charge is higher than agreed", "When is the balance due"
    ],
    "delivery": [
        "My order is late", "Track this package", "When will it arrive", "Where is the parcel",
        "Check my delivery", "Change my shipping address", "The package never came", "My parcel is lost",
        "Has it shipped yet", "Send me a tracking link", "Can I reroute this shipment", "Where is my order",
        "Check the tracking number", "My package is missing", "Is my order on time",
        "The courier went to another house", "My tracking has not moved",
        "No parcel at my door yet", "Has the warehouse sent my order",
        "Please change the delivery day", "Why is my shipment delayed"
    ],
    "access": [
        "Reset my password", "I cannot sign in", "Unlock this account", "My login failed",
        "I forgot my password", "Missing login code", "Restore access", "My account is locked",
        "Send a new sign in link", "Change my password", "Cannot log in", "Login is broken",
        "The password is invalid", "I have trouble signing in", "Need a login link",
        "The reset email never arrived", "My verification code expired",
        "Please help me get into my account", "The sign in screen is stuck",
        "I lost access after changing phones", "Can you clear my login lock"
    ],
    "returns": [
        "Can I return these shoes", "I want a refund", "Exchange my coat", "Send a return label",
        "How can I send it back", "Refund my order", "Can I swap this", "Return this item",
        "The size is wrong please exchange it", "I need a replacement", "Start a refund", "What is the return policy",
        "I want to return my bag", "I need an exchange", "Send me a refund please",
        "Can I swap the jacket for a large", "How long do refunds take",
        "Do you accept opened returns", "Where do I mail this back",
        "This arrived broken and needs replacing", "Please refund the damaged mug"
    ]
}
NAMES = "Anna Jack Maya Alex Rose Ben Sara Luke James Sam Amy Noah Grace Paul Jane Mark Leo Emma John Kate Max".split()
SEEDS = [42, 91, 137]


def notice_splits():
    # Recombine a known city and departure time in a held-out announcement.
    cities = "Paris London Madrid Rome Berlin Boston Denver Tokyo Toronto Lisbon Miami Cairo".split()
    times = "one two three four five six seven".split()
    out = [[], [], []]
    for i, city in enumerate(cities):
        for j in range(7):
            hour = times[(i+j)%7]
            out[int(j >= 4) + int(j >= 5)].append({
                "prompt": f"Departure: {hour} pm\nCity: {city}\nAnnouncement:",
                "completion": f" The train to {city} leaves at {hour} pm."})
    for rows in out:
        random.Random(2207).shuffle(rows)
    assert [len(x) for x in out] == [48,12,24]
    assert all(len({x[k] for rows in out for x in rows}) == 84 for k in ("prompt","completion"))
    return out


def splits(task="tickets"):
    if task == "travel":
        # Deterministic sample from the existing CLINC150 splits. The
        # benchmark tests closed-set routing, so it excludes OOS messages.
        raw = json.loads((Path(__file__).resolve().parents[1]/'datasets/travel.json').read_text())
        labels = sorted({label for _, label in raw['train']})
        out = []
        for part, count in [('train', 6), ('val', 2), ('test', 3)]:
            rows = []
            rng = random.Random(2207)
            for label in labels:
                texts = [text for text, y in raw[part] if y == label]
                for text in rng.sample(texts, count):
                    rows.append({'prompt': f"Request: {text}\nIntent:", 'completion': ' '+label})
            rng.shuffle(rows)
            out.append(rows[:12] if part == 'val' else rows)
        assert [len(x) for x in out] == [48,12,24]
        assert len({r['prompt'] for rows in out for r in rows}) == 84
        return out
    if task == "notice":
        return notice_splits()
    out = [[], [], []]
    for i, (tag, phrases) in enumerate(GROUPS.items()):
        for j, phrase in enumerate(phrases):
            name = NAMES[(j + 5*i) % len(NAMES)]
            out[int(j >= 12) + int(j >= 15)].append({
                "prompt": f"Name: {name}\nTicket: {phrase}\nDesk | Name:",
                "completion": f" {tag} | {name}"})
    for rows in out:
        random.Random(2207).shuffle(rows)
    assert [len(x) for x in out] == [48,12,24]
    assert all(len({x[k] for rows in out for x in rows}) == 84 for k in ("prompt","completion"))
    return out


def dump(rows):
    return "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows)


def prepare(d, task):
    d.mkdir(exist_ok=True, parents=True)
    tr, val, test = splits(task)
    for name, rows in [('train', tr), ('validation', val), ('corpus', tr+val),
                       ('prompts', [{"prompt": r["prompt"]} for r in test])]:
        p = d / (name+'.jsonl')
        content = dump(rows)
        if p.exists() and p.read_text() != content:
            raise ValueError('Use a new folder for a different benchmark.')
        p.write_text(content)
    return hashlib.sha256(dump(tr+val+test).encode()).hexdigest()


def score(predictions, task="tickets"):
    test = splits(task)[-1]
    if len(predictions) != len(test):
        raise ValueError("Incomplete generations.")
    if task != 'tickets':
        return dict(exact=sum(p.strip()==r['completion'].strip() for r,p in zip(test,predictions)),total=len(test))
    exact = desk = customer = 0
    for r, pred in zip(test,predictions):
        target = r['completion'].strip()
        gold = target.split(' | ')
        parts = [p.strip() for p in pred.strip().split('|')]
        exact += pred.strip() == target
        desk += parts[0] == gold[0]
        customer += len(parts) == 2 and parts[1] == gold[1]
    return dict(exact=exact, desk=desk, customer=customer, total=len(test))


def invoke(args, logfile, timeout=600):
    env = {**os.environ, "PYTHONDONTWRITEBYTECODE":"1", "HF_HUB_OFFLINE":"1", "TOKENIZERS_PARALLELISM":"false"}
    start = time.monotonic()
    with logfile.open("a") as f:
        result = subprocess.run(list(map(str,args)), capture_output=True, timeout=timeout, env=env, text=True)
        seconds = time.monotonic() - start
        f.write(result.stderr+'\n')
        if result.returncode:
            # The local trainer emits structured errors on stdout.
            f.write(result.stdout[-2048:] + '\n')
            raise RuntimeError(f"{args[0]} exited {result.returncode}. See {logfile}.")
        return result.stdout, seconds


def run(args):
    targets = getattr(args, 'targets', 'attn')
    fixed = getattr(args, 'fixed_lr', False)
    if fixed and (args.engine != 'spyrm' or targets != 'all'):
        raise ValueError('--fixed-lr is a separate seven-projection Spyrm MLX check.')
    if targets == 'all' and not (args.engine == 'spyrm' or
                                 (args.engine == 'pythia' and args.pythia_version == '1.9.0')):
        raise ValueError('--targets all requires Spyrm MLX or Pythia 1.9.0.')
    d = args.work.resolve()
    digest = prepare(d,args.task)
    name = args.engine
    device = ["--gpu","--weights","f16"] if args.device=="gpu" else ["--cpu"]
    if name == 'prepare':
        print(digest)
        return
    base = args.base.resolve(strict=True)
    model_digest = hashlib.sha256()
    with (base/'model.safetensors').open('rb') as fp:
        for chunk in iter(lambda:fp.read(1048576),b''):
            model_digest.update(chunk)
    torch = name == 'spyrm-torch'
    runtime = 'cpu' if torch else args.device
    if torch and args.device == 'gpu':
        import torch as backend
        from torch_lora import devices
        runtime = next((d for d in devices(backend) if d != 'cpu'), None)
        if not runtime:
            raise ValueError('No PyTorch accelerator detected. Use --device cpu for a CPU report.')
    script = Path(__file__).resolve().with_name('torch_lora.py' if torch else 'generate.py')
    if name == 'pythia':
        version = subprocess.check_output([args.pythia, '--version'], text=True).strip()
        if version != 'pythia ' + args.pythia_version:
            raise ValueError('Expected Pythia ' + args.pythia_version + '.')
    for seed in args.seeds:
        prefix = name + '-all' if targets == 'all' else name
        if fixed:
            prefix += '-fixed'
        out = d/f"{prefix}-{seed}"
        log = out.with_suffix('.log')
        record = out.with_suffix('.json')
        if out.exists() or record.exists():
            raise ValueError(f"Output already exists at {out}.")
        common = ["--batch", 4, "--lr", 0.0006, "--warmup", 0 if fixed else 4, "--targets", targets, "--seed", seed]
        if name == 'pythia':
            train = [args.pythia,"train",base,d/"corpus.jsonl","--out",out,*device,
                     "--lora",8,"--alpha",16,"--seq",48 if args.task=="travel" else 24,"--val",0.2,"--wd",0,"--eval-every",12,"--steps",48]+common
        else:
            train = [sys.executable,script,"train","--device",runtime,"--base",base,"--train",d/"train.jsonl","--validation",d/"validation.jsonl",
                     "--out",out,"--epochs",4,"--rank",8,"--scale",2,"--layers",30,"--weight-decay",0,
                     "--schedule","constant" if fixed else "cosine","--select","best"]+common
        raw,elapsed = invoke(train,log)
        if name != 'pythia':
            with log.open('a') as f:
                f.write(raw)
        print(name,seed,'trained',round(elapsed,2),'s',flush=True)
        if name == 'pythia':
            predictions = []
            for case in splits(args.task)[2]:
                p = case["prompt"]
                text,_ = invoke([args.pythia,"generate",base,"--adapter",out,"--prompt",p,
                                 "--max",12,"--temp",0,"--repeat",1,"--seed",seed,*device],log)
                if not text.startswith(p):
                    raise RuntimeError("Unexpected CLI output.")
                predictions.append(text[len(p):])
        else:
            text,_ = invoke([sys.executable,script,"predict","--device",runtime,"--base",base,"--adapter",out,
                             "--prompts",d/"prompts.jsonl","--max-tokens",12],log)
            predictions=json.loads(text.strip().splitlines()[-1])["predictions"]
        result=dict(engine=name,device=args.device,seed=seed,datasetSha256=digest,baseSha256=model_digest.hexdigest(),
                    trainSeconds=round(elapsed,3),task=args.task,scores=score(predictions,args.task),predictions=predictions)
        if targets == 'all':
            result['targets'] = targets
            if fixed:
                result['fixedLR'] = True
        if torch:
            result['accelerator']=json.loads(raw.strip().splitlines()[-1])['device']
            if args.device=='gpu' and result['accelerator']=='cpu':
                raise ValueError("GPU was requested but the runtime selected CPU.")
        result['version'] = args.pythia_version if name == 'pythia' else json.loads(
            (Path(__file__).resolve().parents[1] / 'package.json').read_text())['version']
        record.write_text(json.dumps(result,indent=2)+'\n')
        print(name,seed,result["scores"],flush=True)


if __name__ == '__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('engine',choices=['prepare','spyrm','spyrm-torch','pythia'])
    ap.add_argument('--task',choices=['tickets','notice','travel'],default='tickets')
    ap.add_argument('--device',choices=['gpu','cpu'],default='cpu')
    ap.add_argument('--work',type=Path,required=True)
    ap.add_argument('--base',type=Path,default=Path('runtime/smollm'))
    ap.add_argument('--pythia',default='pythia')
    ap.add_argument('--pythia-version', choices=['1.3.1', '1.6.0', '1.9.0'], default='1.3.1')
    ap.add_argument('--targets',choices=['attn','all'],default='attn',
                    help='all adds the three MLP projections in a separate MLX or Pythia 1.9.0 experiment')
    ap.add_argument('--fixed-lr', action='store_true',
                    help='additional Spyrm MLX all-target run at a fixed 0.0006 without warmup')
    ap.add_argument('--seeds',type=int,nargs='+',default=SEEDS)
    run(ap.parse_args())
