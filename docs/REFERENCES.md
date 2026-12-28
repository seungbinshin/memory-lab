# 출처와 검증 범위

## 학습 설계

[Jane Street · Socratic Tutor](https://raw.githubusercontent.com/janestreet/agent_skills/master/socratic-tutor/SKILL.md)의 공개 학습 원칙을 참고했다. 문항과 구현 코드는 이 프로젝트에서 별도로 작성했다. 원본의 텍스트 진행표를 웹 숙련도 지도로 구현했다. 자동 복원과 설정 메뉴가 텍스트 명령 일부를 대신한다. 세션을 다른 장치로 옮기는 기능과 자유 질의응답은 포함하지 않았다.

## 기술 자료

- [AMD PG276 · Raw Throughput Evaluation](https://docs.amd.com/r/en-US/pg276-axi-hbm/Raw-Throughput-Evaluation) · 핀당 전송률과 데이터 폭으로 계산하는 이론 대역폭, 리프레시로 인한 손실. 제품 수치는 이 구현에 한정한다.
- [AMD PG276 · HBM Topology](https://docs.amd.com/r/en-US/pg276-axi-hbm/HBM-Topology) · 해당 컨트롤러의 채널 구성, 의사 채널의 데이터 경로와 공유 명령 버스. 다른 세대에는 그대로 적용하지 않는다.
- [AMD PG276 · HBM Performance Concepts](https://docs.amd.com/r/en-US/pg276-axi-hbm/HBM-Performance-Concepts) · 주소 배치와 접근 방식이 실제 처리량에 미치는 영향.
- [SK hynix · HBM 패키지 구성](https://news.skhynix.com/en/sk-hynix-partners-with-tsmc-to-strengthen-hbm-technological-leadership/) · HBM 베이스 다이 설명과 각주 1·2. TSV와 인터포저가 연결하는 부품을 구분한다.
- [삼성반도체 · 인공지능의 발전과 AI Chip, 이를 뒷받침하는 HBM](https://semiconductor.samsung.com/kr/news-events/tech-blog/part-1-the-evolution-of-ai-and-ai-chips-and-the-hbm-that-powers-them/) · 「AI의 요구와 함께 발전하는 HBM」. 적층 단수와 다이당 용량을 구분한다.
- [MIT 6.004 · Computation Structures, 14.1](https://ocw.mit.edu/courses/6-004-computation-structures-spring-2017/pages/c14/c14s1/) · DRAM 셀 설명. 전하 누설, 읽기와 복원, 리프레시, 같은 행에서 다른 열을 읽는 동작.
- [Lee 외 · Tiered-Latency DRAM, §2](https://users.ece.cmu.edu/~yoonguk/papers/lee-hpca13.pdf#page=4) · 그림 4~6과 표 2. 일반 DRAM의 감지·복원, 행 버퍼, 명령 사이의 최소 시간. 연습용 수치는 별도 가정이다.

제품별 속도와 시간의 최신 규격을 제공하는 과정은 아니다. 숫자를 넣은 문제는 해당 문제에서 가정한 조건만 사용한다. 실제 제품 판단에는 권한이 있는 원본의 적용 조건과 최신 개정을 확인한다.

## 구현 참고 자료

- [Node.js 24 SQLite](https://nodejs.org/download/release/v24.16.0/docs/api/sqlite.html)에서 내장 모듈과 안정화 단계를 확인할 수 있다.
- [OWASP RAG Security](https://cheatsheetseries.owasp.org/cheatsheets/RAG_Security_Cheat_Sheet.html)는 문서 접근 제어와 파생 조각의 권한 관리를 다룬다.
- [OWASP Prompt Injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)은 모델 입력과 출력을 애플리케이션이 별도로 검증해야 하는 이유를 설명한다.

## 이번 검증에서 구분한 결과

| 구분 | 확인한 내용 | 아직 확인하지 않은 내용 |
|---|---|---|
| 자동 테스트 | 상태 전이, 오류 처리, 출처 검증, 서버 응답, 진도 복원, 검수 도구 | 사내망 연결, 사내 권한 정책 |
| 브라우저 점검 | 진단, 자가 채점, 보조 질문, 다른 문제로 재시험, 재시작, 계산 조건 변경 | 사내 표준 PC, 실제 모바일 기기의 저장 동작 |
| 모델 | 모의 응답 검증, 공개 검수 답안 24개의 구조 | 실제 모델의 정확도, 응답 속도, 추론 비용 |
| 사내 지식 | 합성 개정·권한 사례와 공개 근거 묶음 | 실제 강의와 스펙의 합치 여부, 사내 문서 사용 승인 |
