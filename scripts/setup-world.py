#!/usr/bin/env python3
"""Optional field lessons and Qwen weights. SPDX-License-Identifier: MIT"""
import argparse
import hashlib
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

from world_data import RAW, payload, practice
from dialogue_data import INPUTS, dialogue
from field_library import library
from list_data import lists
from member_data import READING, members
from workshop import WORKSHOP, workshop
import notebook_data
from bridge_data import HOT, bridges

ROOT=Path(__file__).resolve().parents[1]
REV='7ae557604adf67be50417f59c2c2f167def9a775'
MODEL_ROOT='https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct/resolve/'+REV+'/'
FILES={
    'LICENSE': (11343,'832dd9e00a68dd83b3c3fb9f5588dad7dcf337a0db50f7d9483f310cd292e92e'),
    'config.json': (659,'18e18afcaccafade98daf13a54092927904649e1dd4eba8299ab717d5d94ff45'),
    'generation_config.json': (242,'e558847a8b4402616f1273797b015104dc266fe4b520056fca88823ba8f8ebe6'),
    'merges.txt': (1671839,'599bab54075088774b1733fde865d5bd747cbcc7a547c5bc12610e874e26f5e3'),
    'model.safetensors': (988097824,'fdf756fa7fcbe7404d5c60e26bff1a0c8b8aa1f72ced49e7dd0210fe288fb7fe'),
    'tokenizer.json': (7031645,'c0382117ea329cdf097041132f6d735924b697924d6f6fc3945713e96ce87539'),
    'tokenizer_config.json': (7305,'5b5d4f65d0acd3b2d56a35b56d374a36cbc1c8fa5cf3b3febbbfabf22f359583'),
    'vocab.json': (2776833,'ca10d7e9fb3ed18575dd1e277a2579c16d108e32f27439684afa0e10b1440910')
}
BRIDGES=(155700,'4b9cccaf5674e31500cbe6f4dbe96e8524b75195382c7ae6db5ef3c506c94afc')
BRIDGE_TEST=(70675,'a07764e1276ab626727a2dad4f1abee8979abceeaec29726f1813ecadcdc1c76')
MEMBERS=(268901,'3c925ec65e27faa064b3c1ddd5df60a9822cb501d6c945b1f403fdb383afe82a')
MEMBER_TEST=(60988,'16690392c1f4f95daa4e1073eedea9dffb6efec2b34c94117f56f321374e0d28')
LISTS=(87541,'ee3d437ba4504af88a54399e1b3d0588caf920cc2f4420cf14aab6347f7cba85')
LIST_TEST=(103647,'ba3348703b3f07f44d49c55147313c8a3a81d66c2ed0da738d1f985a9017ac36')
LIBRARY=(582725,'6f6bccfc7036e7369463ff865932aefaeed6361e403c9ad441e9ffb6e5eaaace')
TRANSFER=(127052,'d7c3037d178dcce18331c1e3caf79392cf3d32f3278d9c52a9e136a4fbbf53e6')
DIALOGUE=(65301,'5c8a1369c0203e879babf8c34ee714d6324c3b61c843e560ba1b1a0d6a73371c')
DIALOGUE_TEST=(75562,'b6b7b3d250d0abb28d2a3d0db0860f1208781b6a42a53de4c9c9b51f13af748c')
TEST=(340768,'2e51068cc450aa701c64bdf76ba7050ce1b3931fe630079fe848800a2e2441ae')
PRACTICE=(262034,'82ad858b48856e60a16f05c47d8cb60ae4ebc8342e0e7bdbfd805f548bf56943')


def verify(path,size,digest):
    if not path.is_file() or path.is_symlink() or path.stat().st_size!=size:
        raise ValueError('Expected a regular file of '+str(size)+' bytes at '+str(path))
    with path.open('rb') as source:
        if hashlib.file_digest(source,'sha256').hexdigest()!=digest:
            raise ValueError('Input hash mismatch for '+str(path))


def install_file(path,url,size,digest,content=None):
    if path.exists() or path.is_symlink():
        verify(path,size,digest)
        return
    with NamedTemporaryFile(dir=path.parent,prefix='.partial-') as tmp:
        if content is not None:
            tmp.write(content)
        else:
            print('Downloading',path.name,size,'bytes',flush=True)
            with urlopen(url,timeout=120) as response:
                if not response.geturl().startswith('https://'):
                    raise ValueError('Expected HTTPS.')
                while block:=response.read(1024*1024):
                    if tmp.tell()+len(block)>size:
                        raise ValueError('Unexpected download length.')
                    tmp.write(block)
        tmp.flush()
        verify(Path(tmp.name),size,digest)
        os.link(tmp.name,path)


