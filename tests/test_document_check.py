"""Offline regression tests. No examples, model downloads or GPU required.
SPDX-License-Identifier: MIT
"""
import contextlib
import hashlib
import io
import json
from pathlib import Path
import runpy
from types import SimpleNamespace
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import calibrate_reader as calibration
import document_check as study
import document_delta as delta
import fast_mlx
import span_reader as span


class DocumentStudy(unittest.TestCase):
    def setUp(self):
        self.case = dict(answers=['Reef'], gold='000002', remove=False)
        self.evidence = '\n\n[read-02.txt, line 1]\nThe Reef samples.'

    def test_normalization_and_number_boundaries(self):
        self.assertEqual(study.normalize(' Ｒeef   \t ３ '), 'reef 3')
        self.assertTrue(study.has_answer('row 82.', ['８２']))
        self.assertFalse(study.has_answer('182, 821 or C82.', ['82', '']))
        self.assertTrue(study.has_answer('한국에서는', ['한국']))

    def test_answer_ends_before_the_search_trace(self):
        trace = 'Reef.\r\nIt looked in read-02.txt' + self.evidence
        result = study.score_native(self.case, trace)
        self.assertTrue(result['exact'])
        self.assertFalse(result['answered'] or result['exactWithSource'])
        refusal = 'No.\nFrom read-02.txt\nWarning' + self.evidence
        self.assertFalse(study.score_native(self.case, refusal)['contains'])
        self.assertRaises(ValueError,study.parse_native,'Reef\n\n[unfamiliar]\nX')

    def test_correct_answer_must_point_to_the_actual_passage(self):
        answer = 'Reef.\nFrom read-02.txt' + self.evidence
        self.assertTrue(study.score_native(self.case, answer)['exactWithSource'])
        self.assertFalse(study.score_native(self.case, answer.replace('The Reef','Other'))['exactWithSource'])
        self.assertFalse(study.score_native(self.case, answer.replace('02.txt','03.txt'))['exactWithSource'])
        # One cited answer on a matched negative counts even if the file differs.
        flag = study.shown([{**self.case,'remove':True}],
                           [dict(value='Reef', evidence=[dict(id='0',quote='Elsewhere')])])
        self.assertEqual(flag, [{'answered':True}])

    def test_native_panic_counts_once_and_other_errors_stop(self):
        response = SimpleNamespace(returncode=101,stderr='panicked at index',stdout='')
        with patch.object(study.subprocess,'run',return_value=response):
            with self.assertRaises(study.AskFailed) as err:
                study.cmd(['program','ask'], ROOT)
            self.assertEqual(err.exception.code,101)
            self.assertRaises(RuntimeError, study.cmd, ['program','generate'], ROOT)
            response.returncode=1
            self.assertRaises(RuntimeError, study.cmd, ['program','ask'], ROOT)

    def test_archived_pairs_exclude_partial_and_malformed_results(self):
        read=lambda f:json.loads((ROOT/'docs'/f).read_text(encoding='utf8'))
        now, old=read('document-check.json'),read('document-27.json')
        rows=list(delta.pairs(now,old))
        self.assertEqual(len(rows),144)
        scores=delta.summary(rows)
        self.assertEqual((scores[study.SPAN]['exact'],scores[study.SPAN]['unsupported']),(33,4))
        self.assertEqual(scores[study.LOCAL]['exact'],32)
        self.assertEqual(scores[study.NATIVE]['exact'],9)
        self.assertEqual(scores[delta.PRIOR]['unsupported'],29)
        old['records'][0]['questionSha256']='f'*64
        with self.assertRaises(ValueError):
            list(delta.pairs(now,old))
        self.assertRaises(ValueError,study.tally,now['records'][1:])
        fail=next(r for r in now['records'] if r['errors'])
        fail['results'][study.NATIVE]['answered']=True
        self.assertRaises(ValueError,study.tally,now['records'])

    def test_train_only_threshold(self):
        archived=json.loads((ROOT/'docs/reader-calibration.json').read_text())
        self.assertEqual(archived['selected']['cutoff'],span.MIN_MARGIN)
        self.assertEqual(archived['selected']['penalty'],0)
        self.assertEqual(len(archived['options']),45)
        passing=[v for v in archived['options'] if 100*v['exact'] >= 96*archived['baseline']['exact']]
        self.assertEqual(min(r['unsupported'] for r in passing),archived['selected']['unsupported'])
        self.assertRaises(ValueError,calibration.grid,[])
        case=lambda value:dict(answered=True,rank=0,score=value,exactWithSource=True,citedAnswer=True)
        rows=[dict(removed=missing,candidates=[case(2 if missing else 3)]) for missing in [False,True] for _ in range(270)]
        self.assertEqual(calibration.grid(rows)['selected']['cutoff'],3)


