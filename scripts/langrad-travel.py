"""Run the same local checkpoint on the 24 CLINC150 travel requests.
SPDX-License-Identifier: MIT
"""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
from tempfile import TemporaryDirectory

from benchmark import splits
from generate import digest

HERE = Path(__file__).resolve().parent
SEARCH = runpy.run_path(str(HERE / 'langrad-search.py'))
ADAPTER = r"""
use engine::{Chat, Device, SamplerConfig, chat::conversation_tokens};
use std::{ops::ControlFlow, path::Path};

fn main() -> anyhow::Result<()> {
    let folder = std::env::args().nth(1).unwrap();
    let (system, items): (String, Vec<(String, Vec<u32>)>) =
        serde_json::from_reader(std::io::stdin().lock())?;
    let mut chat = Chat::load(Path::new(&folder), Device::Cpu, 512, None)?;
    let mut answers = vec![];
    for (question, expected) in items {
        let (_, tokenizer) = chat.for_lessons()?;
        let (tokens, _) = conversation_tokens(tokenizer, &system, &[], &question, 504)?;
        anyhow::ensure!(tokens == expected, "different input tokens");
        let config = SamplerConfig { temperature: 0., top_p: 1., top_k: 1, seed: 0 };
        let (answer, _) = chat.talk(&system, &[], &question, 8, config,
                                  |_| ControlFlow::Continue(()))?;
        answers.push(answer.text);
        eprintln!("Langrad {}/24", answers.len());
    }
    serde_json::to_writer(std::io::stdout().lock(), &answers)?;
    Ok(())
}
"""


def h(s):
    return sha256(s.encode()).hexdigest()


def predict(repo, base, work):
    from tokenizers import Tokenizer
    files = runpy.run_path(str(HERE / 'setup-world.py'))['FILES']
    for name, (_, fingerprint) in files.items():
        if digest(base / name) != fingerprint:
            raise ValueError('Wrong model file ' + name)
    tokenizer = Tokenizer.from_file(str(base / 'tokenizer.json'))
    train, _, test = splits('travel')
    labels = sorted({row['completion'].strip() for row in train})
    if len(test) != 24 or len(labels) != 8:
        raise ValueError('Travel set changed')
    system = 'Return only the exact matching intent label from this list: ' + ', '.join(labels) + '.'
    pairs, prompts = [], []
    for row in test:
        question = row['prompt']
        prompt = (f'<|im_start|>system\n{system}<|im_end|>\n'
                  f'<|im_start|>user\n{question}<|im_end|>\n<|im_start|>assistant\n')
        pairs.append((question, tokenizer.encode(prompt, add_special_tokens=False).ids))
        prompts.append({'prompt': prompt})
    binary = SEARCH['build'](repo, work, 'engine', 'spyrm_travel', ADAPTER)
    langrad = json.loads(subprocess.run([binary, base], check=True, stdout=subprocess.PIPE,
                        input=json.dumps([system, pairs]).encode(), cwd=work).stdout)
    source = work / 'prompts.jsonl'
    source.write_text(''.join(json.dumps(item) + '\n' for item in prompts), encoding='utf-8')
    job = subprocess.run([sys.executable, '-B', HERE / 'generate.py', 'predict',
                          '--base', base, '--device', 'cpu', '--prompts', source,
                          '--max-tokens', '8'], cwd=work, stdout=subprocess.PIPE)
    event = json.loads(job.stdout.splitlines()[-1])
    if job.returncode or event.get("kind") != "done":
        raise RuntimeError(event.get("error", "Spyrm prediction failed"))
    spyrm = event["predictions"]
    rows = []
    for sample, request, a, b in zip(test, prompts, spyrm, langrad, strict=True):
        target = sample['completion'].strip()
        rows.append(dict(inputSha256=h(request['prompt']), spyrmSha256=h(a), langradSha256=h(b),
                         spyrmExact=a.strip() == target, langradExact=b.strip() == target))
    return dict(langrad=SEARCH['LANGRAD'], modelSha256=files['model.safetensors'][1],
                spyrmGenerateSha256=digest(HERE / 'generate.py'), questions=len(rows),
                spyrmExact=sum(r['spyrmExact'] for r in rows),
                langradExact=sum(r['langradExact'] for r in rows),
                identicalOutputs=sum(a == b for a, b in zip(spyrm, langrad, strict=True)),
                rows=rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('langrad', type=Path)
    parser.add_argument('qwen', type=Path)
    args = parser.parse_args()
    os.environ.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1',
                      RAYON_NUM_THREADS='2', CARGO_PROFILE_RELEASE_DEBUG='0')
    with TemporaryDirectory() as work:
        print(json.dumps(predict(args.langrad.resolve(), args.qwen.resolve(),
                                 Path(work).resolve()), indent=2))


if __name__ == '__main__':
    main()
