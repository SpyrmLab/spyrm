"""Spyrm • Local supervised LoRA for SmolLM2. JSON lines in/out, no cloud."""
import json, os, sys, random, math, time, zipfile
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", TOKENIZERS_PARALLELISM="false")
if sys.platform.startswith('linux') and os.getenv('SPYRM_CPU_BLAS')=='openblas':
    import ctypes
    ctypes.CDLL('/usr/lib/x86_64-linux-gnu/libopenblas.so.0',mode=ctypes.RTLD_GLOBAL)
import mlx.core as mx
import mlx.nn as nn
import mlx.optimizers as optim
from mlx.utils import tree_flatten
from mlx_lm import load, generate
from mlx_lm.tuner.utils import linear_to_lora_layers

BASE = 'HuggingFaceTB/SmolLM2-135M-Instruct'
REVISION = '12fd25f77366fa6b3b4b768ec3050bf629380bac'
CONFIG = dict(num_layers=8, fine_tune_type='lora', lora_parameters={
    'rank':8, 'scale':2., 'dropout':0., 'keys':['self_attn.q_proj','self_attn.v_proj']})
def emit(kind, **fields):
    print(json.dumps(dict(kind=kind, **fields),allow_nan=False),flush=True)

# Each output class is a single token; softmax is conditional on the allowed answers.
class Head:
    def __init__(self,path,labels,adapter=None):
        self.model,self.tok=load(str(Path(path).resolve()),adapter_path=str(adapter) if adapter else None)
        if mx.default_device()==mx.cpu:
            self.model.set_dtype(mx.float32)
        self.labels=labels
        self.keys=[chr(65+i) for i in range(len(labels))]
        self.tokens=mx.array([self.tok.encode(k,add_special_tokens=False)[0] for k in self.keys])
        self.menu=', '.join(k+'='+label for k,label in zip(self.keys,labels))
    def encode(self,text):
        prefix='Classify message. Reply with one letter. '+self.menu+'\nMessage: '
        suffix='\nAnswer:'
        encode=lambda s:self.tok.encode(s,add_special_tokens=False)
        tokens=encode(prefix+text+suffix)
        if len(tokens)<=256:
            return tokens
        left,right=encode(prefix),encode(suffix)
        room=256-len(left)-len(right)
        if room<16:
            raise ValueError('Use shorter class names to leave space for the message.')
        return left+encode(text)[:room]+right
    def batch(self,seqs):
        width=math.ceil(max(map(len,seqs))/16)*16
        return mx.array([row+[0]*(width-len(row)) for row in seqs]),mx.array([len(row)-1 for row in seqs])
    def logits(self,model,x,end):
        states=model.model(x)[mx.arange(x.shape[0]),end,:]
        return (states @ model.model.embed_tokens.weight[self.tokens].T).astype(mx.float32)
    def loss(self,model,x,end,targets):
        return nn.losses.cross_entropy(self.logits(model,x,end),targets).mean()
    def predict(self,texts):
        self.model.eval()
        out=[]
        for start in range(0,len(texts),8):
            args=self.batch([self.encode(t) for t in texts[start:start+8]])
            out.extend(mx.softmax(self.logits(self.model,*args),axis=-1).tolist())
        return out
    def decode(self,scores,cut):
        best=self.labels[scores.index(max(scores))]
        return dict(best=best,route=best if max(scores)>=cut else 'oos',
                    score=max(scores),scores=dict(zip(self.labels,scores)))
    def measure(self,rows,cut=None):
        prob=self.predict([t for t,_ in rows])
        pairs=[(label,self.labels[p.index(max(p))],max(p)) for p,(_,label) in zip(prob,rows)]
        def acc(c):
            return sum((b if s>=c else 'oos')==y for y,b,s in pairs)/len(rows)
        if cut is None:
            cut=max([i/100 for i in range(0,101)],key=acc)
        records=[dict(text=t,label=y,**self.decode(p,cut)) for (t,y),p in zip(rows,prob)]
        for r in records:
            del r['scores']
        return dict(cut=cut,accuracy=acc(cut),details=records)

def save(head,folder,cut):
    weights=dict(tree_flatten(head.model.trainable_parameters()))
    mx.save_safetensors(str(folder/'adapters.safetensors'),weights)
    (folder/'adapter_config.json').write_text(json.dumps(CONFIG))
    (folder/'router.json').write_text(json.dumps(dict(labels=head.labels,base=BASE,revision=REVISION,cut=cut,format='spyrm-mlx-1')))

