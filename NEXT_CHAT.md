# NEXT_CHAT — 인수인계 (최신 상태만 유지)

**상태 (2026-12-12):** Phase 0 완료, Phase 1 첫 버전 구현. 배포: https://oyueo-mm.github.io/SnapPrompt/

**동작함 (자동 검증):** 붙여넣기/드롭/열기, 영역·원·화살표·직선·펜·텍스트·형광펜·가리기·모자이크·흐림·측정·스포이트, 선택·이동·크기·회전·복제·삭제·그룹·레이어, 번호 지시 연결/재정렬, Undo/Redo, 전체 복사 5방식, PNG·합성 PNG, 프로젝트 파일, 자동 저장/복원, 테마.

**실서비스 검증(Chrome):** claude.ai는 이미지+텍스트 한 번에 성공, ChatGPT는 텍스트만 붙음 → 합성/연속 복사. 상세 `docs/VERIFICATION.md`.

**최근:** 대상 서비스별 복사 방식 자동 선택, "다시 복사" 표시, AgentDock 딥링크(`?target=`) — `docs/AGENTDOCK.md`.

**다음 작업:** Codex·기타 서비스 실검증 후 기본값 확정 → `BACKLOG.md` Phase 2 (다중 이미지, 스냅/정렬, 속성 정밀 편집, 비교).

**주의:** Fabric v7 기본 origin=center (shapes.ts에서 left/top으로 고정). StrictMode 사용 안 함(Fabric 이중 초기화).
