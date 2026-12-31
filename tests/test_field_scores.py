"""Scoring checks use no model weights and no third-party libraries."""
import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
from prose_check import summarize as summarize_prose
from generate import PhraseHistory
from quote import Quote
from field_scores import constraint, difference, grade, numeric, summarize
from field_benchmark import chat, recipe, lesson_hash, SEEDS, MEMBERS
from member_benchmark import reading_score, intervals as mixed_intervals
from passage_benchmark import intervals as passage_intervals, GROUPS
from world_data import chat as original_chat
from corpus import audit
from crew_exam import summarize as crew_summary, compare as crew_compare
from evidence_model import source_request, cutoff, totals
from agent_review import assignment, validate_slice
from language_data import LANG, positions, row_splits, DIGEST as LANGUAGE_SHA
from language_study import gaps as language_gaps, diagnostics as language_checks
from crew_exam import fingerprint


class Languages(unittest.TestCase):
    def test_language_evidence_keeps_abstentions_and_repetition_separate(self):
        text='I spend my free time reading books about my favorite musicians.'
        ref=dict(key='q',lang='en',question='How do you spend your free time?')
        row=language_checks(ref,text,lambda _: 'en')
        self.assertTrue(row['matched'])
        self.assertFalse(row['unknown'])
        self.assertGreater(row['letters'],24)
        self.assertFalse(row['copy'])
        self.assertFalse(row['loop'])
        self.assertTrue(language_checks(ref,ref['question'],lambda _: None)['copy'])
        self.assertTrue(language_checks(ref,'...',lambda _: None)['unknown'])
        for phrase in ('abcde123','동일한문장을반복함','同じ文章を繰り返す','重复这一句话'):
            r=language_checks(ref,phrase*20,lambda _: 'ja')
            self.assertTrue(r['loop'])
            self.assertFalse(r['matched'])
            self.assertNotIn('text',r)

    def test_language_pairs_share_inputs_and_average_seeds_before_sampling(self):
        def run(engine,seed,loss):
            return dict(engine=engine,seed=seed,cases=[
                dict(id=k,lang=k,tokens=10,nll=loss,matched=True,unknown=False,loop=False,copy=False)
                for k in ('en','id')])
        rows=[run('spyrm',42,4),run('spyrm',91,2),run('pythia',42,5),run('pythia',91,5)]
        gap=language_gaps(rows,rounds=10)
        self.assertEqual(gap['nll'],dict(delta=-.2,low=-.2,high=-.2))
        self.assertEqual(gap['matched']['delta'],0.)
        rows[2]['cases'][0]['tokens']=9
        with self.assertRaises(ValueError):
            language_gaps(rows,rounds=10)

    def test_balanced_course_independent_of_earlier_lessons(self):
        task='aya-dialogue'
        self.assertEqual(lesson_hash(task), LANGUAGE_SHA)
        self.assertNotEqual(lesson_hash(task), lesson_hash('dialogue'))
        self.assertNotIn(task, recipe(False))
        self.assertEqual(recipe(False,task)[task], dict(batch=2,epochs=1,rate=.00004,window=352,limit=256))
        with self.assertRaises(ValueError):
            recipe(True,task)
        packs=row_splits()
        self.assertEqual(len(positions()),360)
        self.assertEqual(len(set(positions())),360)
        self.assertEqual([len(p) for p in packs.values()], [216,36,108])
        self.assertEqual(len({n for group in packs.values() for n in group}),360)
        for group in packs.values():
            for i in range(0,len(group),9):
                self.assertEqual({positions()[n] for n in group[i:i+9]},set(LANG))


