# NEXT_CHAT — 인수인계 (최신 상태만 유지)

**상태 (2026-12-12):** Phase 0 완료, Phase 1 첫 버전 구현. 배포: https://oyueo-mm.github.io/SnapPrompt/

**동작함 (자동 검증):** 붙여넣기/드롭/열기, 영역·원·화살표·직선·펜·텍스트·형광펜·가리기·모자이크·흐림·측정·스포이트, 선택·이동·크기·회전·복제·삭제·그룹·레이어, 번호 지시 연결/재정렬, Undo/Redo, 전체 복사 5방식, PNG·합성 PNG, 프로젝트 파일, 자동 저장/복원, 테마.

**미검증 (사용자 필요):** ChatGPT/claude.ai 실제 붙여넣기 결과 → `docs/VERIFICATION.md` 체크리스트.

**다음 작업:** 사용자 붙여넣기 결과에 따라 기본 복사 방식 확정 → `BACKLOG.md` Phase 2 (다중 이미지, 스냅/정렬, 속성 정밀 편집, 비교).

**주의:** Fabric v7 기본 origin=center (shapes.ts에서 left/top으로 고정). StrictMode 사용 안 함(Fabric 이중 초기화).
