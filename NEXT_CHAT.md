# NEXT_CHAT — 인수인계 (최신 상태만 유지)

**상태 (2026-12-12):** Phase 1 배포, Phase 2·3 일부. 배포: https://oyueo-mm.github.io/SnapPrompt/ · 요구사항 대비 `docs/REQUIREMENTS.md`

**최근:** 다중 스크린샷(왼쪽 목록, 번호 연속, Alt+←/→, 이미지별 원본 해상도, 복사 시 세로 결합), 자동 저장 v2(여러 이미지), 전후 비교(`src/ui/Compare.tsx`, `src/core/diff.ts`), PWA(`public/`, `src/pwa/`), `?project=` 프로젝트별 복사 설정.

**구조 메모:** `Editor`는 페이지 배열(`pages`, JSON 문자열 objects) + 현재 페이지만 Fabric 캔버스에 올림. 히스토리 스냅샷 = 전체 페이지. 비활성 페이지 렌더는 `renderPage(i)`(StaticCanvas).

**다음 작업:** `docs/BACKLOG.md` — 스냅·정렬 가이드, 속성 정밀 편집, 템플릿→OCR, 트레이 앱(승인 필요), 실사용 미검증 항목 `docs/VERIFICATION.md`.

**주의:** Fabric v7 기본 origin=center (shapes.ts에서 left/top으로 고정). StrictMode 사용 안 함(Fabric 이중 초기화). 모자이크/흐림은 모듈 전역 소스 이미지 사용 → 오프스크린 렌더 시 교체.
