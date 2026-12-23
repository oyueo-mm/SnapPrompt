# NEXT_CHAT — 인수인계 (최신 상태만 유지)

**상태 (2026-12-15):** Phase 1 배포, Phase 2·3 일부. 배포: https://oyueo-mm.github.io/SnapPrompt/ · 요구사항 대비 `docs/REQUIREMENTS.md`

**최근 (12-15, PR #31):** 회전·선 두께 숫자 입력, 측정 CSS px 환산(`state.dpr`, prefs `dpr`), 지시문 머리말(`src/ui/HeaderDialog.tsx`, prefs `promptHeader`), 이미지 교체 메뉴, `npm run perf:large`, 데스크톱 단일 인스턴스. E2E 헬퍼는 `tests/e2e/helpers.ts`. 여러 개체 정렬·두 개체 간격(`src/core/align.ts`, `Editor.alignSelection`), OCR 엔진 오프라인 캐시(`public/sw.js` v2), 배지 드래그(`badgeOffset` 사용자 속성), 툴바 줄바꿈 시 화면 위치 보정(`Editor.resize` shiftY).

**UX 점검 (12-23):** 기준은 `docs/UX.md`. 드롭다운은 `src/ui/Menu.tsx`, 선택 속성·자르기 줄은 캔버스 위에 겹치는 `src/ui/PropsBar.tsx`(화면 맞춤은 위쪽 40px를 비움), 빈 지시 안내는 `blankMarks` + `App.copyAll`.

**첫 사용자 점검 (12-23):** 막힌 조작에 안내 알림, 지시 입력 중에도 이미지 붙여넣기, 연속 복사 진행 상태는 `actions.ts`의 `getSequence`(내용이 바뀌거나 대상·방식을 바꾸면 처음부터), 전체 보기 상태에서 캔버스 너비가 바뀌면 다시 맞춤(`Editor.resize`), Mac 키 이름 `src/core/keys.ts`, 휴대폰 첫 화면은 파일 고르기 우선. 시험 `tests/e2e/firstuse.spec.ts`. 원격 컨테이너에 Playwright용 브라우저 버전이 없으면 `executablePath: /opt/pw-browsers/chromium`인 임시 설정으로 실행.

**영어 화면 (12-23):** `src/core/lang.ts`의 `tr(ko, en)`. 언어는 페이지를 열 때 정함(`?lang=` → 저장한 선택 `sp.lang` → 브라우저 언어 목록에 한국어가 있으면 한국어, 없으면 영어). 메뉴에서 바꾸면 저장 후 새로 고침. 데스크톱은 편집기가 `set_language`로 트레이·오류 문구 언어를 알림(`lang.rs`). 단위·E2E 테스트는 ko-KR 고정, 영어는 `tests/e2e/language.spec.ts`·`lang.test.ts`.

**편의 기능 (12-23):** 최근 작업(메뉴 > 새 작업이 현재 작업을 보관, 메뉴/빈 화면 > 최근 작업에서 다시 열기; `src/storage/recent.ts`, IndexedDB `recent`·`recent.<id>`, 최대 12개, 예시 작업은 보관 안 함). 지시 완료 체크(`Instruction.done`, 번호·복사·내보내기에서 제외, 표시는 `visible:false`; 번호는 `pending()` 기준). 이미지 교체 + 완료 체크로 다음 라운드만 다시 보내는 흐름.

**복사 결과 개선 (12-23, 경쟁 서비스 조사 반영):** 지시마다 위치 %(`PageSnap.marks`, `livePage()`에서 sceneBounds로 계산, 예전 저장본의 비현재 페이지는 한 번 열어야 생김), 끝 안내 문장(표시는 덧붙인 것·가린 영역 수·표시 안 한 곳 유지; `guideLines`), 둘 다 메뉴 > 지시문 설정에서 끔(prefs `promptExtras`). 합성 이미지 글자 크기는 긴 변 기준(1568px로 줄여도 약 16px, `layout.ts`). 대상 Claude Code(연속 복사, 토스트에 Alt+V/Ctrl+V 안내, AgentDock으로는 'other'). 조사 문서: https://claude.ai/artifact/M82xVudiBBB2Zavyvkea2s

**민감 정보·지시 종류 (12-23):** 메뉴 > 민감 정보 찾아 가리기(`src/core/sensitive.ts` 규칙, `recognizeLines` 단어 좌표, 작은 이미지는 2배로 읽음, 확인 후 `Editor.addRedactions` 한 번에 실행 취소). 지시 종류 `Instruction.intent`(변경·버그·유지·질문 → 지시문 앞 [라벨]).

**파일로 복사 (12-23, Windows 앱):** 하단 파일 아이콘 → `copy_png_file`(원시 바이트, PNG 서명 확인) → `%TEMP%\SnapPrompt\snapprompt-<ms>.png`(하루 지난 것 삭제) → 클립보드에 파일+경로 텍스트(`desktop/src-tauri/src/filecopy.rs`). 실기기 붙여넣기 미검증.

**AI 읽기 시험 반영 (12-23, `/mnt/project-files/research/prompt-reading-test/`):** 번호 배지는 상자 모서리 바깥(`outsideCorner`, 자리 없으면 다른 모서리→안쪽), 반지름은 짧은 변도 반영. 합성 이미지 위치는 "위 스크린샷 기준" 안내, 여러 장이면 "이미지 N 위치". 3:1보다 긴 합성 복사는 연속 복사 권유 토스트.

**데스크톱 (12-22):** 창만 여는 전역 단축키 `open`(기본 Ctrl+Shift+1, `settings.rs` `keys()`), 트레이 메뉴 첫 줄. 로컬 `cargo test`는 apt로 GTK/WebKit/pipewire 개발 패키지 설치 후 가능.

**홍보 준비 (12-23):** 첫 화면 "예시로 해보기"(`src/ui/sample.ts`, 첫 실제 이미지가 예시를 대체), 공유 미리보기(`public/og.png`, `index.html` 메타), 메뉴 > 의견 보내기(`.github/ISSUE_TEMPLATE/feedback.yml`), 640px 이하 세로 배치.

**소개 자료 (12-23):** 아이콘은 `scripts/icons.mjs`, 스토어 스크린샷(ko·en)·README GIF(ko·en)·공유 미리보기 `og.png`는 `desktop/store/screenshots.mjs`로 다시 만든다(화면이 바뀌면 재실행, 한글 글꼴 필요). 영어 소개는 `README.en.md`. 스토어 문구 `desktop/store/listing.md`는 0.1.3부터.

**이전:** 데스크톱 영역 캡처 오버레이(`overlay.html`, `src/overlay/`), 단축키 변경·모니터 설정(`desktop/src-tauri/src/settings.rs`, `src/ui/CaptureMenu.tsx`), AgentDock ACK(0.8.0) 호환, OCR(`src/ocr/`, `src/ui/Ocr.tsx`, 데이터는 `scripts/copy-ocr.mjs`). 설치·서명(MSIX)은 별도 스레드 담당.

**저장 (12-23):** 자동 저장은 `src/storage/doc.ts`(`loadDoc`·`saveDoc`·`saveOnExit`, 창 사이 충돌은 최근 작업으로 이동), IndexedDB는 연결 하나를 유지(`idbRun`). 편집 내용이 바뀔 때만 저장. 관련 시험 `tests/e2e/safety.spec.ts`.

**접근성 (12-23):** 새 대화상자는 `Dialog`로 감싸고 처음 포커스는 `data-autofocus`(React `autoFocus`는 닫을 때 포커스 복귀를 깨뜨림). 흰 글자 바탕은 `--*-fill` 색 변수. 캔버스에 포커스하고 Enter로 표시 추가(`Editor.addAtCenter`).

**구조 메모:** `Editor`는 페이지 배열(`pages`, JSON 문자열 objects) + 현재 페이지만 Fabric 캔버스에 올림. 히스토리 스냅샷 = 전체 페이지. 비활성 페이지 렌더는 `renderPage(i)`(StaticCanvas).

**데스크톱:** `desktop/` (Tauri v2). Windows 배포 = Microsoft Store "SnapPrompt Studio"(`docs/WINDOWS-DISTRIBUTION.md`). v0.1.0 스토어 공개(2026-12-22, https://apps.microsoft.com/detail/9PNMVMKM6XL7). 업데이트 자동화 구축 완료(store-api.ps1·store-status.yml·승인 환경 store-production), 남은 것은 사용자 Entra 테넌트·앱 키·Secrets 입력(그 전 업데이트는 Partner Center 수동/브라우저 업로드).

**다음 작업:** 드래그 중 간격 균등 가이드, 정렬 비교 측정, Fabric 지연 로딩. Dependabot Actions 메이저 갱신 5건은 상위 릴리스 확인 후 처리(이 세션 GitHub 범위 밖이라 미확인). AgentDock 저장소의 하네스 자동 실행은 2026-12-22 사용자 승인으로 재개(그쪽 `docs/harness/operations.md`). SnapPrompt의 무클릭 전송 금지는 그대로이며 `compat:agentdock`·E2E 가짜 창으로 유지.

**주의:** Fabric v7 기본 origin=center (shapes.ts에서 left/top으로 고정). StrictMode 사용 안 함(Fabric 이중 초기화). 모자이크/흐림은 모듈 전역 소스 이미지 사용 → 오프스크린 렌더 시 교체.
