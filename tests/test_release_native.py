"""The newer Pythia binary uses a different CPU decoder. Keep both records."""
import unittest,sys
from pathlib import Path
from tempfile import TemporaryDirectory
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from release_native import resume,command,immutable,checked,metadata,DEFAULT
import field_benchmark as fb

class Release(unittest.TestCase):
    def test_no_resume_on_binary_seed_penalty_or_prompt_change(self):
        keys=['a','b']
        prompts=['first','second']
        meta=metadata('writing',42,'1','a'*64,'b'*64,prompts)
        self.assertEqual(meta['limit'],256)
        self.assertEqual(meta['temperature'],0)
        self.assertEqual(meta['version'],'1.5.0')
        with TemporaryDirectory() as temp:
            path=Path(temp)/'archive.json'
            self.assertEqual(resume(path,meta,keys),[])
            fb.save(path,dict(meta=meta,keys=keys,answers=['one']))
            self.assertEqual(resume(path,meta,keys),['one'])
            for changes in [dict(binary='a'*64),dict(seed=91),dict(repeat=DEFAULT),dict(prompts='different')]:
                with self.assertRaises(ValueError):resume(path,dict(meta,**changes),keys)
            with self.assertRaises(ValueError):resume(path,meta,keys[::-1])
            fb.save(path,dict(meta=meta,keys=keys,answers=['one',None]))
            with self.assertRaises(ValueError):resume(path,meta,keys)
    def test_checkpoint_and_external_prompt_use_the_same_source(self):
        s=metadata('external',0,'1',fb.MODEL,'b'*64,['request'])
        self.assertEqual(s['source'],'writing')
        cmd=command('cli','base',s,None,'request')
        self.assertEqual(cmd[:4],['cli','generate','base','--cpu'])
        self.assertNotIn('--adapter',cmd)
        self.assertEqual(cmd[cmd.index('--repeat')+1],'1')
        self.assertEqual(cmd[cmd.index('--max')+1],256)
        self.assertEqual(checked('Pre\nOne\n','Pre\n'),'One\n')
        with self.assertRaises(ValueError):checked('Different','Pre')
        with self.assertRaises(ValueError):metadata('brief',0,'1','b'*64,'c'*64,['brief'])
        with self.assertRaises(ValueError):metadata('brief',42,'0.1','b'*64,'c'*64,['brief'])
    def test_plan_cannot_be_replaced(self):
        with TemporaryDirectory() as temp:
            file=Path(temp)/'plan.json'
            immutable(file,{'a':1})
            immutable(file,{'a':1})
            with self.assertRaises(ValueError):immutable(file,{'a':2})
class ReleaseScores(unittest.TestCase):
    def test_pairing_keeps_trials_for_the_same_question_together(self):
        from release_scores import paired, metric
        def run(bits):
            return {'cases':[dict(id=f'work-{i//2}-{i%2}',exact=v) for i,v in enumerate(bits)]}
        good=[run([True,True,False,False]),run([True,False,True,False])]
        other=[run([True,False,True,False]),run([False,False,False,False])]
        d=paired('brief',good,other)
        self.assertEqual(metric('brief'),'exact')
        self.assertEqual([d['wins'],d['losses'],d['clusters'],d['delta']],[3,1,2,.25])
        other[0]['cases'].reverse()
        with self.assertRaises(ValueError):paired('brief',good,other)
    def test_prose_success_does_not_measure_meaning(self):
        from release_scores import grade_cases,metric
        self.assertEqual(metric('writing'),'prose')
        row=grade_cases('writing',[{'key':'writing-1'}],['word '*24])[0]
        self.assertFalse(row['prose'])
        self.assertNotIn('nll',row)
        self.assertNotIn('text',row)
        self.assertNotIn('answer',row)
        self.assertEqual(len(row['hash']),64)
    def test_refuse_an_incomplete_benchmark(self):
        from release_scores import reference, FIELD
        original=reference()
        self.assertEqual(fb.sha(FIELD),original['source'])
        self.assertEqual(len(original['runs']),30)
        with TemporaryDirectory() as tmp:
            file=Path(tmp)/'bad.json'
            file.write_text('{}')
            with self.assertRaises(ValueError):reference(file)
if __name__=='__main__':unittest.main()