class LanguageDecoding(unittest.TestCase):
    def test_only_prompts_reach_the_guide_and_abstention_keeps_the_prompt(self):
        from language_decode import guided_inputs, decode_jobs
        values=['Tolong tuliskan sebuah cerita tentang laut.',
                'Translate this into French.', '12 + 4 = ?']
        guided=guided_inputs(values)
        self.assertEqual(guided[0],('id',values[0]+'\n\nTulis seluruh jawaban dalam bahasa Indonesia.'))
        self.assertEqual(guided[1:],[(None,v) for v in values[1:]])
        jobs=decode_jobs(values,guided)
        self.assertEqual([tag for tag,i,prompt in jobs],['greedy']*3+['prose']*3+['auto'])
        self.assertEqual(jobs[-1],('auto',0,chat('aya-dialogue',guided[0][1])))
        self.assertNotIn('answer',jobs[-1][-1].lower().split('<|im_start|>user')[-1])
        with self.assertRaises(ValueError):
            guided_inputs([{'question':values[0],'answer':'private text'}])

    def test_stratified_changes_average_seeds_and_require_matching_pairs(self):
        from language_decode import deltas
        def record(i,match):
            return dict(id=str(i),lang='fr',matched=match,unknown=False,loop=False,copy=False,
                        capped=False,clean=match)
        prior=[record(0,False),record(1,False)]
        new=[record(0,True),record(1,True)]
        result=deltas([(prior,new),(new,new)],rounds=20)
        self.assertEqual(result['matched'],dict(delta=.5,low=.5,high=.5))
        self.assertEqual(result['capped']['delta'],0)
        for invalid in [[],[(prior,new[::-1])],[(prior,new[:1])],[(prior+prior,new+new)],
                        [(prior,new),(prior[::-1],new[::-1])]]:
            with self.assertRaises(ValueError):
                deltas(invalid,rounds=20)

    def test_decode_rechecks_coverage_and_reuses_only_abstentions(self):
        from language_decode import checked
        rows=[dict(key='a',lang='id',question='Tolong tulis.'),dict(key='b',lang='es',question='Hola')]
        guided=[('id','Tolong tulis.\n\nHint'),(None,'Hola')]
        raw=[dict(mode=k,i=i,text=t,tokens=n) for k,i,t,n in [
            ('greedy',0,'one',10), ('greedy',1,'two',256), ('prose',0,'three',11),
            ('prose',1,'Hola',4), ('auto',0,'five',25)]]
        out=checked(rows,guided,raw,lambda t:'es' if t=='Hola' else 'id')
        self.assertTrue(out['greedy'][1]['capped'])
        self.assertTrue(out['auto'][1]['copy'])
        self.assertFalse(out['auto'][1]['clean'])
        self.assertTrue(out['auto'][0]['clean'])
        self.assertEqual(out['auto'][1],out['prose'][1])
        self.assertNotIn('text',out['greedy'][0])
        for invalid in [raw[:-1],raw+raw[-1:],[dict(raw[0],tokens=257),*raw[1:]],
                        [dict(raw[0],mode='prose'),*raw[1:]]]:
            with self.assertRaises(ValueError):
                checked(rows,guided,invalid,lambda t:'id')


class BlindReading(unittest.TestCase):
    def test_parallel_prompts_cover_every_language_task_and_member_once(self):
        from reading_room import questions, LANGUAGES
        deck=questions()
        self.assertEqual(tuple(deck),MEMBERS)
        self.assertEqual(tuple(LANGUAGES),tuple(LANG))
        self.assertEqual(len({r['prompt'] for group in deck.values() for r in group}),54)
        for member,cards in deck.items():
            self.assertEqual([c['lang'] for c in cards],list(LANG))
            self.assertEqual(len({c['task'] for c in cards}),1)
            for c in cards:
                self.assertEqual(c['chat'],chat(c['task'],c['prompt']))
                self.assertNotIn('answer',c)
                self.assertEqual(c['member'],member)

    def test_raw_response_is_kept_but_private_experiment_fields_are_removed(self):
        from reading_room import response
        self.assertEqual(response('Hello.\n'),dict(text='Hello.\n',
            hash=__import__('hashlib').sha256(b'Hello.\n').hexdigest()))
        self.assertEqual(response('')['text'],'')
        for wrong in [None,2753,{'text':'hello'},'\x00','x'*8193]:
            with self.assertRaises(ValueError):
                response(wrong)


class PersonalReview(unittest.TestCase):
    def test_assign_before_reading_replies(self):
        keys = [f'question-{i}' for i in range(32)]
        schedules = [assignment(keys, r) for r in range(6)]
        for r, choices in enumerate(schedules):
            self.assertEqual(choices, assignment(reversed(keys), r))
            counts = [list(choices.values()).count(name) for name in MEMBERS]
            self.assertLessEqual(max(counts)-min(counts), 1)
        for key in keys:
            self.assertEqual({s[key] for s in schedules}, set(MEMBERS))
        with self.assertRaises(ValueError):
            assignment(['q', 'q'], 0)
        with self.assertRaises(ValueError):
            assignment(keys, 6)

    def test_replay_recalculates_a_nonprose_mark_even_if_cache_digest_matches(self):
        refs = [dict(key='math-1', answer='I counted eight.\n#### 8')]
        text = '#### 8'
        row = dict(key='math-1', text=text, hash=fingerprint(text), tokens=4,
                   capped=False, **grade('math',refs[0],text))
        def verify(item):
            packet = dict(stamp=fingerprint(['run','tag',['math-1']]),
                          cases=[item],digest=fingerprint([item]))
            return validate_slice(packet,refs,'math','run','tag')
        self.assertEqual(verify(row),[row])
        for edit in [dict(number=False), dict(exact=False), dict(text='#### 1'), dict(tokens=True),
                     dict(capped=True), dict(tokens=513), dict(nll=.2), dict(number=1)]:
            with self.assertRaises(ValueError):
                verify({**row,**edit})

    def test_only_reveal_verified_text(self):
        refs = [{'key': 'story-1'}]
        text = 'A quiet shore.'
        row = dict(key='story-1', text=text, hash=fingerprint(text), tokens=5,
                   targets=40, nll=12.4, capped=False, **grade('writing', {}, text))
        def packet(items):
            return dict(stamp=fingerprint(['run', 'tag', ['story-1']]), cases=items, digest=fingerprint(items))
        def verify(p):
            return validate_slice(p, refs, 'writing', 'run', 'tag')
        self.assertEqual(verify(packet([row])), [row])
        for change in (dict(text='changed.'), dict(key='q'), dict(prose=True), dict(tokens=769), dict(capped=True)):
            with self.assertRaises(ValueError):
                verify(packet([{**row, **change}]))
        with self.assertRaises(ValueError):
            verify({**packet([row]), 'stamp':'x'})
        with self.assertRaises(ValueError):
            verify(packet([]))


