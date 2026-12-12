# AgentDock 연동 규격 (초안 v0)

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

## 예정 파라미터
| 파라미터 | 의미 |
|---|---|
| `return` | `postMessage` 응답을 받을 AgentDock origin (허용 목록과 정확히 일치해야 함) |

## 3단계 — postMessage 핸드오프 (설계)
SnapPrompt를 AgentDock이 `window.open`으로 열고, 사용자가 "AgentDock으로 보내기"를 누르면:
```ts
opener.postMessage({
  type: 'snapprompt/result', version: 1,
  project: string, target: 'claude' | 'chatgpt' | 'codex' | 'other',
  markdown: string,                 // 번호별 지시문
  images: { name: string; png: Blob; width: number; height: number }[],  // 원본 해상도
  composite?: Blob,                 // 대상이 텍스트+이미지 동시 붙여넣기를 지원하지 않을 때
}, returnOrigin);
```
- 수신 측은 `event.origin` 검증 필수. SnapPrompt는 `return`이 허용 목록에 없으면 전송하지 않는다.
- 데이터는 브라우저 간 메시지로만 이동(서버 없음). 실제 AI 세션 입력은 AgentDock이 사용자 확인 후 수행.

## 미정
- AgentDock 측 허용 origin 목록, 프로젝트 ID 형식
