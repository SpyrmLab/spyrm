# Spyrm · 빠른 시작

[영문 안내서](../../README.md) · [보안](../../SECURITY.md)

## 브라우저에서 메시지 분류하기

1. [브라우저에서 학습 도구를 여세요](https://spyrmlab.github.io/spyrm/). 오프라인에서 사용하려면 [spyrm-offline.html](https://github.com/SpyrmLab/spyrm/releases/download/v0.30.0/spyrm-offline.html) 파일을 내려받아 여세요. 화면 상단 메뉴에서 **한국어**를 선택하세요.
2. 영어 예시는 그대로 두고 **CPU**를 선택한 다음 **모델 학습**을 누르세요.
3. **모델 테스트**에 `Can you track my package?`를 입력한 다음, 내용을 지우고 `Please refund my jacket`을 입력하세요. 예상 결과는 각각 `Delivery`(배송)와 `Returns`(반품)입니다.

`Where is the moon?`도 입력해 보세요. 어느 범주에도 속하지 않는 질문인데 CPU 테스트에서 모델은 `Delivery`로 분류했습니다. 예시 몇 개를 직접 작성한 메시지로 바꾸고 다시 학습시킨 뒤 결과를 비교해 보세요.

**다운로드 HTML**을 누르면 인터넷 연결 없이 사용할 수 있는 분류 도구가 저장됩니다. 모델을 JSON 파일로 저장할 수도 있습니다. 두 파일 모두 예시에 나온 단어를 포함할 수 있으므로 비공개 데이터를 사용했다면 공유하지 마세요.

## 실험 기록 저장 및 출처 확인

[데스크톱 미리 보기 버전](../desktop.md)은 실험 기록을 저장합니다. [Echo Library](../library.md)에서 PDF를 검색하고 인용된 원문을 확인할 수 있습니다. 답변을 생성하려면 언어 모델을 별도로 설치하세요. [GPU 설정 안내](../accelerators.md)도 참고하세요.

## 소스 코드에서 실행하기

Git과 Node.js 22 이상이 필요합니다. `spyrm`이라는 하위 폴더가 없는 위치에서 터미널을 여세요.

```sh
git clone https://github.com/SpyrmLab/spyrm.git
cd spyrm
node cli.mjs train tools --out runs/first
node cli.mjs predict runs/first "Show me the release notes"
```

출력에서 `"route": "releases"`를 확인하세요. 모델은 분류 결과만 제안하며 명령을 실행하지 않습니다. 다시 학습시키려면 [학습과 예측 명령](../cli.md) 모두에서 `runs/first`를 새 경로로 바꾸세요.

`spyrm` 폴더에서 `npm start`를 실행한 뒤 브라우저에서 `http://127.0.0.1:4937/`을 여세요. 터미널에서 `Ctrl+C`를 누르면 서버가 종료됩니다.