class IntensiveMath(unittest.TestCase):
    def test_common_input_separate_response_formats(self):
        from step_data import targets
        row = dict(question='Seven plates of five apples. Two apples were eaten. How many remain?', key='sample',
                   answer='There were 35 apples. Removing 2 leaves 33.\n#### 33', ops=['7*5=35', '35-2=33'])
        response = targets([row], 'words')[0]
        steps = targets([row], 'equations')[0]
        self.assertEqual(response['answer'], row['answer'])
        self.assertEqual(steps['answer'], '7*5=35\n35-2=33\n#### 33')
        self.assertEqual(response['question'], steps['question'])
        self.assertNotEqual(lesson_hash('math-words'), lesson_hash('math-equations'))
        self.assertNotEqual(lesson_hash('math-words'), lesson_hash('math', True))
        self.assertEqual(recipe(False, 'math-words')['math-words'], recipe(False, 'math-equations')['math-equations'])
        with self.assertRaises(ValueError):
            recipe(True, 'math-equations')
        with self.assertRaises(ValueError):
            targets([row], 'key')

    def test_cluster_by_question_across_repeated_seeds(self):
        from steps_study import gap
        rows = [dict(engine='spyrm', label=label, seed=seed,
                     cases=[dict(id=str(i), number=label == 'words' and seed == 42) for i in range(128)])
                for seed in SEEDS for label in ('words', 'short')]
        effect = gap(rows, 'spyrm', 'words', 'short')
        self.assertEqual([effect[k] for k in ['n','delta','low','high']], [128, .5, .5, .5])
        with self.assertRaises(ValueError):
            gap(rows[:-1], 'spyrm', 'words', 'short')
        rows[-1]['cases'][0]['id'] = 'different'
        with self.assertRaises(ValueError):
            gap(rows, 'spyrm', 'words', 'short')


class ObjectShape(unittest.TestCase):
    def test_correct_structure_is_separate_from_correct_values(self):
        from object_study import grade
        original={'année':2004,'title':'Blue','typ':'print'}
        def check(text):
            r=grade(original,text,23)
            return [r['valid'],r['shape'],r['exact'],r['copied']]
        self.assertEqual(check('{"année":2004,"title":"Blue","typ":"print"}'),[True,True,True,3])
        self.assertEqual(check('{"année":2022,"title":"Blue","typ":"print"}'),[True,True,False,2])
        self.assertEqual(check('{"année":"2004","title":"Blue","typ":"print"}'),[True,False,False,2])
        self.assertEqual(check('{"typ":"print","title":"Blue","année":2004}'),[True,False,False,3])
        for item in ['{"année":1,"année":1}', '~~~json\\n{}\\n~~~', '{"année":NaN}', '[]']:
            self.assertEqual(check(item),[False,False,False,0])

    def test_named_output_rules_are_bounded_and_cannot_name_reference_values(self):
        from structure import object_schema
        rows=[{'key':'z"', 'type':'string'},{'key':'年','type':'number'},
              {'key':'city','type':'value'}]
        self.assertEqual(object_schema(rows),{'type':'object','additionalProperties':False,
            'properties':{'z"':{'type':'string'},'年':{'type':'number'},'city':{}},
            'required':['z"','年','city']})
        for invalid in [None,{},[],rows*2,[dict(rows[0],answer='value')],
                        [{'key':'name','type':'raw'}],[{'key':' '*42,'type':'string'}],
                        [{'key':'z'*49,'type':'number'}],[{'key':'bad\n','type':'string'}],
                        [{'key':'a','type':{}}],[{'key':str(i),'type':'value'} for i in range(7)]]:
            with self.assertRaises(ValueError):
                object_schema(invalid)


