# NEXT_CHAT — 인수인계 (최신 상태만 유지)

**상태 (2026-12-12):** Phase 1 배포, Phase 2·3 일부. 배포: https://oyueo-mm.github.io/SnapPrompt/ · 요구사항 대비 `docs/REQUIREMENTS.md`

**최근:** 자르기 도구(C), 지시 문구 템플릿, 데스크톱 캡처 후 자르기 자동 진입. 설치·서명(MSIX)은 별도 스레드 담당 — 패키징 파일은 건드리지 말 것.

**구조 메모:** `Editor`는 페이지 배열(`pages`, JSON 문자열 objects) + 현재 페이지만 Fabric 캔버스에 올림. 히스토리 스냅샷 = 전체 페이지. 비활성 페이지 렌더는 `renderPage(i)`(StaticCanvas).

**데스크톱:** `desktop/` (Tauri v2, 트레이+Ctrl+Shift+2 캡처). Windows 배포는 Store MSIX 경로(`docs/WINDOWS-DISTRIBUTION.md`, `desktop/msix/`): CI가 미서명 Store용 MSIX 생성+설치·단축키 스모크. 대기: 사용자 Store 계정·이름 예약 → `MSIX_*` 저장소 변수.

**다음 작업:** `docs/BACKLOG.md` — 스냅·정렬 가이드, 속성 정밀 편집, 템플릿→OCR, 트레이 앱(승인 필요), 실사용 미검증 항목 `docs/VERIFICATION.md`.

**주의:** Fabric v7 기본 origin=center (shapes.ts에서 left/top으로 고정). StrictMode 사용 안 함(Fabric 이중 초기화). 모자이크/흐림은 모듈 전역 소스 이미지 사용 → 오프스크린 렌더 시 교체.
