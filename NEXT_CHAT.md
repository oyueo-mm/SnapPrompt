# NEXT_CHAT — 인수인계 (최신 상태만 유지)

**상태 (2026-12-12):** Phase 1 배포, Phase 2·3 일부. 배포: https://oyueo-mm.github.io/SnapPrompt/ · 요구사항 대비 `docs/REQUIREMENTS.md`

**최근:** 데스크톱 영역 캡처 오버레이(`overlay.html`, `src/overlay/`), 단축키 변경·모니터 설정(`desktop/src-tauri/src/settings.rs`, `src/ui/CaptureMenu.tsx`), AgentDock ACK(0.8.0) 호환, OCR(`src/ocr/`, `src/ui/Ocr.tsx`, 데이터는 `scripts/copy-ocr.mjs`). 설치·서명(MSIX)은 별도 스레드 담당.

**구조 메모:** `Editor`는 페이지 배열(`pages`, JSON 문자열 objects) + 현재 페이지만 Fabric 캔버스에 올림. 히스토리 스냅샷 = 전체 페이지. 비활성 페이지 렌더는 `renderPage(i)`(StaticCanvas).

**데스크톱:** `desktop/` (Tauri v2). Windows 배포 = Microsoft Store "SnapPrompt Studio"(`docs/WINDOWS-DISTRIBUTION.md`). 제출 1 초안 입력 완료(패키지·목록·옵션). 남은 것: 사용자 IARC 동의·인증 제출·지금 게시 → 이후 자동화 구축 완료(store-api.ps1·store-status.yml·승인 환경 store-production), 남은 것은 사용자 Entra 테넌트·앱 키·Secrets 입력.

**다음 작업:** OCR 후속(PWA 오프라인 캐시, 실제 UI 캡처 정확도), 실사용 미검증 항목 `docs/VERIFICATION.md`.

**주의:** Fabric v7 기본 origin=center (shapes.ts에서 left/top으로 고정). StrictMode 사용 안 함(Fabric 이중 초기화). 모자이크/흐림은 모듈 전역 소스 이미지 사용 → 오프스크린 렌더 시 교체.