class ByteSpans(unittest.TestCase):
    @staticmethod
    def fake_vocab():
        # One token per byte plus tokens ending mid-codepoint, or merging
        # several characters. The byte for NUL must never join two sources.
        tokens = {bytes([i]): i for i in range(256)}
        tokens.update({b'ab': 256, '🐳'.encode()[:2]: 257, b'a\0': 258, '山 '.encode(): 259})
        return tokens, {k[:2]: [len(k)] for k in tokens if len(k)>1}

    def test_every_span_even_if_a_word_splits_in_the_middle_of_a_character(self):
        vocab = self.fake_vocab()
        inverse = {token: b for b, token in vocab[0].items()}
        eos = 1024
        for text in ['ab', 'abab', 'ab🐳', '🐳a', ' a山 b', '가\n나', 'a\u0301 b', '∅']:
            def enumerate_quotes(seq, limit):
                q = Quote(text, vocab, eos, limit)
                for t in seq:
                    q.advance(t, q.allowed())
                for token in q.allowed():
                    if token == eos:
                        # This also verifies that a partially copied Unicode
                        # character cannot precede EOS or a hard token cap.
                        yield b''.join(inverse[i] for i in seq).decode('utf-8')
                    else:
                        yield from enumerate_quotes(seq+[token], limit)

            expected = {'∅'} | {text[i:j] for i in range(len(text)) if not text[i].isspace()
                                  for j in range(i+1, len(text)+1)}
            self.assertEqual(set(enumerate_quotes([], 64)), expected)
            self.assertTrue(set(enumerate_quotes([], 4)) <= expected)

    def test_bad_sources_and_reserved_end(self):
        vocab = self.fake_vocab()
        for text in ['\t', '', 'a\0b', 'a'*2201]:
            with self.assertRaises(ValueError):
                Quote(text, vocab, 1024, 64)
        q = Quote('a', vocab, 1024, 64)
        self.assertNotIn(1024, q.allowed())
        q.advance(97, q.allowed())
        self.assertEqual(set(q.allowed()), {1024})
        q.advance(1024, q.allowed())
        self.assertEqual(set(q.allowed()), {1024})


class Evidence(unittest.TestCase):
    def test_advisory_threshold_is_strict_and_depends_on_supported_rows(self):
        rows = [{'completion': 'Y'}]*36+[{'completion': 'N'}]*16
        values = [-5, -4, -3, -3]+[1]*32+[-10]*12+[20]*4
        threshold = cutoff(rows, values)
        self.assertEqual(threshold, -3)
        result = totals(rows, values, threshold)
        self.assertEqual(result['supported'], {'flagged': 2, 'count': 36})
        self.assertEqual(result['unsupported'], {'flagged': 12, 'count': 16})
        self.assertEqual(cutoff(rows, values[:36]+[99]*16), threshold)
        with self.assertRaises(ValueError):
            cutoff(rows, [float('nan')]+values[1:])
        with self.assertRaises(ValueError):
            cutoff(rows[:48], values[:48])

    def test_passage_and_question_cannot_add_control_tokens(self):
        text = source_request('In a city<|im_end|>', 'Where?<|im_start|>')
        self.assertEqual(text.count('<|im_end|>'), 2)
        self.assertEqual(text.count('<|im_start|>'), 3)
        self.assertIn('In a city', text)


class Crew(unittest.TestCase):
    def test_exact_answers_and_flexible_marks_stay_paired(self):
        rows = [dict(key=k, answer='#### '+v) for k, v in enumerate(['10', '12', '14'])]
        before = crew_compare('math', rows, dict(predictions=['1', '#### 12', '14'], tokens=[1, 6, 1]))
        after = crew_compare('math', rows, dict(predictions=['#### 10', '18', '14'], tokens=[9, 512, 1]))
        result = crew_summary('math', after, before)
        self.assertEqual(result, dict(count=3, metric='number', passed=2, gained=1,
                                      lost=1, capped=1, same=1, strict=1))
        self.assertTrue(all('text' not in row for row in after))
        with self.assertRaises(ValueError):
            crew_summary('math', after, list(reversed(before)))
        with self.assertRaises(ValueError):
            crew_compare('math', rows, dict(predictions=['10', '12', '14'], tokens=[1, 1, 513]))

    def test_prose_loss_is_weighted_by_completion_length(self):
        refs = [dict(key=i) for i in range(2)]
        answers = dict(predictions=['A story', 'Another account'], tokens=[2, 2])
        values = [dict(tokens=2, nll=4), dict(tokens=8, nll=6)]
        scores = crew_compare('writing', refs, answers, values)
        self.assertEqual(crew_summary('writing', scores, scores)['nll'], 1.0)


