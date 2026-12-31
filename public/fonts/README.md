# Interface type

TASA Orbiter and Commit Mono cover the primary interface. The [SIL Open Font License](OFL-Noto-Sans-CJK.txt) also covers three regional subsets of Noto Sans from [Google Fonts](https://github.com/google/fonts/tree/d50d12f162efc7bde4ce60f64b03949c56c9f317/ofl). Each subset retains the original copyright and license metadata. We selected the characters used by the Japanese, Korean and Simplified Chinese interfaces and the six original visitor questions, kept variable weights, removed hinting, reduced layout features, renamed the family and encoded the result as WOFF2. The original fonts have no dependency on Spyrm.

A visitor can use the interface without contacting any font provider. The language menu prepares the three small faces on focus or pointer press. If the device reports data saving or a slow 2G connection, it skips this step. Other text can still use system fonts.

## Refresh after changing labels

The prepared files ship with the project. To rebuild, use a fresh temporary folder, Python 3.12 and the following commands from the project root. The example uses Bash or Zsh. Check the size, coverage and screenshots before replacing any bundled file.

```sh
set -e
work=$(mktemp -d)
rev=d50d12f162efc7bde4ce60f64b03949c56c9f317
for region in JP KR SC
do
  family=$(echo "$region" | tr '[:upper:]' '[:lower:]')
  url="https://raw.githubusercontent.com/google/fonts/$rev/ofl/notosans$family"
  curl -fsSL "$url/NotoSans$region%5Bwght%5D.ttf" -o "$work/NotoSans$region.ttf"
  curl -fsSL "$url/OFL.txt" -o "$work/OFL-$region.txt"
  cmp "$work/OFL-$region.txt" public/fonts/OFL-Noto-Sans-CJK.txt
done
python3.12 -m venv "$work/tools"
"$work/tools/bin/python" -m pip install fonttools==4.59.2 brotli==1.1.0
"$work/tools/bin/python" scripts/rebuild_type.py --source "$work" --out "$work/result"
```

The script checks the original source hashes, reads only the authored interface files and writes to a new directory. The original typefaces and each subset remain under the SIL Open Font License.
