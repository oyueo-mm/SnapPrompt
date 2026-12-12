# SnapPrompt 기술 리서치 노트 (2026-12-12)

범위: 기존 도구 UX, 클립보드 API, 캔버스 엔진 비교. 웹에서 검증한 항목과 기억 기반(미검증) 항목을 구분해 표기했다.

## 1. 기존 도구 요약

**ShareX**
- 채택: 캡처 직후 곧바로 편집기로 진입하고 "클립보드 복사"를 1클릭으로 제공하는 흐름. 도형마다 번호 스텝(Step) 도구가 있다.
- 배제: 캡처 후 워크플로(업로드, 파이프라인)와 방대한 설정. 우리 목적에는 과하다.

**Snagit**
- 채택: 번호 스텝 스탬프, 화살표/콜아웃 프리셋, 흐림·픽셀화 도구.
- 배제: 템플릿, 영상, 라이브러리 관리. 도구 모음이 무겁다.

**Greenshot**
- 채택: 단순한 도구 세트(사각형/화살표/텍스트/하이라이트/난독화)와 단축키, 선택 후 속성 변경.
- 배제: 파일/프린터 내보내기 중심의 "목적지" 개념. 편집기 UI가 낡았다.

**Flameshot**
- 채택: 캡처 위에서 바로 그리는 인라인 툴바, 단축키 중심 조작, 번호 카운터 도구.
- 배제: 캡처 화면과 편집이 한 몸이라 객체 재선택/수정이 약하다. 우리는 붙여넣은 뒤 반복 수정이 필요하다.

**Figma 객체 편집 UX**
- 채택: 클릭 선택, Shift 다중 선택, 핸들 리사이즈/회전, 방향키 이동, Delete, Ctrl+D 복제, Ctrl+Z/Y, 스페이스 팬, Ctrl+휠 줌, 더블클릭으로 텍스트 편집.
- 배제: 레이어 패널, 프레임, 오토레이아웃 등 디자인 툴 기능 전반.

**Marker.io / BugHerd**
- 채택: 주석 번호와 텍스트 코멘트를 1:1로 묶는 모델. 번호 핀을 누르면 해당 코멘트로 이동하는 연결 UX.
- 배제: 계정, 서버 저장, 티켓 연동. SnapPrompt는 브라우저 전용이라 서버 의존이 없어야 한다.

**CleanShot X**
- 채택: 주석 도구 완성도(번호, 모자이크/블러, 하이라이터, 정렬 스냅)와 마지막에 쓴 스타일을 기억하는 동작.
- 배제: 스크롤 캡처, 녹화, 클라우드. macOS 전용이라 참고용으로만 쓴다.

### 채택할 기능
- 번호 마커와 지시문 목록의 양방향 연결(마커 클릭은 지시문 포커스, 지시문 클릭은 마커 선택).
- 선택/이동/리사이즈/회전, 다중 선택, 복제, undo/redo, 줌/팬.
- 사각형, 타원, 화살표, 펜, 텍스트, 형광펜, 가림(redact), 모자이크.
- 스타일 기억(색, 굵기), 단축키, 원클릭 복사.
- 가림/모자이크는 export 시 픽셀을 실제로 파괴한다(오버레이로 남기지 않는다).

### 배제할 기능
- 계정, 서버 업로드, 공유 링크, 협업.
- 레이어 패널, 필터/효과, 스크롤 캡처, 녹화.
- 자동 OCR/AI 분석(1차 범위 밖).

## 2. Clipboard API

