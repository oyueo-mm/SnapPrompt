# SnapPrompt 데스크톱 (Windows, Tauri v2) — 1단계

트레이에 상주하며 **Ctrl+Shift+2** → 마우스가 있는 모니터 전체를 캡처 → 편집기에 새 이미지로 추가하고 바로 자르기 모드(드래그 → Enter, Esc면 전체 사용). 클립보드를 거치지 않는다. 편집기는 웹 빌드(`../dist`)를 그대로 탑재하며 네트워크 전송 없음.

- 창 닫기(X) = 트레이로 숨김. 종료는 트레이 메뉴 "종료".
- 단축키를 다른 앱이 쓰고 있으면 트레이 메뉴 "화면 캡처"로 대신 사용.
- 설치 파일: GitHub Actions `Desktop (Windows)` 실행의 아티팩트 `SnapPrompt-windows-unsigned` (미서명 → SmartScreen 경고에서 "추가 정보 → 실행").

## 빌드
```
npm run build                       # 웹 편집기 → dist/
cd desktop && npx @tauri-apps/cli@2.13.0 build
```
Linux에서 `cargo check`는 webkit2gtk 등 개발 패키지가 필요하다.

## 다음 단계
영역 선택 오버레이, 단축키 변경, 다중 모니터 선택, 자동 업데이트, 코드 서명(유료 — 사용자 승인 필요).
