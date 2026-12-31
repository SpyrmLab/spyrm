// SPDX-License-Identifier: MIT
// Standard-library-only checks run on hosts without an MLX device or weights.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const available = spawnSync('python3', ['--version'], {encoding:'utf8'}).status === 0
const check = (name, fn) => test(name, {skip:available ? false : 'Python 3 is optional'}, fn)

function run(source) {
  const cwd = fileURLToPath(new URL('../scripts/', import.meta.url))
  const result = spawnSync('python3', ['-B', '-c', 'import generate as g\n' + source], {cwd, encoding:'utf8'})
  assert.equal(result.status, 0, result.stderr)
}

check('supervised generation scores each answer token and EOS, excluding prompt and padding', () => {
  run(String.raw`
class Tokenizer:
    eos_token_id = 2
    bos_token_id = 1
    def encode(self, s, add_special_tokens):
        assert not add_special_tokens
        return list(s.encode('ascii'))

row = dict(prompt='Q:', completion=' A')
a = g.encode(row, Tokenizer())
assert a == ([81,58], [32,65,2])
assert g.encode(row, Tokenizer(), True)[0] == [1,81,58]
b = g.encode(dict(prompt='?', completion='OK!'), Tokenizer())
inputs, ids, positions, targets = g.batch([a,b])
assert ids == [0,0,0,1,1,1,1]
assert positions == [1,2,3,0,1,2,3]
assert targets == [32,65,2,79,75,33,2]
assert inputs[0][:4] == [81,58,32,65]
assert all(token==0 for tokens in inputs for token in tokens[4:])
assert g.encode(dict(prompt='Q:'), Tokenizer()) == ([81,58], [])
try:
    g.encode(dict(prompt='Q:'*511, completion=' OK'), Tokenizer())
except ValueError:
    pass
else:
    raise AssertionError('Truncated supervision')
`)
})

check('training input rejects ambiguous rows and repeated prompts across validation', () => {
  run(String.raw`
from tempfile import TemporaryDirectory
from pathlib import Path
with TemporaryDirectory() as folder:
    p = Path(folder) / 'rows.jsonl'
    p.write_text('{"prompt":"Hello World", "completion":" one"}\n')
    seen = set()
    assert g.read_rows(p, seen=seen)[0]['completion'] == ' one'
    for bad in ['', '{}', '{"prompt":"HELLO   world", "completion":" two"}',
                '{"prompt":"a", "prompt":"b", "completion":"c"}',
                '{"prompt":"query", "completion":"   "}', '{"prompt":2,"completion":"a"}',
                '{"prompt":"ok","completion":"x","test":"x"}']:
        p.write_text(bad)
        try:
            g.read_rows(p, seen=seen)
        except ValueError:
            pass
        else:
            raise AssertionError(bad)
    p.write_text('{"prompt":"Hello World"}')
    assert g.read_rows(p, inference=True) == [{"prompt":"Hello World"}]
`)
})

check('long examples keep exact supervision and bounded microbatches without losing a target', () => {
  run(String.raw`
class Tok:
    eos_token_id = 2
    def encode(self, s, add_special_tokens):
        return list(map(ord, s))

long = g.encode(dict(prompt='長'*511, completion='文'*512), Tok())
assert len(long[0]) + len(long[1]) == 1024 and long[1][-1] == 2
assert len(g.encode(dict(prompt='文'*1024), Tok())[0]) == 1024
short = g.encode(dict(prompt='Perahu', completion=' hijau'), Tok())
middle = g.encode(dict(prompt='？', completion='字'*255), Tok())
rows = [short,middle,middle,short,long,short,long]
parts = list(g.microbatches(rows))
assert [len(part) for part in parts] == [4,1,1,1]
assert [row for part in parts for row in part] == rows
assert list(g.microbatches([short]*16)) == [[short]*16]
for part in parts:
    tokens, ids, positions, targets = g.batch(part)
    assert sum(len(x) for x in tokens) <= g.PADDED_BUDGET
    assert targets == [token for _,completion in part for token in completion]
    for i,(prompt,completion) in enumerate(part):
        ix = [pos for idx,pos in zip(ids,positions) if idx==i]
        assert ix == list(range(len(prompt)-1,len(prompt)+len(completion)-1))
        assert tokens[i][:len(prompt)+len(completion)-1] == prompt + completion[:-1]
`)
})

