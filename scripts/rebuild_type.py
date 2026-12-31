"""Build the regional UI subsets using verified local sources. SPDX-License-Identifier: MIT"""
import argparse
from hashlib import sha256
import json
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1] / 'public'
LICENSE = '1c05c68c34f9708415aada51f17e1b0092d2cea709bf4a94cd38114f9e73d7d9'
SOURCE = {
    'JP': 'c2f3b4d463500a2ddcd3849cded1fceeb9fd6d1c32e6cbecd568453ba50fc68f',
    'KR': '194018e6b2b293a7964f037b25c0249ce1418bc9ab3c971060a03aa57861e252',
    'SC': 'a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da',
}


def checked(path, expected):
    if not path.is_file() or sha256(path.read_bytes()).hexdigest() != expected:
        raise ValueError(f'Unexpected input. Check {path.name}')


def glyphs(region):
    # Include the region's labels from the nine-language tables and the
    # standalone translation pack. Never scan datasets or visitor text.
    keep = set('：，。、・！「」【】／？')
    files = [*ROOT.glob('*.js'), *ROOT.glob('*.mjs'), *(ROOT / 'lang').glob('*.mjs'), *ROOT.glob('*.html')]
    for path in files:
        for line in path.read_text(encoding='utf8').splitlines():
            if line.count('|') == 8:
                line = line.split('|')[{'JP': 5, 'KR': 6, 'SC': 7}[region]]
            elif path.stem in ('ja', 'ko', 'zh') and path.stem != {'JP': 'ja', 'KR': 'ko', 'SC': 'zh'}[region]:
                continue
            for ch in line:
                n = ord(ch)
                han_kana = 0x3000 <= n < 0x3100 or 0x3400 <= n <= 0x9fff
                hangul = 0xac00 <= n <= 0xd7af
                if (hangul if region == 'KR' else han_kana) or 0xff00 <= n <= 0xffef:
                    keep.add(ch)
    # Cover the six original visitor questions. Free-form responses can
    # use native fallbacks. Do not derive a font from model predictions.
    deck = json.loads((ROOT.parent / 'scripts/reader_cards.json').read_bytes())
    locale = {'JP': 'ja', 'KR': 'ko', 'SC': 'zh'}[region]
    for row in deck.values():
        for ch in row[locale]:
            n = ord(ch)
            if 0x3000 <= n < 0x3100 or 0x3400 <= n <= 0x9fff or 0xac00 <= n <= 0xd7af or 0xff00 <= n <= 0xffef:
                keep.add(ch)
    return {ord(c) for c in keep}


def build(base, region, folder):
    font = TTFont(base, recalcTimestamp=False)
    points = glyphs(region).intersection(font.getBestCmap())
    options = subset.Options()
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14, 16, 17, 25] + list(range(256, 310))
    options.hinting = False
    options.layout_features = ['locl', 'ccmp']
    cut = subset.Subsetter(options=options)
    cut.populate(unicodes=points)
    cut.subset(font)
    family, short = 'Spyrm UI ' + region, 'SpyrmUI' + region
    rename = {1: family, 3: short+'-UI-2026', 4: family, 6: short, 16: family, 25: short}
    table = font['name']
    for name in list(table.names):
        if name.nameID in rename:
            table.setName(rename[name.nameID], name.nameID, name.platformID, name.platEncID, name.langID)
    font.flavor = 'woff2'
    dest = folder / f'spyrm-ui-{region.lower()}.woff2'
    font.save(dest)
    result = TTFont(dest)
    if not points or not points.issubset(result.getBestCmap()) or not result['name'].getDebugName(13):
        raise ValueError('Missing glyphs or license')
    print(dest.name, len(points), dest.stat().st_size, sha256(dest.read_bytes()).hexdigest())


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    checked(ROOT / 'fonts' / 'OFL-Noto-Sans-CJK.txt', LICENSE)
    for key, digest in SOURCE.items():
        checked(args.source / f'NotoSans{key}.ttf', digest)
    args.out.mkdir()
    for key in SOURCE:
        build(args.source / f'NotoSans{key}.ttf', key, args.out)