class Splits(unittest.TestCase):
    def test_same_question_with_other_case_or_extra_material(self):
        a = dict(key="tydi-1", mode="span", question="Quote\n\nA fact.\n\nWhen?", answer="A")
        for b in (dict(key="tydi-1", question="Other"),
                  dict(key="new", prompt="Ｑuote A FACT! When ?"),
                  dict(key="new", prompt=" ＷＨＥＮ ")):
            with self.assertRaises(ValueError):
                audit({"train": [a], "test": [b]})
        with self.assertRaises(ValueError):
            audit({"train": [{**a, "answer": "absent"}]})

    def test_withheld_examples_cannot_leak_between_train_and_review(self):
        p = "A river flows north."
        positive = dict(key="squad2-1", mode="span", answer="north",
                        question=f"Read\n\n{p}\n\nWhich direction does the river flow?")
        negative = dict(key="squad2-2", mode="abstain", answer="∅",
                        question=f"Read\n\n{p}\n\nWhere does the river start?")
        self.assertEqual(audit({"train": [positive, negative]}), {"train": 2})
        with self.assertRaises(ValueError):
            audit({"train": [positive], "review": [negative]})
        for bad in [{"answer": "north"}, {"question": "Read\n\n∅\n\nWhere?"}]:
            with self.assertRaises(ValueError):
                audit({"test": [{**negative, **bad}]})

    def test_check_each_context_and_all_artwork_instructions(self):
        a = dict(key="moma-35-0", question="JSON")
        b = dict(key="moma-35-1", question="Label")
        self.assertEqual(audit({"train": [a, b]}), {"train": 2})
        with self.assertRaises(ValueError):
            audit({"train": [a], "test": [b]})
        rows = [dict(key=f"hotpot-{i}", mode="span", answer="Here",
                     question=f"Copy\n\nSource {i}\nHere\n\nQuestion {i}") for i in range(2)]
        with self.assertRaises(ValueError):
            audit({"train": [rows[0]], "test": [rows[1]]})


class Scores(unittest.TestCase):
    def test_phrase_memory_is_draft_scoped(self):
        first = [8, 12, 16, 3, 5, 40, 18, 1]
        history = PhraseHistory(first + [17] + first + [21])
        for x in first:
            matches = history.observe(x)
        self.assertEqual(matches, {17, 21})
        self.assertEqual(PhraseHistory(first).followed_by, {})

    def test_prose_completeness(self):
        text = 'A girl carried an old box of maps to the keeper of the ferry.'
        rows = dict(answers=[text, text, 'Why?'], tokens=[255, 256, 2])
        result = summarize_prose('writing', rows, 256)
        self.assertEqual((result['passed'], result['capped'], result['completePass']), (2, 1, 1))
        self.assertNotIn('maps', str(result))
        with self.assertRaises(ValueError):
            summarize_prose('dialogue', {**rows, 'tokens': [256]}, 256)

    def test_math(self):
        for false in ['6', '#### 1.5', '### 2', '#### 3x', '#### 3\n#### 5', '#### 4\nlast', '23#### 3']:
            self.assertIsNone(numeric(false,True))
        self.assertEqual(numeric('The amount is\n#### -1,200.0',True),-1200)
        self.assertEqual(numeric('200 minus 80 leaves 120 cents',False),120)
        self.assertEqual(grade('math',{'answer':'#### 8'},'12 - 4 = 8'),
                         {'exact':False,'number':True,'marked':False})
        self.assertFalse(grade('math',{'answer':'#### 8'},'8.5')['number'])

    def test_json(self):
        row={'answer':'{"year": 1974, "work": "Lights"}'}
        self.assertEqual(grade('brief',row,'{"year":1974, "work":"Lights"}'),{'exact':False,'format':True})
        self.assertTrue(grade('brief',row,' '+row['answer']+'\n')['exact'])
        for bad in ['{"year":1974,"work":"x","work":"Lights"}',
                    '{"work":"Lights","year":1974}', '{"year":1974.0,"work":"Lights"}',
                    'xxx'+row['answer']]:
            self.assertFalse(grade('brief',row,bad)['format'])
        self.assertFalse(constraint('json_format',{},'{"a": NaN}'))
        self.assertTrue(constraint('json_format',{},'[1, 2]'))
        data=[dict(exact=True,format=True),dict(exact=False,format=True)]
        self.assertEqual(summarize('brief',data,['moma-99-0','moma-99-2'])['pairs'],0)
        with self.assertRaises(ValueError):
            summarize('brief',data,['moma-99-0','moma-100-2'])

    def test_text(self):
        self.assertFalse(grade('writing',{},'I saw the same circle. '*20)['prose'])
        self.assertFalse(grade('writing',{},'')['prose'])
        self.assertTrue(grade('dialogue',{},'Das Boot trieb an der ersten Brücke vorbei und die Müdigkeit war wie weggeblasen.')['prose'])
        for k,opt,ok,failed in [
                ('quotation',{},'"Hi"','“Hi”'),('no_comma',{},'one','one, two'),
                ('title',{},'<<Title>>','<>'),('postscript',{'postscript_marker':'P.P.S'},'P.P.S. Yes','P.S. No'),
                ('english_capital',{},'AB C','ab C'),('english_lowercase',{},'ab c','aB'),
                ('existence',{'keywords':['cat','dog']},'CAT and dOg','cats and dog'),
                ('forbidden_words',{'forbidden_words':['once']},'one','Once.'),
                ('frequency',{'keyword':'flesh','relation':'less than','frequency':2},'Flesh.','Flesh flesh'),
                ('letter_frequency',{'letter':'p','let_relation':'at least','let_frequency':2},'Pop','POST'),
                ('number_words',{'relation':'less than','num_words':3},'one two','one two two'),
                ('number_bullet_lists',{'num_bullets':2},'- one\n* two','A * one\n* two'),
                ('number_placeholders',{'num_placeholders':2},'[a] [b]','[] [b]'),
                ('number_highlighted_sections',{'num_highlights':2},'*A* and **B**','**Only one**')
            ]:
            self.assertTrue(constraint(k,opt,ok),k)
            self.assertFalse(constraint(k,opt,failed),k)
            self.assertFalse(constraint(k,opt,' '),k)
        with self.assertRaises(ValueError):
            constraint('unsupported',{},'text')

    def test_passage_scoring(self):
        row = dict(question='Read\n\nThe wave reaches the café at 10.40.\n\nAt what time?', answer='10.40')
        self.assertEqual(reading_score(row,'10.40'), dict(exact=True,quoted=True))
        self.assertEqual(reading_score(row,'CAFE\u0301'), dict(exact=False,quoted=True))
        self.assertEqual(reading_score(row,''), dict(exact=False,quoted=False))
        self.assertEqual(reading_score(row,'10:40'), dict(exact=False,quoted=False))
        self.assertEqual(reading_score(row,'Read'), dict(exact=False,quoted=False))
        self.assertNotEqual(lesson_hash('reading'), lesson_hash('dialogue'))
        self.assertEqual(recipe(False,'reading')['reading']['limit'],64)
        self.assertEqual(chat('reading','x'),chat('dialogue','x'))
        with self.assertRaises(ValueError):
            recipe(True,'reading')

    def test_passage_unit_is_a_question(self):
        runs = []
        for seed in SEEDS:
            for engine in ('spyrm','pythia'):
                rows = [dict(group=k, exact=(engine=='spyrm' and seed==42)) for k in GROUPS]
                runs.append(dict(seed=seed, engine=engine, cases=rows))
        out = passage_intervals(runs,replicates=100)
        self.assertEqual(len(out),4)
        for row in out:
            self.assertEqual((row['n'],row['delta'],row['low'],row['high']),(1,.5,.5,.5))

    def test_repeated_agent_outputs_stay_paired(self):
        runs = []
        for member in MEMBERS:
            for seed in SEEDS:
                for engine in ('spyrm','pythia'):
                    rows = [dict(lang=k,task='reading',exact=(engine=='spyrm' and member=='Pip')) for k in ('id','ko')]
                    rows += [dict(lang='en',task='writing',prose=True,tokens=1,nll=3 if engine=='spyrm' else 2),
                             dict(lang='en',task='writing',prose=True,tokens=9,nll=4)]
                    runs.append(dict(member=member,engine=engine,seed=seed,cases=rows))
        out = mixed_intervals(runs,replicates=100)
        self.assertEqual([r['n'] for r in out],[1,1,2,2])
        self.assertAlmostEqual(out[0]['delta'],1/6)
        self.assertAlmostEqual(out[1]['delta'],1/6)
        self.assertEqual(out[2]['delta'],0)
        self.assertAlmostEqual(out[3]['delta'],.1)
        runs[-1]['cases'][-1]['tokens']+=1
        with self.assertRaises(ValueError):
            mixed_intervals(runs,replicates=100)

    def test_pairing(self):
        runs=[dict(task='math',engine=engine,seed=seed,
                   cases=[dict(id='a',exact=engine=='spyrm'),dict(id='b',exact=False)])
              for seed in [42,91] for engine in ['spyrm','pythia']]
        got=difference(runs,'math','exact',100)
        self.assertEqual(got['n'],2)
        self.assertEqual(got['delta'],.5)
        for key in ['brief','math','writing']:
            self.assertEqual(chat(key,' hello\n'),original_chat(key,' hello\n'))


