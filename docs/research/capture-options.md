# 전역 단축키 캡처 · 캡처 직후 실행 — 방식 비교

조사일 2026-12-12. 코드 변경 없음(조사 문서). 기존 웹앱 개발은 그대로 진행.

## 목표
단축키 한 번 → 화면 영역 캡처 → SnapPrompt 편집기에 바로 열림. 서버·계정 없음, 데이터 로컬 유지.

## 요약 비교

| | 웹앱(PWA) | 브라우저 확장(MV3) | Windows 앱(Tauri v2) |
|---|---|---|---|
| 전역 단축키 | 불가(웹 표준에 없음). OS 캡처(Win+Shift+S, PrtScn) 사용 | `commands` + `"global": true`. Chrome 실행 중일 때만, 제안 키는 Ctrl+Shift+0~9 | `global-shortcut` 플러그인. 앱 상주 시 항상 |
| 화면 캡처 범위 | `getDisplayMedia`: 매번 선택 창 필요 | `captureVisibleTab`: 현재 탭만. 전체 화면은 `desktopCapture` 선택 창 필요 | 모니터·창 직접 캡처(xcap), 선택 창 없음 |
| 캡처 → 편집 전달 | 클립보드 읽기(권한 1회) 또는 Ctrl+V | 확장 내부에서 편집 페이지로 직접 전달(클립보드 미사용) | 앱 내부 메모리로 직접 전달 |
| 기존 코드 재사용 | 100% | 편집기 페이지 그대로 + 확장 셸 | React 빌드를 WebView2에 그대로 탑재 |
| 추가 공수 | 작음 (수 일) | 중간 (1~2주) | 큼 (2~4주, 영역 선택 오버레이·트레이·업데이트) |
| 배포 | GitHub Pages 그대로, 설치 버튼 | 개발자 모드 로드(무료) / Chrome 웹 스토어(1회 등록비, 유료) / Edge 추가 기능 | GitHub Releases 설치 파일(미서명 시 SmartScreen 경고) / Microsoft Store(개인 개발자 등록 무료) |
| 개인정보 | 기존과 동일 | 탭 접근 권한 요청 → 권한 최소화 필요 | 화면 전체 접근. 상주 프로세스 설명 필요 |
| 유지보수 | 없음 | 스토어 심사·MV3 정책 대응 | Rust 툴체인, 서명, 자동 업데이트, Windows CI |

## 1. 웹앱(PWA)
- 웹은 OS 전역 단축키를 등록할 수 없고, 화면 캡처(`getDisplayMedia`)는 매번 공유 대상 선택이 필요해 "한 키 캡처"가 불가능.
- 현실적 흐름: **Win+Shift+S(또는 PrtScn) → SnapPrompt 창으로 전환 → 자동 붙여넣기.**
  - PWA로 설치하면 독립 창·작업표시줄 고정 → 전환이 빠름.
  - 창 포커스 시 `navigator.clipboard.read()`로 이미지 확인(최초 1회 권한). 옵션으로 켜고 끔.
  - **이전 클립보드 오인 방지:** 마지막으로 가져온 이미지 해시를 기억해 같은 이미지는 다시 가져오지 않음. 자동 가져오기 직후 실행 취소 가능 표시.
- 보조: `file_handlers`(PNG 연결, 탐색기에서 "SnapPrompt로 열기"), `share_target`(공유 메뉴). Snipping Tool 자동 저장 폴더를 디렉터리 권한으로 감시하는 방법도 있으나 폴링 필요·Chrome 전용이라 후순위.
- 장점: 비용·배포·유지 0, 지금 코드 그대로. 단점: 키 1회 + 창 전환 1회가 남음.

## 2. 브라우저 확장
- `chrome.commands`의 `"global": true`로 Chrome 밖에서도 단축키 동작(Chrome이 켜져 있어야 함, ChromeOS 미지원, 사용자가 `chrome://extensions/shortcuts`에서 변경).
- 캡처 한계: `captureVisibleTab`은 **현재 브라우저 탭만**. 다른 앱 화면은 `desktopCapture` 선택 창을 거쳐야 해 PWA 대비 이득이 작음.
- 강점: 웹페이지(ChatGPT·Claude·대상 웹앱) 캡처 후 편집기로 **클립보드 없이** 바로 전달 → 이전 클립보드 오전달 문제 원천 차단. 탭 URL을 메모로 첨부 가능.
- 웹 서비스 화면을 지시하는 용도가 많다면 가치 있음. 데스크톱 앱 화면 캡처 용도에는 부족.

## 3. Windows 데스크톱 앱
- **Tauri v2 권장(Electron 대비):** WebView2(Win11 기본 탑재) 사용으로 설치 파일 수 MB, 메모리 적음. Electron은 Chromium 동봉으로 100MB+이지만 JS만으로 구현 가능.
- 구성: 트레이 상주 + `global-shortcut` 플러그인 → 모니터 캡처(xcap 기반 `tauri-plugin-screenshots` 또는 직접 구현) → 전체 화면 오버레이에서 영역 선택 → 기존 React 편집기 창에 이미지 전달.
- 진짜 "한 키 → 편집기"가 되는 유일한 방식. 클립보드를 거치지 않아 오전달 없음. 원본 해상도·DPI 배율 정확히 처리 가능.
- 비용: 영역 선택 UI·다중 모니터·DPI 처리, Windows CI 빌드(tauri-action), 코드 서명(유료 인증서 or Microsoft Store), 자동 업데이트. 유료 서명은 사용자 승인 필요.

## 권장
1. **지금(웹앱 내, 저위험):** PWA 설치 지원 + "포커스 시 클립보드 이미지 가져오기"(옵트인, 해시로 중복 방지) + `file_handlers`. Win+Shift+S와 조합하면 단축키 캡처 흐름의 대부분을 비용 없이 확보.
2. **다음(사용 패턴 확인 후):** 창 전환조차 번거롭다면 **Tauri 트레이 앱**으로 같은 편집기를 감싸 진짜 전역 단축키 제공. 배포는 GitHub Releases(미서명)로 시작 → 필요 시 Microsoft Store.
3. **확장은 보류:** 웹페이지 캡처 전용 수요가 확인될 때만. 전체 화면 캡처 이점이 작고 스토어 등록비가 듦.

결정 필요(사용자): 2단계 데스크톱 앱 착수 여부, 서명·스토어 배포 여부.

## 출처
- Chrome commands(global): https://developer.chrome.com/docs/extensions/reference/api/commands
- Chrome 웹 스토어 등록(1회 등록비): https://developer.chrome.com/webstore/register
- Tauri global-shortcut: https://v2.tauri.app/plugin/global-shortcut/
- tauri-plugin-screenshots(xcap): https://lib.rs/crates/tauri-plugin-screenshots
- PWA file handling: https://developer.chrome.com/docs/capabilities/web-apis/file-handling · OS 통합: https://web.dev/learn/pwa/os-integration
- Microsoft Store 개인 개발자 무료 등록(2025-09): https://blogs.windows.com/windowsdeveloper/2025/09/10/free-developer-registration-for-individual-developers-on-microsoft-store/