### 브라우저 지원 (2026-12 기준)
- `navigator.clipboard.write()`는 Baseline 2024로 분류된다. 2024년 6월부터 최신 Chrome/Edge/Firefox/Safari에서 쓸 수 있다. HTTPS(보안 컨텍스트)가 필수다. 출처: [MDN Clipboard.write](https://developer.mozilla.org/docs/Web/API/Clipboard/write), [web.dev async-clipboard](https://web.dev/articles/async-clipboard)
- 이미지는 `image/png`만 모든 브라우저에서 안전하다. 브라우저가 공통으로 지원하는 형식은 `text/plain`, `text/html`, `image/png`다. 출처: MDN
- `ClipboardItem.supports(type)`도 Baseline Newly available이다. 기능 탐지에 쓴다. 출처: [web.dev](https://web.dev/blog/baseline-clipboard-item-supports)
- 확인 불가: 브라우저별 세부 버전 매트릭스는 MDN 호환성 표를 추출하지 못했다. 실기기에서 확인해야 한다.

### 사용자 활성화와 포커스
- 활성 탭의 페이지는 `clipboard-write` 권한 프롬프트 없이 쓸 수 있다. 읽기는 `clipboard-read`가 필요하다. 출처: web.dev
- 클릭/키 입력 같은 사용자 제스처 안에서 호출해야 하고 문서에 포커스가 있어야 한다. 실패 시 `NotAllowedError`가 발생한다. Safari는 제스처 처리가 Chromium과 다르다(WebKit bug 222262).
- 버튼 핸들러에서 `await`로 블롭을 만든 뒤 `write`를 호출하면 Safari에서 제스처가 소실될 수 있다.

### Promise 값 ClipboardItem (Safari 필수)
- 권장 패턴: `new ClipboardItem({'image/png': canvasBlobPromise, 'text/plain': textPromise, 'text/html': htmlPromise})`을 클릭 핸들러에서 동기적으로 만들고 `write`를 즉시 호출한다. Promise 값은 Safari에서 필수고 Chromium/Firefox도 지원한다. 출처: web.dev
- Promise 값은 MDN 페이지에 명시되어 있지 않다. web.dev 기준이다.
- Promise 해소 후 반환된 Blob의 type이 키와 일치해야 한다.
- 한 `ClipboardItem`에 여러 MIME 타입을 넣으면 한 항목의 여러 표현이 된다. 여러 `ClipboardItem`을 배열로 넣는 방식은 OS가 지원하지 않으면 첫 항목만 쓴다(MDN). 따라서 **하나의 ClipboardItem 안에 세 타입을 넣는다.**
- 한 번에 이미지 하나만 가능하다(web.dev).

### Web custom formats
- Chrome 104 이상에서 `"web text/x-..."` 접두사 형식을 쓸 수 있다. 다른 브라우저는 미지원이거나 불확실하다. 형식이 유효한 MIME 구조가 아니면 `NotAllowedError`가 난다(MDN).
- ChatGPT/Claude는 이 형식을 읽지 않으므로 SnapPrompt 용도로는 효용이 없다. 쓰지 않는 것을 권장한다.

### ChatGPT web / claude.ai의 혼합 붙여넣기 동작
- 확인 불가: 이미지 파일과 text/plain이 함께 있을 때 두 사이트가 이미지와 텍스트를 모두 처리하는지에 대한 공식 문서나 신뢰할 만한 이슈를 찾지 못했다. **사용자가 직접 수동 검증해야 한다.**
- 간접 정황 (모두 데스크톱 앱/사무 앱 관련이고, 직접 근거는 아니다):
  - Word/Outlook/OneNote에서 복사한 텍스트를 붙이면 텍스트와 이미지가 동시에 첨부된다는 보고가 있다. 이는 이미지와 텍스트가 함께 있을 때 이미지 첨부가 이루어진다는 정황이다. [OpenAI 포럼](https://community.openai.com/t/how-to-prevent-chatgpt-from-pasting-images-every-time-i-paste-text/995476), [Word 건](https://community.openai.com/t/pasting-from-clipboard-after-using-microsoft-word-adds-an-image/1001649)
  - 반대로 macOS 앱에서는 텍스트 대신 이미지로 붙는 보고가 있다. [포럼 스레드](https://community.openai.com/t/copy-and-paste-issue-in-chatgpt-desktop-app-on-macos/761078)
  - 웹 버전에서도 둘 다 처리되는지는 이 정황으로 확정할 수 없다.
- 검증 절차 (사용자 수동):
  1. 테스트 페이지에서 `image/png + text/plain` 조합, `image/png + text/plain + text/html` 조합, `text/html`만 있는 경우를 각각 복사한다.
  2. ChatGPT 입력창과 claude.ai 입력창에 Ctrl+V 해서 (a) 이미지만, (b) 텍스트만, (c) 둘 다 중 무엇이 되는지 기록한다.
  3. Chrome/Edge/Firefox/Safari, Windows/macOS에서 반복한다.
- `text/html`에 `<img src="data:...">`를 넣는 경우: 사이트별 동작은 확인 불가. 리치 에디터는 HTML 붙여넣기를 정리(sanitize)하므로 data URI 이미지가 제거되거나 텍스트만 남을 가능성이 있다(추정). 용량이 큰 data URI는 부하와 지연을 일으킨다. 이미지는 HTML이 아니라 `image/png`로 전달하는 것이 안전하다.
- 폴백 설계: 붙여넣기가 둘 중 하나만 처리되면 "이미지 복사"와 "지시문 텍스트 복사" 버튼을 따로 제공한다. 이 폴백은 필수로 두어야 한다.

## 3. 엔진 비교

번들 크기는 대략치이며 기억 기반이다. 실제 수치는 빌드로 측정해야 한다.

| 항목 | Canvas 2D 직접구현 | SVG (직접/라이브러리) | Fabric.js v6 | Konva |
|---|---|---|---|---|
| 번들(대략) | 0 + 자체 코드 | 작음 | 큼 (min 약 300KB, gzip 약 90-100KB, 미검증) | 중간 (min 약 150KB, gzip 약 45KB, 미검증; react-konva 별도) |
| 선택/리사이즈/회전 | 직접 구현 (많은 작업) | 직접 구현 | 내장, 다중 선택 및 그룹 포함 | 내장 `Transformer` |
| 텍스트 편집 | 직접 구현(매우 어려움) | `foreignObject`나 오버레이 | `IText` 인라인 편집 내장 | 내장 없음, textarea 오버레이 필요 |
| 자유 그리기 | 직접 | 직접 | `PencilBrush` 내장 | 직접 (line 포인트 수집) |
| 직렬화 | 직접 | DOM 자체 | JSON 내장 | JSON 내장 |
| TS 지원 | 해당 없음 | 해당 없음 | v6부터 TS 네이티브 | 타입 포함 |
| 원본 해상도 export | 쉬움 (오프스크린 캔버스) | rasterize 필요 | `toDataURL({multiplier})`로 가능 | `toCanvas({pixelRatio})`로 가능 |
| undo/redo | 직접 | 직접 | 내장 없음, JSON 스냅샷으로 구현 | 내장 없음 |
| 주요 리스크 | 개발 비용과 버그 | 모자이크/가림 픽셀 처리가 어려움 | 번들 크기, 객체 수 증가 시 성능, 메이저 버전 변화 | 텍스트 편집 부재, SVG export 부재 |

참고: [pkgpulse 비교(2026)](https://www.pkgpulse.com/guides/fabricjs-vs-konva-vs-pixijs-canvas-2d-graphics-2026)(Fabric은 undo 부재, Konva는 인라인 텍스트 편집과 SVG export 부재라고 서술), [npm-compare](https://npm-compare.com/fabric,konva).

### Fabric.js 주의점
- 현재 최신 메이저가 v7 계열이다(jsdelivr에서 `fabric@7.3.1` 확인). v6 고정의 이유와 v7로의 이행 비용을 선택 전에 확인해야 한다. 이 노트에서는 v7 변경 내역을 확인하지 못했다.
- 모자이크/가림은 내장 필터(Pixelate)를 쓸 수 있으나, 이미지의 해당 영역에만 적용하는 방식은 직접 구현해야 한다(예: 영역을 오프스크린에서 픽셀화하고 클립 이미지로 올린다).
- 고해상도 이미지에서는 `multiplier`로 export할 때 메모리와 캔버스 크기 한도(브라우저별 약 16k px 또는 면적 한도)를 점검해야 한다.
- 텍스트 편집 중 키 이벤트가 앱 단축키와 충돌한다. React 상태와의 동기화는 별도 설계가 필요하다.

## 4. 결론 및 권장사항

- 엔진: Fabric.js는 선택/회전/IText/펜/직렬화가 모두 내장되어 있어 목표 기능에 가장 적합하다. 번들이 크므로 동적 import로 지연 로딩하고 빌드 크기를 실측한다. v6과 v7 중 어느 쪽을 쓸지 먼저 확정한다.
- 클립보드: 클릭 핸들러에서 Promise 값 `ClipboardItem` 하나에 `image/png`, `text/plain`을 넣고, `text/html`은 선택으로 한다. `data:` URI HTML에는 의존하지 않는다. 사이트의 혼합 붙여넣기 동작은 문서화되어 있지 않다. 개발 초기에 위 수동 검증을 먼저 수행하고, 결과에 따라 "한 번에 Ctrl+V" 전략을 유지할지 분리 복사 폴백을 기본으로 둘지 결정한다.
- 우선순위: 1) 클립보드 검증용 최소 페이지 작성, 2) Fabric 번들 크기 실측, 3) 번호 마커와 지시문 연결 모델 설계.

## 5. 실측 및 결정 (2026-12-12, 구현 후)
- Fabric.js **v7.4.0** 채택 (v7 기본 origin이 center로 바뀜 → `FabricObject.ownDefaults.originX/Y='left'/'top'`으로 고정).
- 빌드 실측: 앱 전체 JS 553KB, gzip 173KB (React 19 + Fabric 7 포함).
- Headless Chrome(Linux)에서 `image/png` 포함 `clipboard.write`는 수 초 걸리거나 지연될 수 있음 → UI에 "복사 중…" 즉시 표시, E2E 대기시간 확대.
- ChatGPT/claude.ai 실제 붙여넣기 결과는 여전히 **미검증** (사용자 환경 필요). 검증 체크리스트: `docs/VERIFICATION.md`.
