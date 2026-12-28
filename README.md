# Memory Lab

HBM과 Conventional DRAM을 한 문제씩 학습하는 개인용 웹 앱이다. 운영 서버에 연결하기 전에 공개 예제로 동작을 확인한다.

## 바로 실행

1. 공개 자료로 혼자 연습하려면 `dist/Memory-Lab.html`을 브라우저로 연다. 파일 실행을 차단하는 환경에서는 다음 로컬 실행 절차를 사용한다.
2. 소스와 테스트에는 Node.js 24.15 이상 24.x를 사용한다. 외부 패키지 설치는 필요 없다. 압축을 푼 폴더에서 아래 명령을 실행한다.
3. 브라우저에서 [학습실](http://127.0.0.1:4310/)을 연다. 서버를 중지하려면 터미널에서 Ctrl+C를 누른다.

```sh
node --version
npm test
npm run build
npm start
```

기본 실행은 공개 자료 자가 채점이다. 정적 HTML은 문항과 정답을 포함한다. 이 파일과 공개 문항 파일에는 사내 자료를 넣지 않는다. 개인용 시범 서버는 루프백 전용이다. 동료에게 포트를 공유하거나 외부 호스팅에 올리지 않는다.

## 사내에서 읽는 순서

- 통합 설명서 `Memory-Lab-Guide.html`에서 설계와 검증 순서를 확인한다.
- `docs/IMPLEMENTATION.md`는 실행 모드, 학습 엔진, API와 저장 규칙을 설명한다.
- `docs/JUDGE.md`와 `docs/CALIBRATION.md`는 모델 연결, 형식 검사와 채점 비교 방법을 설명한다.
- `docs/EVIDENCE.md`는 사내 스펙과 강의 자료의 추출, 검토, 접근 취소를 설명한다.
- `docs/HANDOFF.md`에는 사내 코딩 에이전트에 한 단계씩 전달할 작업 지시와 인수 기준이 있다.

학습 방식은 [Jane Street Socratic Tutor](https://github.com/janestreet/agent_skills/blob/master/socratic-tutor/SKILL.md)에서 착안했다. 코드는 독립적으로 작성했다. 이 프로젝트는 Jane Street 또는 메모리 제조사의 공식 제품이 아니다.
