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
- **여러 개를 함께 선택한 채 저장하면 위치가 틀어짐 (~2026-12-23):** Fabric은 다중 선택 중 개체 좌표를 선택 묶음 기준으로 바꿔 둔다. `o.toObject()`를 그대로 저장하면 실행 취소·이미지 전환·새로고침 때 표시가 옮겨진다 → 저장은 항상 `toSceneObject`로.
- IndexedDB는 커밋 중 공간 부족이면 `error` 없이 `abort`만 발생한다 → `onabort`를 처리하지 않으면 저장 실패가 조용히 묻힌다. 페이지가 닫히는 순간에는 읽고 쓰는 트랜잭션이 끝나지 못한다 → 읽기 없는 put 하나 + `commit()`(`saveOnExit`).
- 한 트랜잭션에서 같은 키를 읽고-고치기를 두 번 하면 두 번째가 옛 값을 읽는다(콜백 순서) → 한 번에 모아서 고칠 것(`updateRecent`).
- Fabric은 개체마다 별도 캔버스에 먼저 그려 둔다(`objectCaching`). 단순 도형에는 오히려 5배 느리고 큰 도형은 내보내기에서 흐려질 수 있어 Rect·Ellipse·Path는 끔(`shapes.ts`). 새 도형을 추가하면 개체 150개로 `renderAll` 시간을 재 볼 것.
- **열자마자 붙여넣은 이미지가 사라짐, CI 간헐 실패 (~2026-12-23):** 자동 저장본을 읽는 중에 이미지를 넣으면 복원이 덮어쓰고, 저장본이 없어도 뒤늦은 `fit()`이 화면을 옮겨 E2E의 좌표가 어긋났다. 이미지 추가는 복원이 끝난 뒤에 한다(`App.tsx` `restored`).