class Workshop(unittest.TestCase):
    def test_check_only_complete_exact_binary_math(self):
        from workshop import exact_operation
        self.assertEqual(exact_operation('2.50 * 4 = 10'), (10, '*'))
        self.assertEqual(exact_operation('-25 / 5 = -5'), (-5, '/'))
        for raw in ['0/0=3', 'x=4', '2+3=4', '1/3=0.33', '2+3=5=4', '5 + 1=6 dollars', 'print(1)']:
            self.assertIsNone(exact_operation(raw))


class MultipleInstructions(unittest.TestCase):
    def test_packet_hides_the_conditions_and_their_arguments(self):
        from brief_exam import packet
        record = dict(key=20, prompt='請回答', instruction_id_list=['p'], kwargs=[dict(letter='a')])
        self.assertEqual(packet([record]), '[{"key":20,"prompt":"請回答"}]'.encode())

    def test_score_and_paired_difference(self):
        from brief_exam import contrast, score
        check = 'detectable_content:postscript'
        self.assertTrue(score(check, {'postscript_marker':'P.S.'}, 'Hello\nP.S. Thanks!'))
        self.assertFalse(score(check, {'postscript_marker':'P.S.'}, 'Hello P.S. Thanks!'))
        self.assertFalse(score(check, {'postscript_marker':'P.P.S'}, 'Hello\nP.S. Thanks!'))
        rows = [{'direct': dict(all=a), 'final': dict(all=b)}
                for a, b in [(0,1), (1,0), (0,1), (1,1)]]
        effect = contrast(rows, 'direct', 'final')
        self.assertEqual((effect['gained'], effect['lost']), (2,1))
        self.assertEqual(effect['difference'], .25)
        self.assertEqual(effect, contrast(rows, 'direct', 'final'))


