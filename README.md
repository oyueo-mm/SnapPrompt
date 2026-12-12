# SnapPrompt

스크린샷에 수정할 곳을 표시하고, 번호별 지시사항과 함께 **한 번에 복사**해 ChatGPT·Claude 등에 붙여넣는 브라우저 편집기.
설치·회원가입·서버 없음. 이미지와 작업 내용은 브라우저 안(IndexedDB)에만 저장됩니다.

**바로 사용:** https://oyueo-mm.github.io/SnapPrompt/

## 사용법
1. `Ctrl+V`로 스크린샷 붙여넣기 (또는 끌어다 놓기 / 열기)
2. 영역(R)·원(O)·화살표(A)·펜(P)으로 표시 → 오른쪽에 번호 항목이 생기고 바로 입력
3. `Ctrl+Enter` 또는 **전체 복사** → AI 입력창에 `Ctrl+V`

하단에서 붙여넣을 서비스(Claude·ChatGPT·Codex·기타)를 고르면 복사 방식이 자동으로 정해집니다(Claude: 이미지+텍스트, ChatGPT: 합성 이미지). 직접 바꾼 방식은 서비스별로 기억합니다. 복사 후 내용을 고치면 버튼이 "다시 복사"로 바뀝니다.
민감정보는 **가리기(X)** 를 사용하세요. 모자이크·흐림은 완전한 제거 수단이 아닙니다. 단축키는 `?`.

## 개발
```bash
npm ci
npm run dev       # 개발 서버
npm run check     # 타입·린트·단위 테스트·빌드
npm run e2e       # Playwright (빌드 후)
```
문서: `CLAUDE.md`(규칙) · `NEXT_CHAT.md`(현재 상태) · `docs/`(로드맵·백로그·결정·정책·검증·조사)
