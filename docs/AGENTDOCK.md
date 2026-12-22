# AgentDock 연동 규격 (v1)

목표: AgentDock에서 고른 **프로젝트 + 대상 AI**에 맞춰 SnapPrompt가 복사 방식을 자동 설정하고, 결과(이미지·지시문)를 사용자 확인 후 해당 세션으로 넘긴다. 전송은 항상 사용자가 실행한다.

## 1단계 — 딥링크 (구현됨)
```
https://oyueo-mm.github.io/SnapPrompt/?target=claude|chatgpt|codex|other
```
- `target`: 대상 AI. 복사 방식은 `src/core/targets.ts`의 대상별 기본값(사용자가 바꾼 값이 있으면 그것).
- 알 수 없는 값은 무시하고 저장된 설정 사용.

## 2단계 — 프로젝트 (구현됨)
```
?target=chatgpt&project=my-app
```
- `project`(영문·숫자·`._-`, 64자 이내): 대상·복사 방식 선택을 프로젝트별로 기억(`localStorage` `copy:<project>`). 처음엔 전역 설정에서 시작.
- 다중 이미지: 텍스트는 `[이미지 n]` 머리글 + 연속 번호, 이미지는 세로 결합 1장(합성 방식은 결합 이미지 아래 지시문).

- `mode`(구현됨): `both`/`composite`/`sequence`/`image`/`text`. 해당 대상의 복사 방식으로 저장(사용자가 이후 바꿀 수 있음). 잘못된 값은 무시.
- 예: `?project=my-app&target=chatgpt&mode=sequence`

## 3단계 — "AgentDock으로 보내기" (구현됨, AgentDock v0.7.0 수신과 맞춤)
AgentDock 패널이 `window.open`으로 연 창에서만 버튼이 보인다.
```
https://oyueo-mm.github.io/SnapPrompt/?target=claude&project=p-xxxxxxxx&return=chrome-extension://nhpklcbloldfeobacdhhokdiokoolfce
```
버튼 표시 조건(모두 만족): `return`이 위 확장 origin과 **정확히 일치**, `project`가 `p-[a-z0-9]{8}`, `window.opener`가 있음. 하나라도 아니면 버튼 없음(복사 기능은 그대로).

### 결과 메시지 `snapprompt/result` v1
```ts
opener.postMessage({
  type: 'snapprompt/result', version: 1,
  id: string,                       // crypto.randomUUID(), ACK 짝 맞추기용 (v0.7.0 수신은 무시해도 됨)
  project: 'p-xxxxxxxx',            // 이 창을 연 토큰 그대로
  target: 'claude' | 'chatgpt' | 'codex' | 'other',
  markdown: string,                 // 복사와 같은 번호별 지시문 (여러 이미지면 [이미지 n])
  images: { name: 'snapprompt-n.png', png: Blob /* image/png, 원본 해상도 */, width, height }[],
  composite?: Blob,                 // 대상 복사 방식이 '합성 이미지'일 때만
}, 'chrome-extension://nhpklcbloldfeobacdhhokdiokoolfce');   // targetOrigin 고정 → 다른 opener면 브라우저가 버림
```
보내기 전 검사(수신 측이 조용히 자르거나 버리는 조건을 먼저 막음, 해상도는 절대 줄이지 않음): 지시문 비어 있음, 20,000자 초과, 이미지 20장 초과, 장당 10MiB 초과, 이미지+합성 합계 50MiB 초과 → 이유를 표시하고 보내지 않음.

### 확인 응답 `snapprompt/ack` v1 (AgentDock 0.8.0부터, AgentDock PR #17)
AgentDock은 대기열 추가가 **끝난 뒤** 보낸 창에 응답:
```ts
(ev.source as Window).postMessage(
  { type: 'snapprompt/ack', version: 1, id: ev.data.id, ok: true }
  // 거부 시: { ..., ok: false, reason: 'origin' | 'format' | 'unknown-project' | 'empty' | 'too-large' | 'storage' }
  // 같은 id 재수신: 다시 넣지 않고 { ..., ok: true, duplicate: true }
, 'https://oyueo-mm.github.io');
```
SnapPrompt는 `ev.source === window.opener`, `ev.origin`이 확장 origin, `id` 일치일 때만 받는다.
- ACK `ok:true` → "AgentDock 대기열에 추가됨", 버튼 "AgentDock에 보냄"(같은 내용 재전송은 확인 후에만).
- ACK `ok:false` → 이유 표시, 성공으로 표시하지 않음.
- 5초 안에 ACK 없음(v0.7.0 포함) → "확인 응답이 없습니다 — 패널에서 대기열 추가 안내 확인" 경고 + "대신 복사". **성공으로 표시하지 않음.** 30초 안에 늦게 온 ACK는 "보냄"으로 바로잡음. 같은 내용을 다시 보내려 하면 중복 가능성을 경고하고 확인 후에만 보냄(v0.7.0 수신은 id로 중복을 거르지 않음).
- 같은 순간 두 번 클릭해도 한 번만 보냄.
- opener 닫힘 → 보내지 않고 안내.

AgentDock 0.8.0: 이미지·대기열 저장을 다시 읽어 확인한 뒤에만 `ok:true`, 거부·저장 실패는 이유와 함께 응답(저장 실패 시 되돌림). 한도 초과·PNG 아님은 전체 거부(0.7.0은 조용히 자름). 같은 id는 한 번만 저장. `id`가 없는 메시지는 이전처럼 받고 응답하지 않음.

호환성(실제 빌드끼리 교차 확인, `npm run compat:agentdock`): SnapPrompt 현재 ↔ AgentDock 0.8.0 = 성공 표시·대기열 1건·잘못된 프로젝트 거부 표시 / ↔ AgentDock 0.7.0 = "확인 응답 없음" 경고(성공 표시 안 함)·대기열 1건.

## 자동 실행과 무클릭 전송 금지
AgentDock 하네스의 자동 실행은 2026-12-15 정지했다가 2026-12-22 사용자 승인으로 재개했다. SnapPrompt 동작에는 영향이 없다. SnapPrompt는 버튼 클릭 없이 절대 보내지 않으며 E2E로 고정(편집·복사·Ctrl+Enter·새로고침 → 전송 0건). 하네스(`npm run compat:agentdock`, E2E 가짜 AgentDock 창)는 계속 유지·확장.

## 미정
- 실제 사이드 패널에서 사용자 확인(Claude in Chrome은 확장 페이지 조작 불가)
