# SnapPrompt 데스크톱 (Windows, Tauri v2) — 1단계

트레이에 상주한다. **Ctrl+Shift+2 영역 캡처**: 마우스가 있는 모니터 화면을 멈춘 채 덮고 드래그로 영역 선택(Enter 화면 전체, Esc·우클릭 취소) → 편집기에 새 이미지로 추가. **Ctrl+Shift+3 전체 화면 캡처**: 마우스가 있는 모니터 또는 모든 모니터(설정)를 한 이미지로 → 바로 자르기 모드. 단축키·모니터는 편집기 툴바의 캡처 메뉴 > 캡처 설정에서 바꾸며 `%APPDATA%` 아래 앱 설정 폴더의 `settings.json`에 저장된다. 클립보드를 거치지 않는다. 편집기는 웹 빌드(`../dist`)를 그대로 탑재하며 네트워크 전송 없음.

- 창 닫기(X) = 트레이로 숨김. 종료는 트레이 메뉴 "종료".
- 단축키를 다른 앱이 쓰고 있으면 설정 저장 시 이유를 표시하고 이전 단축키를 유지한다. 트레이 메뉴로도 캡처할 수 있다.
- 설치 파일: GitHub Actions `Desktop (Windows)` 아티팩트. `SnapPrompt-windows-unsigned`(NSIS, 미서명 → Smart App Control 켜진 PC에서는 차단), `SnapPrompt-msix-store-unsigned`(Microsoft Store 제출용, Store가 서명). 배포 경로 `docs/WINDOWS-DISTRIBUTION.md`.

## 빌드
```
npm run build                       # 웹 편집기 → dist/
cd desktop && npx @tauri-apps/cli@2.13.0 build
```
Linux에서 `cargo check`는 webkit2gtk 등 개발 패키지가 필요하다.

## 다음 단계
자동 업데이트(Store가 담당), 영역 캡처의 여러 모니터 걸침 선택.