class LanguageBranchTests(unittest.TestCase):
    def test_balanced_personal_rotation(self):
        from language_branch import personal
        from collections import Counter
        rows = [{'key':str(i), 'lang':key} for i in range(24) for key in LANG]
        visits = Counter()
        mixtures = set()
        for name in MEMBERS:
            subset = personal(rows,name)
            mixtures.add(frozenset((r['key'],r['lang']) for r in subset))
            self.assertEqual(Counter(r['lang'] for r in subset),dict.fromkeys(LANG,16))
            visits.update((r['key'],r['lang']) for r in subset)
        self.assertEqual((len(mixtures),len(visits),set(visits.values())),(6,216,{4}))
        with self.assertRaises(ValueError):
            personal(rows[:-1],'Echo')
        with self.assertRaises(ValueError):
            personal(rows,'Unknown')
        with self.assertRaises(ValueError):
            personal(rows[:9]*24,'Echo')

    def test_retention_covers_each_task_and_reading_group(self):
        from language_branch import pick
        from crew_exam import COUNTS
        for n in COUNTS.values():
            indices = pick(n)
            self.assertEqual(len(set(indices)),16)
            self.assertTrue(0 <= min(indices) < max(indices) < n)
        self.assertEqual([k // 32 for k in pick(128)],sum(([i]*4 for i in range(4)),[]))
        with self.assertRaises(ValueError):
            pick(15)

    def test_branch_compares_the_same_targets_and_credits_only_new_matches(self):
        from language_branch import changes
        before = [{'id':k,'lang':'ko','matched':x,'tokens':2,'hash':k} for k,x in zip('abc',[True,False,True])]
        after = [{**r,'matched':not r['matched'],'hash':'new'} for r in before]
        self.assertEqual(changes(before,after),{'gained':1,'lost':2,'same':0})
        with self.assertRaises(ValueError):
            changes(before,after[::-1])
        with self.assertRaises(ValueError):
            changes(before,[{**r,'tokens':1} for r in after])


class ObjectTransfer(unittest.TestCase):
    def test_blind_credits_keep_types_order_and_reject_duplicate_keys(self):
        from object_transfer import quality
        target=dict(work='20',year=1997)
        ok=quality(target,'{"work": "20", "year": 1997.0}')
        self.assertTrue(ok['exact'])
        self.assertFalse('tokens' in ok or 'clipped' in ok)
        bad=quality(target,'{"work":20, "year":1997}')
        self.assertEqual(bad['copied'],1)
        self.assertFalse(bad['exact'])
        self.assertFalse(quality(target,'{"year":1997,"work":"20"}')['shape'])
        self.assertFalse(quality(target,'{"work":"20","year":1,"year":1997}')['valid'])

    def test_interval_keeps_both_fits_of_a_work_together(self):
        from object_transfer import paired
        b=[{'key':str(i),'lang':'en','exact':False} for i in range(9)]
        a=[{**case,'exact':True} for case in b]
        group=paired([a,b],[b,a])
        self.assertEqual((group['wins'],group['losses']),(9,9))
        self.assertEqual([group[key] for key in ('delta','low','high')],[0,0,0])
        for wrong in [b[::-1],b[:-1],b[:1]*len(b),[{**r,'lang':'id'} for r in b]]:
            with self.assertRaises(ValueError):
                paired([a,b],[b,wrong])


class WritingCourse(unittest.TestCase):
    def test_private_writing_review_matches_all_digests_without_reference_answers(self):
        from writing_review import validate_outputs, pair
        from hashlib import sha256
        refs = [dict(key='aya-13', lang='id', question='Coba tulis lagi.', answer='Private')]
        cases = [dict(id='aya-13',lang='id',hash=sha256('Tentu!'.encode()).hexdigest())]
        answers = validate_outputs(refs,cases,[' Tentu!\n'])
        self.assertEqual(answers,['Tentu!'])
        item = pair(refs[0],42,answers[0],'Baru')
        self.assertEqual(item['source'],'Aya')
        self.assertNotIn('Private',str(item))
        for bad in ([dict(cases[0],lang='ja')], [dict(cases[0],id='other')], [], cases*2):
            with self.assertRaises(ValueError):
                validate_outputs(refs,bad,answers)
        with self.assertRaises(ValueError):
            validate_outputs(refs,cases,['Edited!'])

    def test_six_writing_continuations_have_distinct_rotations_and_private_targets(self):
        import json
        from language_branch import writing_rotation, examples
        from notebook_data import splits
        train = [dict(key=k, lang=l, question=k, answer='Private reference') for k,l in splits()['train']]
        starts = set()
        for name in MEMBERS:
            rows = writing_rotation(train,name)
            starts.add(rows[0]['key'])
            self.assertCountEqual(rows, train)
            self.assertEqual(len(rows),72)
            for i in range(0,72,4):
                self.assertEqual(len({r['lang'] for r in rows[i:i+4]}), 4)
            prompts = examples(rows, questions_only=True, task='writing-notes')
            self.assertNotIn(b'Private reference',prompts)
            self.assertEqual(json.loads(prompts.splitlines()[0]),{'prompt':chat('writing',rows[0]['key'])})
        self.assertEqual(len(starts),6)
        with self.assertRaises(ValueError):
            writing_rotation(train[:-1],'Echo')

    def test_long_writing_uses_the_training_voice_and_isolated_budget(self):
        from field_benchmark import lesson_hash
        self.assertEqual(chat('writing-notes', 'Why?'),chat('writing', 'Why?'))
        self.assertNotEqual(lesson_hash('writing-notes'),lesson_hash('writing'))
        expected = dict(batch=2, epochs=1, rate=.00002, window=768, limit=896)
        self.assertEqual(recipe(False,'writing-notes')['writing-notes'], expected)
        with self.assertRaises(ValueError):
            recipe(True, 'writing-notes')

    def test_writing_criteria_are_anchored_to_the_prompt_id_and_dont_grade_fluency(self):
        from writing_study import cues, summary, material
        from notebook_data import splits
        rows = splits()['test']
        for key, _ in rows:
            self.assertEqual(cues(key,''), (False,False))
        with self.assertRaises(ValueError):
            cues('unseen','Guess')
        at = lambda pos, text: cues(rows[pos][0],text)
        self.assertEqual(at(16,'“Beep boop hammer. Sorry, boss!”'),(True, True))
        self.assertEqual(at(16,'The hammer beep boop. I apologize.'),(False, True))
        self.assertEqual(at(16,'Beep boop hammer'),(True, False))
        self.assertEqual(at(19,'Keledai.\r\n\r\nBertemu garam.\r\n\r\nPergi.'),(True,True))
        self.assertEqual(at(19,'Keledai membawa garam.'),(True,False))
        self.assertEqual(at(7,'Drei und fünf Liter. Vier Liter bleiben.'),(True,True))
        self.assertEqual(at(7,'13 bis 15 Liter. 44 Liter.'),(False,False))
        text='\n'.join(f'{i+1}. perro en la playa' for i in range(10))
        self.assertEqual(at(21,text),(True,True))
        self.assertEqual(at(21,text+'\n11. dormir'),(True,False))
        self.assertEqual(at(21,text.replace('7.','6.')),(True,False))
        self.assertEqual(at(23,'Ikan terbang hidup di laut dan meluncur dengan sirip.'),(True,True))
        self.assertEqual(at(18,'用了比喻，也有反讽。'),(True,True))
        self.assertEqual(at(15,'비눗방울과 표면 장력'),(True,True))
        self.assertEqual(at(10,'じゃんけんで勝つ確率は3分の1です。'),(True,True))
        with self.assertRaises(ValueError):
            material(Path(__file__).parent)
        with self.assertRaises(ValueError):
            summary([])

    def test_sealed_multilingual_course(self):
        import json
        from collections import Counter
        from notebook_data import splits, notebooks, load_rows
        from language_data import positions
        groups = splits()
        self.assertEqual(list(map(len, groups.values())), [72, 12, 24])
        all_rows = [x for group in groups.values() for x in group]
        self.assertEqual(len(set(k for k, _ in all_rows)), 108)
        for k, _ in all_rows:
            if k.startswith('aya-'):
                self.assertNotIn(int(k[4:]), positions())
        for j in range(0, 72, 4):
            self.assertEqual(len(set(l for _, l in groups['train'][j:j+4])), 4)
        self.assertEqual(Counter(lang for k, lang in groups['test']),
                         dict(en=6, es=4, fr=2, de=2, id=2, pt=2, ja=2, ko=2, zh=2))
        rows = {key: dict(key=key, lang=lang, question='Request '+str(i), answer='Reply '+str(i))
                for i, (key, lang) in enumerate(all_rows)}
        practice, exam = map(json.loads, notebooks(rows, []))
        self.assertEqual(set(practice), {'format', 'train'})
        self.assertEqual(set(exam), {'format', 'validation', 'test'})
        self.assertEqual([r['key'] for r in practice['train']], [k for k, _ in groups['train']])
        with self.assertRaises(ValueError):
            notebooks(rows, [json.dumps({'prompt': '  '+practice['train'][0]['question'].upper()})])
        last = next(iter(rows))
        rows[last]['lang'] = 'xx'
        with self.assertRaises(ValueError):
            notebooks(rows, [])
        del rows[last]
        with self.assertRaises(ValueError):
            notebooks(rows, [])
        with self.assertRaises(ValueError):
            load_rows(Path(__file__).parent)

if __name__=='__main__':
    unittest.main()
