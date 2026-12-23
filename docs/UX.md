# UX 점검 기준

출처: [Laws of UX](https://lawsofux.com), [NN/g 복잡한 앱의 휴리스틱](https://www.nngroup.com/articles/usability-heuristics-complex-applications/), [WCAG 2.2 대상 크기](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html). 새 화면을 만들 때 아래 규칙으로 확인한다.

| 원칙 | SnapPrompt 규칙 |
|---|---|
| 야콥의 법칙 (익숙한 동작) | 메뉴는 Esc·바깥 클릭으로 닫히고 화살표 키로 움직인다. 새 메뉴는 `src/ui/Menu.tsx`를 쓴다 |
| 힉의 법칙 · 덩이짓기 | 메뉴·도움말은 하는 일끼리 묶어 구분선을 둔다. 하나만 고르는 설정(테마·언어)은 한 줄에 나란히 |
| 피츠의 법칙 · WCAG 2.5.8 | 누르는 영역은 24×24px 이상(보이는 크기는 더 작아도 됨). E2E `precision.spec.ts`가 검사 |
| 공간 일관성 | 선택했다고 툴바·캔버스·지시 목록이 움직이면 안 된다. 선택 속성은 캔버스 위에 겹치는 `PropsBar`에 넣는다 |
| 되돌리기 · 오류 예방 | 글이 든 항목을 지우면 "실행 취소"가 있는 알림을 띄운다. 막지 않아도 되는 실수(빈 지시 복사)는 막지 말고 알려 주고 그 자리로 보낸다 |
| 기억보다 재인 | 비어 있는 고르기 칸에는 점이 아니라 이름("종류")을 보인다 |
| 읽을 시간 | 알림은 글 길이에 맞춰 남고, 마우스를 올리면 사라지지 않는다 |
