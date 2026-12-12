# CLAUDE.md — SnapPrompt 핵심 규칙

먼저 읽기: `NEXT_CHAT.md`(현재 상태) → 필요할 때만 `AGENTS.md`, `docs/*`.

## 제품
스크린샷 → 표시 → 번호별 지시문 → 한 번에 복사해 AI에 전달. 서버·회원가입·유료 API 없음, 데이터는 로컬에만.
UI는 밀도 높은 전문 편집기: 카드/둥근 모서리/넓은 여백/상시 안내문/브랜드 제목 금지. 속성은 선택 시에만.

## 코드
- 구조: `src/core`(순수 로직, 테스트 대상) · `src/engine`(Fabric 캔버스) · `src/export`(합성·클립보드) · `src/storage`(IndexedDB) · `src/ui`(React).
- 지시 번호는 저장하지 않는다. `instructions` 배열 순서에서 파생, 개체와는 `sid`로 연결.
- 내보내기는 항상 원본 해상도(`Editor.renderFull`). 화면 줌과 무관.
- 가리기(redact)는 불투명 채움으로 픽셀을 덮어씀. 모자이크·흐림은 보안 수단으로 표기하지 말 것.
- 의존성 추가는 근거를 `docs/DECISIONS.md`에 한 줄로.

## 작업 방식
- 브랜치 + PR. main 직접 푸시 금지(초기 커밋 제외). CI 통과 후 병합.
- 검증: `npm run check`(타입·린트·단위·빌드), `npm run e2e`(로컬은 `PW_CHANNEL=chrome`).
- 실패 테스트만 재실행. 성공 로그 전체를 읽지 말 것. 같은 실패 자동 수정은 3회까지.
- 검증 루프: 구현 → 자동 테스트(Vitest·Playwright·CI) → 배포/Preview → 브라우저 검증 → 수정 → 재검증. 상세 `docs/POLICIES.md#브라우저-검증`.
- 정형 검증은 스크립트로, 시각 판단·탐색만 Claude in Chrome. 사용자에게 브라우저 테스트를 요청하기 전에 자동화로 가능한지 먼저 확인.
- **자동화 우선:** Pages·저장소·CI/CD 설정, 배포, 오류 재현, 브라우저 검증은 사용자에게 넘기기 전에 공식 API/CLI → Claude in Chrome(로그인된 화면) 순으로 직접 시도. 둘 다 불가하거나 필수 승인일 때만 사용자 요청. 권한 확대·승인 우회 금지.
- 실제로 접근·실행하지 못한 검증은 완료로 주장하지 않는다. 승인 화면은 우회·자동 클릭 금지.
- 자동 테스트 통과 ≠ 실사용 검증. 사용자 환경이 필요한 항목은 `docs/VERIFICATION.md`에 "미검증"으로.
- 작업 종료 시 `NEXT_CHAT.md` 갱신(짧게), 반복 실수는 `docs/LESSONS.md`.
- 라이선스 추가 금지. 유료 서비스·권한 변경·민감정보 외부 전송은 사용자 승인 필요.
- 토큰 정책: `docs/POLICIES.md#토큰`.