check('Unicode text survives without folding output, while canonically equivalent prompts are duplicates', () => {
  run(String.raw`
from tempfile import TemporaryDirectory
from pathlib import Path
import json
with TemporaryDirectory() as folder:
    p = Path(folder)/'input.jsonl'
    pair = dict(prompt='Café 東京', completion=' عربى 한국어 日本語 🛶')
    p.write_text(json.dumps(pair,ensure_ascii=False), encoding='utf8')
    seen = set()
    assert g.read_rows(p, seen=seen) == [pair]
    for prompt in ['Cafe'+chr(769)+'    東京',chr(0xd800),'x'*4097]:
        p.write_text(json.dumps(dict(prompt=prompt,completion=' y')))
        try:
            g.read_rows(p, seen=seen)
        except ValueError:
            pass
        else:
            raise AssertionError('Malformed or duplicate example accepted')
`)
})

check('the optimizer schedule uses linear warmup and an optional cosine decay', () => {
  run(String.raw`
assert [g.rate(1, i, 8, 2, 'constant') for i in range(4)] == [.5,1.,1.,1.]
lr = [g.rate(1, i, 8, 2, 'cosine') for i in range(8)]
assert lr[:3] == [.5,1.,1.]
assert all(a>b for a,b in zip(lr[2:],lr[3:]))
assert lr[-1] > .1
`)
})

check('direct scorecard re-scores all 432 predictions and keeps all test prompts separate', () => {
  run(String.raw`
import benchmark as b, json, hashlib, statistics
from pathlib import Path
doc = json.loads(Path('../docs/benchmark.json').read_text())
assert set(doc['tasks']) == {'tickets','notice','travel'}
for task, result in doc['tasks'].items():
    train, val, test = b.splits(task)
    assert list(map(len, (train,val,test))) == [48,12,24]
    assert len({r['prompt'] for r in train+val+test}) == 84
    assert hashlib.sha256(b.dump(train+val+test).encode()).hexdigest() == result['datasetSha256']
    assert [(r['prompt'],r['completion']) for r in test] == [(r['prompt'],r['expected']) for r in result['cases']]
    for engine in ('spyrm','pythia'):
        runs = [r for r in result['runs'] if r['engine']==engine]
        assert [r['seed'] for r in runs] == b.SEEDS
        for r in runs:
            predictions = [c['predictions'][engine][str(r['seed'])] for c in result['cases']]
            assert b.score(predictions,task) == r['scores']
        group = result['summary'][engine]
        assert group['medianTrainSeconds'] == statistics.median(r['trainSeconds'] for r in runs)
        for k in runs[0]['scores']:
            assert sum(r['scores'][k] for r in runs) == group[k]
`)
})

check('the CPU challenge re-scores all 392 answers including the frozen-adapter transfers', () => {
  run(String.raw`
import challenge as c, json, hashlib
from pathlib import Path
d = json.loads(Path('../docs/challenge.json').read_text(encoding='utf8'))
assert d['baseSha256'] == json.loads(Path('../docs/benchmark.json').read_text(encoding='utf8'))['baseSha256']
assert d['seeds'] == [42,91] and d['parameters']==921600
assert len(d['results']) == 8
seen = {}
n = 0
for r in d['results']:
    task,recipe,transfer = r['task'],r['recipe'],r['transfer']
    cfg,rows = c.fixture(task)
    train,val,test = rows['train'],rows['validation'],rows['test']
    assert hashlib.sha256(c.dump(train+val+test).encode()).hexdigest()==r['datasetSha256']
    assert r['cases']==(c.transfer_cases(test) if transfer else test)
    combined = train+val+r['cases']
    assert len({x['prompt'] for x in combined})==len(combined)
    key=(task,recipe,transfer)
    assert key not in seen
    seen[key]=r
    assert r['settings']['maxTokens']==cfg['maxTokens']
    assert len(r['runs'])==4
    for engine in ('spyrm','pythia'):
        runs=[a for a in r['runs'] if a['engine']==engine]
        assert [a['seed'] for a in runs]==d['seeds']
        for a in runs:
            assert 0<a['selectedStep']<=r['settings']['steps']
            assert a['scores']==c.score(task,r['cases'],a['predictions'])
            n+=len(a['predictions'])
        assert {k:sum(a['scores'][k] for a in runs) for k in runs[0]['scores']}==r['summary'][engine]
    if transfer:
        origin=seen[(task,recipe,False)]
        assert r['settings']==origin['settings']
        assert [a['selectedStep'] for a in r['runs']]==[a['selectedStep'] for a in origin['runs']]
assert n==392
`)
})