def pack(folder):
    # Transpose MLX low-rank matrices into PEFT's (out, in) layout for Llama.
    peft={}
    for k,w in mx.load(str(folder/'adapters.safetensors')).items():
        name,suffix=k.rsplit('.',1)
        peft['base_model.model.'+name+'.lora_'+suffix[-1].upper()+'.weight']=w.T
    (folder/'peft').mkdir(exist_ok=True)
    mx.save_safetensors(str(folder/'peft'/'adapter_model.safetensors'),peft,metadata={'format':'pt'})
    (folder/'peft'/'adapter_config.json').write_text(json.dumps(dict(
        base_model_name_or_path=BASE,revision=REVISION,peft_type='LORA',task_type='CAUSAL_LM',inference_mode=True,
        r=8,lora_alpha=16,lora_dropout=0.,bias='none',target_modules=['q_proj','v_proj'],
        layers_to_transform=list(range(22,30)))))
    with zipfile.ZipFile(folder/'adapter.zip','w') as z:
        for f in ['adapters.safetensors','adapter_config.json','router.json','peft/adapter_config.json','peft/adapter_model.safetensors']:
            z.write(folder/f, f)
        z.write(__file__,'adapter.py')

def train(path,folder,req):
    seed=req['seed']
    mx.random.seed(seed)
    rng=random.Random(seed)
    data=req['data']
    labels=sorted(set(y for _,y in data['train']))
    head=Head(path,labels)
    val,test=data['val'],data['test']
    def measured(rows,cut=None):
        return head.measure(rows,cut)
    emit('phase',message='Scoring the frozen model')
    baseval=measured(val)
    base=measured(test,baseval['cut'])
    model=head.model
    model.freeze()
    linear_to_lora_layers(model,CONFIG['num_layers'],CONFIG['lora_parameters'])
    opt=optim.AdamW(learning_rate=0.0006)
    fn=nn.value_and_grad(model,head.loss)
    encoded=[(head.encode(t),labels.index(y)) for t,y in data['train']]
    epochs=req['epochs']
    best=-1
    for epoch in range(1,epochs+1):
        model.train()
        rng.shuffle(encoded)
        losses=[]
        for i in range(0,len(encoded),8):
            xs,ys=zip(*encoded[i:i+8])
            loss,grad=fn(model,*head.batch(xs),mx.array(ys))
            opt.update(model,grad)
            mx.eval(model.parameters(),opt.state,loss)
            losses.extend([loss.item()]*len(xs))
            if not math.isfinite(losses[-1]):
                raise ValueError("Non-finite loss")
            if i%32==0 or i+8>=len(encoded):
                emit('phase',message=f'Epoch {epoch} · batch {1+i//8} of {math.ceil(len(encoded)/8)}')
        emit('phase',message='Validating checkpoint')
        v=measured(val)
        if v['accuracy']>best:
            best=v['accuracy']
            bestepoch=epoch
            cut=v['cut']
            save(head,folder,cut)
        emit('progress',mode='LoRA',epoch=epoch,step=epoch,total=epochs,accuracy=v['accuracy'],cut=v['cut'],
            score=v['accuracy'],bestScore=best,bestMode='LoRA',bestEpoch=bestepoch,
            coverage=sum(d['route']!='oos' for d in v['details'])/len(val),validationRows=len(val),loss=sum(losses)/len(losses),
            memory=mx.get_peak_memory(),rehearsed=0)
    emit('phase',message='Testing the best checkpoint')
    model.load_weights(str(folder/'adapters.safetensors'),strict=False)
    final=measured(test,cut)
    pack(folder)
    details=final['details']
    for row,prev in zip(details,base['details']):
        row['baselineRoute']=prev['route']
    total=len(test)
    correct=sum(r['route']==r['label'] for r in details)
    known=sum(r['label']!='oos' for r in details)
    review=sum(r['route']=='oos' for r in details)
    unknownSent=sum(r['route']!='oos' and r['label']=='oos' for r in details)
    wrong=total-correct-unknownSent-sum(r['route']=='oos' and r['label']!='oos' for r in details)
    emit('done',model=dict(mode='LoRA',labels=labels,cut=cut),report=dict(
        accuracy=final['accuracy'],baseline=base['accuracy'],baselineName='Frozen SmolLM2',coverage=1-review/total,
        details=details,correct=correct,total=total,known=known,unknown=total-known,unknownSent=unknownSent,
        wrong=wrong,review=review,attempts=[dict(mode='LoRA',epoch=bestepoch,accuracy=best)],replay=False,
        memory=mx.get_peak_memory(),epoch=bestepoch))

if __name__=='__main__':
    cmd,path,out=sys.argv[1:4]
    folder=Path(out).resolve()
    req=json.load(sys.stdin)
    if cmd=='train':
        folder.mkdir(exist_ok=True,parents=True)
        train(path,folder,req)
    elif cmd=='predict':
        cfg=json.loads((folder/'router.json').read_text())
        head=Head(path,cfg['labels'],folder)
        emit('done',predictions=[head.decode(p,cfg['cut']) for p in head.predict(req['texts'])])
    elif cmd=='chat':
        model,tok=load(str(Path(path).resolve()))
        prompt=tok.apply_chat_template(req['messages'],add_generation_prompt=True,tokenize=False)
        emit('done',answer=generate(model,tok,prompt=prompt,max_tokens=160,verbose=False))
