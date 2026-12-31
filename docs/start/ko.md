# Spyrm · 빠른 시작

[영문 안내서](../../README.md) · [보안](../../SECURITY.md)

최신 브라우저에서 **spyrm-offline.html** 파일을 여세요. 그룹별 예시를 수정한 뒤 모델을 학습시키고 새로운 문장으로 시험해 보세요. 가중치는 JSON 파일로 저장하거나 오프라인에서 작동하는 HTML 도구로 내보낼 수 있습니다.

실험 기록을 보관하려면 [데스크톱 미리 보기 버전](../desktop.md)을 사용하세요. 언어 모델과 학습 환경은 별도로 설치해야 합니다.

[Echo Library](../library.md)에서 PDF에 관해 질문하고 인용된 문장을 확인하세요. [GPU를 선택](../accelerators.md)하고 다른 사람을 초대해 모델을 사용해 볼 수도 있습니다.

## 소스 코드에서 실행하기

Node.js 22 이상이 필요합니다. 프로젝트 루트에서 새 출력 폴더를 지정하고 다음 명령을 실행하세요.

```sh
node cli.mjs train tools --out runs/first
node cli.mjs predict runs/first "Show me the release notes"
```

예상 분류 결과는 `releases`입니다. 주제와 관련 없는 질문도 입력해 보세요. 분류 결과가 틀릴 수 있으며 도구는 자동으로 실행되지 않습니다.

`npm start`를 실행하고 [로컬 실험실](http://127.0.0.1:4937/)을 여세요. Ctrl+C를 누르면 서버가 종료됩니다. 내보낸 파일에는 예시의 단어가 남을 수 있으니 개인정보를 보호하세요.
