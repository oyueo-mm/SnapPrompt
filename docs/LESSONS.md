# LESSONS

- Fabric v7은 기본 `originX/Y = center`. 좌표 계산 전 확인할 것.
- Fabric 캔버스는 React StrictMode의 이중 effect와 충돌 → StrictMode 미사용.
- Headless Chrome(Linux)에서 이미지 클립보드 쓰기는 느리거나 지연됨 → 테스트 타임아웃을 넉넉히, UI는 즉시 "복사 중…" 표시.
- 이 컨테이너는 Playwright 브라우저 다운로드(CDN) 차단 → 로컬은 `PW_CHANNEL=chrome`, CI는 `npx playwright install`.
- Pages 활성화 API(`POST /repos/.../pages`)는 Claude 프록시에서 403 → Claude in Chrome으로 Settings > Pages > Source = GitHub Actions 설정 (2026-12-12 성공).
