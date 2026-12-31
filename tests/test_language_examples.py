import unittest,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import language_examples as lib

class Inputs(unittest.TestCase):
    def test_training_holds_back_other_writing_tests(self):
        forbidden=lib.reserved()
        self.assertTrue({15733,109235,118829}.issubset(forbidden))
        self.assertGreater(len(forbidden),390)
    def test_prose_and_labels_only(self):
        text='Di tengah hujan sore itu, Mira memesan dua tiket untuk pertunjukan wayang malam.'
        self.assertEqual(lib.clean(text),text)
        for bad in [None,'a b','123 @secret www.spyrm.test '+text,'a\n```sh\n'+text,'//http://example.com '+text]:
            self.assertEqual(lib.clean(bad),None)
    def test_no_cross_split_document_reuse(self):
        texts=['river ','ocean ','sky ','sun ','plate ','play ']
        records=[(i,'en',w.strip()*20) for i,w in enumerate(texts)]
        pairs=lib.select(records,6)
        self.assertEqual(len(pairs),6)
        with self.assertRaises(ValueError):lib.select(records[:5]+records[:1],6)
        with self.assertRaises(ValueError):lib.select(records[:5]+[(0,'en','lamp'*20)],6)
if __name__=='__main__':unittest.main()
