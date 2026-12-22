# LESSONS

- Fabric v7은 기본 `originX/Y = center`. 좌표 계산 전 확인할 것.
- Fabric 캔버스는 React StrictMode의 이중 effect와 충돌 → StrictMode 미사용.
- Headless Chrome(Linux)에서 이미지 클립보드 쓰기는 느리거나 지연됨 → 테스트 타임아웃을 넉넉히, UI는 즉시 "복사 중…" 표시.
- 이 컨테이너는 Playwright 브라우저 다운로드(CDN) 차단 → 로컬은 `PW_CHANNEL=chrome`, CI는 `npx playwright install`.
- Pages 활성화 API(`POST /repos/.../pages`)는 Claude 프록시에서 403 → Claude in Chrome으로 Settings > Pages > Source = GitHub Actions 설정 (2026-12-12 성공).
- `allPages()`는 호출마다 새 객체를 만든다 → `indexOf`로 위치를 찾지 말고 인덱스를 함께 들고 다닐 것 (연속 복사 '렌더링 실패' 버그, Chrome 실검증에서 발견)
- Fabric `after:render`은 위쪽(상호작용) 캔버스에도 발생하고 renderAll이 그 캔버스를 지우지 않는다 → 오버레이는 `ctx === canvas.getContext()`일 때만 그릴 것 (자르기 잔상, Chrome 실검증에서만 재현)
- E2E에서 두 번째 창이 첫 창의 자동 저장 복원에 기대면 CI에서 간헐 실패(60초 타임아웃) → 각 창은 자기 내용을 직접 만들 것
- **내보내기에서 번호 배지 누락 (2026-12-13 #23 ~ 2026-12-23):** 오버레이를 주 캔버스에만 그리도록 막으면서 내보내기용 별도 캔버스까지 막혔다. 기존 E2E는 도형 테두리(같은 빨강) 위 픽셀을 봐서 통과했다. 그려진 것을 확인할 때는 다른 요소가 같은 색을 내지 않는 좌표를, 실제 클립보드 이미지에서 본다.
- **CI에서 가끔 도형이 안 생김 (2026-12-23):** 그리는 도형 크기를 mouse:move에서만 정해서, 바쁜 페이지에서 이동 이벤트가 빠지면 0 크기로 버려졌다(지시도 안 생김). 놓는 지점(mouse:up)에서도 크기를 정하도록 고침. 증상이 "지시 0"이면 이것부터 의심.