class LocalReader(unittest.TestCase):
    def test_only_source_spans_can_win(self):
        enc=SimpleNamespace(sequence_ids=[None,0,None,1,1,None],
                            offsets=[(0,0),(0,5),(0,0),(0,4),(5,7),(0,0)])
        self.assertEqual(span.best_span('Reef 82',enc,[1,100,0,6,0,0],[1,98,0,1,5,0]),(9,'Reef 82'))
        enc.sequence_ids=[None,0,None,1,None,1]
        enc.offsets[-1]=(5,7)
        self.assertEqual(span.best_span('Reef 82',enc,[0,0,0,5,0,0],[0,0,0,1,0,4]),(6,'Reef'))
        self.assertIsNone(span.best_span('x',SimpleNamespace(sequence_ids=[None]),[],[]))

    def test_refuse_low_margins_missing_or_rewritten_text(self):
        reader=span.Reader.__new__(span.Reader)
        req=dict(question='Which station?', passages=['Reef 82','Cove 32'])
        for options in ([],[(2.99,0,'Reef')],[(4,1,'Reef')],[(4,-1,'Cove')],[(10,2,'Reef')],[(8,0,'reef')]):
            reader.candidates=lambda *a:options
            self.assertEqual(reader.answer(req),(-1,''))
        reader.candidates=lambda *a:[(3,0,'Reef')]
        self.assertEqual(reader.answer(req),(0,'Reef'))
        calls=io.StringIO()
        with contextlib.redirect_stdout(calls):
            span.serve(reader,[json.dumps(dict(prompt=req))])
        self.assertEqual(json.loads(calls.getvalue())['source'],0)
        self.assertNotIn('Cove',calls.getvalue())

    def test_bound_inputs(self):
        good=dict(question='q'*1500,passages=['X'*520]*4)
        self.assertEqual(span.inputs(good)[1], good['passages'])
        for override in [dict(question=''),dict(question='a'*1501),dict(passages=[]),dict(passages=['\0']),
                         dict(passages=['a']*5),dict(passages=['x'*521]),dict(device='gpu')]:
            self.assertRaises(ValueError,span.inputs,{**good,**override})

    def test_install_pinned_data_and_reject_partial_or_linked_files(self):
        install=runpy.run_path(str(ROOT/'scripts/setup-span.py'))['install']
        spec=dict(repo='example/weights', revision='v1',pins={'weights':[3,hashlib.sha256(b'123').hexdigest()]})
        def fetch(data,scheme='https'):
            def fake(url,timeout):
                stream=io.BytesIO(data)
                stream.geturl=lambda:scheme+'://example.invalid/file'
                return stream
            return fake
        with TemporaryDirectory() as tmp, patch.dict(span.PROFILES, {'md':spec},clear=True), contextlib.redirect_stdout(io.StringIO()):
            folder=Path(tmp)/'store'
            for data in [b'1',b'120',b'1234']:
                self.assertRaises(ValueError,install,folder,fetch(data))
                self.assertFalse(list(folder.iterdir()))
            self.assertRaises(ValueError,install,folder,fetch(b'123','http'))
            install(folder,fetch(b'123'))
            self.assertEqual(span.profile_at(folder),'md')
            install(folder,lambda *a,**k:self.fail('Unexpected fetch'))
            link=Path(tmp)/'alias'
            link.symlink_to(folder,target_is_directory=True)
            self.assertRaises(ValueError,span.profile_at,link)
            file=folder/'weights'
            file.write_bytes(b'321')
            self.assertRaises(ValueError,span.profile_at,folder)
            file.rename(Path(tmp)/'outside')
            file.symlink_to(Path(tmp)/'outside')
            self.assertRaises(ValueError,install,folder,fetch(b'123'))

    def test_optimized_forward_is_specific_to_every_pinned_file(self):
        fields=['config.json','model.safetensors','tokenizer.json','tokenizer_config.json']
        self.assertFalse(fast_mlx.supports({}))
        for digest,rest in fast_mlx.PINNED.items():
            hashes=dict(zip(fields,[digest,*rest],strict=True))
            self.assertTrue(fast_mlx.supports(hashes))
            for name in fields:
                self.assertFalse(fast_mlx.supports({**hashes,name:'0'*64}))