def main():
    p=argparse.ArgumentParser()
    mode=p.add_mutually_exclusive_group(required=True)
    mode.add_argument('--install',action='store_true')
    mode.add_argument('--verify',action='store_true')
    mode.add_argument('--prepare',action='store_true',help='Regenerate packs using existing files offline.')
    p.add_argument('--runtime',type=Path,default=ROOT/'runtime')
    p.add_argument('--base',type=Path)
    p.add_argument('--raw',type=Path)
    p.add_argument('--weights-only',action='store_true',help='Skip all data acquisition and pack verification.')
    p.add_argument('--benchmark',action='store_true',help='Also materialize and verify the full evaluation pack.')
    p.add_argument('--members',action='store_true',help='Include longer writing, additional languages, TyDi QA, HotpotQA and recurring workshop examples.')
    p.add_argument('--writing',action='store_true',help='Include 72 additional writing examples in nine languages. Requires --members.')
    a=p.parse_args()
    if a.writing and not a.members:
        p.error('--writing requires --members')
    if a.weights_only and (a.prepare or a.benchmark or a.members):
        p.error('--weights-only cannot be combined with --benchmark, --members or --prepare')
    if a.members and not a.verify:
        try:
            import pyarrow.parquet  # only needed to read the pinned original articles
        except ImportError:
            p.error('Install pyarrow==22.0.0 for preparation. See docs/field-lab.md.')
    os.umask(0o077)
    root=a.runtime
    base=a.base or root/'qwen2.5'
    raw=a.raw or root/'field-inputs'
    for d in (root,base,raw):
        if d.is_symlink():
            raise ValueError('Do not use symlinks for the runtime.')
        if a.install:
            d.mkdir(parents=True,exist_ok=True,mode=0o700)
    for name,(size,digest) in FILES.items():
        if a.install:
            install_file(base/name,MODEL_ROOT+name,size,digest)
        verify(base/name,size,digest)
    if a.weights_only:
        print('Verified Qwen2.5-0.5B-Instruct weights and tokenizer.')
        return
    inputs={**RAW,**INPUTS}
    if a.members:
        inputs.update(READING)
        inputs.update(HOT)
        if a.writing:
            inputs.update(notebook_data.EXTRA)
    if a.install:
        for name,(url,size,digest) in inputs.items():
            install_file(raw/name,url,size,digest)
    if a.install or a.prepare:
        for name,(_,size,digest) in inputs.items():
            verify(raw/name,size,digest)
        data=payload(raw)
        conversations,complete=dialogue(raw/'oasst.gz',json.loads(data))
        bank,unseen=library(raw,json.loads(data),json.loads(complete))
        items,all_items=lists(raw/'dolly')
        if a.members:
            supplement,tests=members(raw,[data,complete,bank,unseen,all_items])
            articles,more=bridges(raw,[data,complete,bank,unseen,all_items,supplement,tests])
            recurrent=workshop(raw,[data,complete,bank,unseen,all_items,supplement,tests,articles,more])
            if a.writing:
                writing,exam=notebook_data.notebooks(notebook_data.load_rows(raw),
                    [data,complete,bank,unseen,all_items,supplement,tests,articles,more,recurrent])
                install_file(root/'writing-lessons.json',None,*notebook_data.PRACTICE,content=writing)
                if a.benchmark:
                    install_file(root/'writing-tests.json',None,*notebook_data.EXAM,content=exam)
            install_file(root/'workshop.json',None,*WORKSHOP,content=recurrent)
            install_file(root/'bridge-lessons.json',None,*BRIDGES,content=articles)
            install_file(root/'member-lessons.json',None,*MEMBERS,content=supplement)
            if a.benchmark:
                install_file(root/'bridge-tests.json',None,*BRIDGE_TEST,content=more)
                install_file(root/'member-tests.json',None,*MEMBER_TEST,content=tests)
        install_file(root/'lists.json',None,*LISTS,content=items)
        install_file(root/'library.json',None,*LIBRARY,content=bank)
        install_file(root/'dialogue.json',None,*DIALOGUE,content=conversations)
        if a.benchmark:
            install_file(root/'list-tests.json',None,*LIST_TEST,content=all_items)
            install_file(root/'transfer.json',None,*TRANSFER,content=unseen)
            install_file(root/'dialogue-tests.json',None,*DIALOGUE_TEST,content=complete)
            install_file(root/'lessons.json',None,*TEST,content=data)
        install_file(root/'practice.json',None,*PRACTICE,content=practice(data))
    verify(root/'practice.json',*PRACTICE)
    verify(root/'dialogue.json',*DIALOGUE)
    verify(root/'library.json',*LIBRARY)
    verify(root/'lists.json',*LISTS)
    if a.benchmark:
        verify(root/'list-tests.json',*LIST_TEST)
        verify(root/'transfer.json',*TRANSFER)
        verify(root/'lessons.json',*TEST)
        verify(root/'dialogue-tests.json',*DIALOGUE_TEST)
    if a.members:
        verify(root/'member-lessons.json',*MEMBERS)
        verify(root/'bridge-lessons.json',*BRIDGES)
        verify(root/'workshop.json',*WORKSHOP)
        if a.writing:
            verify(root/'writing-lessons.json',*notebook_data.PRACTICE)
            if a.benchmark:
                verify(root/'writing-tests.json',*notebook_data.EXAM)
        if a.benchmark:
            verify(root/'member-tests.json',*MEMBER_TEST)
            verify(root/'bridge-tests.json',*BRIDGE_TEST)
            from corpus import check_pack
            counts=check_pack(root)
            n=sum(counts[k] for k in ('field','transfer','lists','passages','longer'))
            if a.writing:
                from corpus import audit, load_splits
                groups=load_splits(root)
                batches=json.loads((root/'writing-lessons.json').read_bytes())
                sealed=json.loads((root/'writing-tests.json').read_bytes())
                groups['train'].extend(batches['train'])
                groups['validation'].extend(sealed['validation'])
                groups['writing']=sealed['test']
                counts=audit(groups)
                n+=counts['writing']
            print(f"Checked {counts['train']} training, {counts['validation']} validation, "
                  f"{counts['review']} review and {n} distinct evaluation prompts.")
    lessons,total=(6,2398 if a.writing else 2326) if a.members else (5,1712)
    print(f'Verified Qwen2.5-0.5B-Instruct and {lessons} lessons with {total:,} training examples.')


if __name__=='__main__':
    try:
        main()
    except (OSError,ValueError) as exc:
        raise SystemExit('Field setup failed. '+str(exc)) from None
