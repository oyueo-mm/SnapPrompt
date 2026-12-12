# OCR · 이미지 내 텍스트 선택 · 피드백 템플릿 실현성 검토

작성일: 2026-12-12 · 상태: 조사 메모(구현 전) · 미검증 항목은 명시

## 0. 요약
- OCR(Tesseract.js)은 브라우저 내 실행이 가능하고 한국어+영어 데이터가 작다(fast 1.7 MB). 다만 1920x1080 UI 캡처에 대한 속도·정확도는 직접 측정하지 않았다(미검증).
- Chrome `TextDetector`는 표준이 아니고 가용성이 불확실하다. 기능 탐지 후 폴백으로만 쓴다.
- 템플릿은 기술 위험이 없고 가장 먼저 할 수 있다.

## 1. OCR (Tesseract.js)

### 1-1. 근거 수치
| 항목 | 값 | 출처 |
|---|---|---|
| npm `tesseract.js` 6.0.0 unpacked 크기 | 30.6 MB (전체 파일 합계, 16개 파일) | [npm: tesseract.js-core](https://npmjs.com/package/tesseract.js-core) |
| wasm 코어 단독 크기 | 미검증 (페이지에 표시되지 않음) | — |
| 한국어 traineddata `tessdata_fast` | 1.7 MB (해시가 Ubuntu 패키지와 일치) | [wikidocs 실측 글](https://wikidocs.net/441117) |
| 한국어 traineddata `tessdata_best` | 12.5 MB | 같은 출처 |
| 영어 traineddata | 미검증 (fast 기준 수 MB대로 추정, 확인 안 됨) | — |
| 속도 (kor+eng, PSM 6, 4코어 CPU) | fast 2.18 s / best 3.92 s (문서 이미지 기준) | 같은 출처 |
| 정확도 (CER, 140장 한국어 세트, kor+eng, PSM 4) | fast 0.209 / best 0.211 (전체 평균) | 같은 출처 |

출처: [wikidocs 실측 글 (Tesseract 5.3.4/5.5.0 비교)](https://wikidocs.net/441117), [tesseract.js 6.0.1 README](https://unpkg.com/tesseract.js@6.0.1/README.md), [npm tesseract.js-core](https://npmjs.com/package/tesseract.js-core)

### 1-2. 정확도 해석 (SnapPrompt 관점)
- 위 벤치마크는 문서·명함·표 등 **문서형 이미지** 대상이다. UI 캡처(버튼, 메뉴, 작은 라벨)는 별도 측정이 필요하다(미검증).
- 언어 선택: `kor`와 `kor+eng`는 항목별로 엇갈린다. 한국어 문서(0.011 vs 0.026), 작은 글씨(0.064 vs 0.230), 명함(0.281 vs 0.064)에서 우열이 바뀐다. 혼합 기술 문서에서는 `kor+eng`가 낫다(0.094 vs 0.217). 전체 140장 평균은 거의 같다(0.349 vs 0.350). UI 문자열은 한·영 혼합이므로 **`kor+eng` 권장**하되, 작은 한글 라벨은 실측으로 확인(미검증).
- PSM(페이지 분할 모드)에 따라 오차가 크게 달라진다(표 이미지 PSM 6은 0.834, PSM 4는 0.101). 고정값 하나를 쓰지 말고 PSM 4 기본 + 실패 시 재시도로 검토.
- 모델 variant: 속도 차이가 1.8배인 데 비해 정확도 차이는 작다. **fast 기본**이 합리적.

### 1-3. 번들·성능 비용
- 기본 로드 경로: 문서상 언어는 `createWorker('eng')`처럼 이름으로 지정하고, traineddata 경로는 로컬 설치 문서를 따른다(미검증: 기본 CDN 로드 여부). 완전 로컬을 원하면 traineddata와 wasm을 `public/`에 번들하고 경로를 지정해야 한다.
- 첫 실행 시 모델 다운로드가 발생하므로 캐시(Service Worker 또는 Cache Storage) 전략이 필요하다.
- 워커는 1개 재사용이 권장(문서). 이미지 1장당 수 초 단위이므로 UI는 진행 표시가 필요하다.
- 제품 제약: 의존성 추가 시 `docs/DECISIONS.md`에 근거 한 줄, 라이선스(Tesseract.js: Apache-2.0, 미확인) 확인 필요.

### 1-4. Chrome `TextDetector` (Shape Detection API)
- 상태: W3C Community Group 초안(2026-11-21 날짜)이며 **표준 트랙이 아니다**. 브라우저 제공은 선택 사항으로 명시됨. 출처: [WICG Accelerated Text Detection 초안](https://wicg.github.io/shape-detection-api/text)
- API: `detect(image)`가 `boundingBox`, `rawValue`(ISO-8859-1 범위), `cornerPoints`를 반환. **한글 인식은 보장되지 않는다**(rawValue 문자 집합이 Latin-1로 제한). 출처: 같은 초안.
- 가용성: Chrome 공식 문서(2019년 기준 페이지)는 "플래그 뒤에 있음(`#enable-experimental-web-platform-features`)"이라고 쓴다. 출처: [Chrome shape detection](https://developer.chrome.com/docs/capabilities/shape-detection). 현재 데스크톱 Chrome 기본 활성 여부는 **미검증**. 릴리스 노트에서 확인되지 않음.
- 결론: 사용 가능 여부는 `'TextDetector' in window` 탐지로 확인하고, 없으면 Tesseract.js로 폴백. **단독 사용 금지**(한글 누락).

### 1-5. 기타 브라우저 OCR
- PaddleOCR 한국어 모델 `korean_PP-OCRv5_mobile_rec`: Apache-2.0, 한국어 데이터셋 정확도 88.0%(모델 카드 자체 보고). ONNX 변환 및 브라우저 실행 근거는 카드에 없음. 출처: [Hugging Face 모델 카드](https://huggingface.co/PaddlePaddle/korean_PP-OCRv5_mobile_rec)
- ONNX 웹 래퍼(예: `ppu-paddle-ocr`, `ffocr` npm 패키지)가 존재함을 검색으로 확인했으나, 크기·속도·한국어 지원은 **미검증**. 출처: [ppu-paddle-ocr README](https://cdn.jsdelivr.net/npm/ppu-paddle-ocr@5.1.1/README.md)
- 판단: 정확도 이점이 확인되기 전까지 Tesseract.js를 기준선으로 두고, PaddleOCR-ONNX는 "정확도 부족 시 대안"으로만 백로그에 둔다.

### 1-6. 개인정보
- Tesseract.js와 ONNX 모두 브라우저 안에서 실행되므로 캡처 이미지는 외부로 나가지 않는다. 단, 모델 파일을 CDN에서 받는 경우 **모델 요청만** 외부로 나가므로 번들 방식을 택하는 편이 문구("데이터는 로컬에만")와 일치한다.

| 항목 | 평가 |
|---|---|
| 실현 가능성 | **중** (라이브러리는 성숙, 한글 UI 정확도와 속도 미검증) |
| 실용성 | **중상** (정확한 UI 문자열 인용에 직접 기여) |
| 비용 | 모델 약 1.7 MB(한국어 fast) + 영어 + wasm/JS(코어 크기 미검증). 실행 수 초 |
| 권장 우선순위 | **2순위** (템플릿 다음). 먼저 실측 스파이크 |
| 구현 스케치 | (1) 오프라인 워커로 `kor+eng`, PSM 4, fast 모델을 번들 로드 → (2) 편집 캔버스 원본 해상도 이미지를 워커에 전달, 단어별 bbox와 텍스트 반환 → (3) 결과는 IndexedDB에 캐시, "인용" 버튼으로 지시문에 삽입 |

### 1-7. 실측 필요 항목 (미검증)
- 1920x1080 UI 캡처에서 실제 처리 시간(데스크톱 Chrome, 노트북 기준).
- 한글 UI 라벨(9~12px)의 CER, 혼합 문자열 정확도.
- wasm 코어 크기, 기본 모델 로드 경로.

## 2. 이미지 내 텍스트 선택 (단어 클릭 → 복사·삽입)

- 의존성: 1번의 단어 단위 bbox. bbox가 없으면 기능 자체가 성립하지 않는다.
- UX 메모:
  - 기본은 숨김. 도구 모드 "텍스트 선택"을 켰을 때만 단어 박스를 표시(상시 안내문 금지 원칙 준수).
  - 클릭은 단어 1개, 드래그는 여러 단어 선택. 선택 결과는 `instructions`의 현재 항목에 따옴표로 삽입.
  - 인식 결과가 틀릴 수 있으므로 텍스트를 편집 가능하게 두고, 원본 bbox 색으로 신뢰도가 낮은 단어를 구분(신뢰도 값은 워커 결과에 포함됨, 미검증).
  - 줌에 따라 박스 좌표를 `Editor` 좌표계로 변환해야 한다. 화면 줌과 무관하게 내보내기는 원본 해상도(`renderFull`) 기준을 유지.
- 기술 위험: 중. 좌표 변환과 한글 공백 분절이 주된 위험(미검증).

| 항목 | 평가 |
|---|---|
| 실현 가능성 | **중** (OCR 결과에 의존) |
| 실용성 | **중** (UI 문자열을 정확히 인용하고 싶을 때 유용, 빈도는 높지 않음) |
| 비용 | OCR 비용에 더해 UI 렌더링만 추가. 번들 증가 미미 |
| 권장 우선순위 | **3순위** (OCR 실측 후 판단) |
| 구현 스케치 | OCR 결과 단어 배열을 `{text, bbox, conf}`로 정규화 → 편집 레이어 위 투명 히트 박스로 렌더 → 클릭 시 `instructions` 현재 항목에 삽입 |

## 3. 반복 피드백 템플릿

- 예: "간격 조정", "색상 변경", "정렬", "반응형". 지시문 입력창에서 버튼이나 `/` 검색으로 삽입한다.
- 저장: `localStorage`(키 하나에 JSON 배열). 용량은 수 KB이므로 문제 없음. 사용자 정의 템플릿도 같은 저장소.
- 기술 위험: 없음. 개인정보 없음(사용자가 직접 입력한 짧은 문구).
- 주의: 템플릿 텍스트가 지시 번호를 저장하지 않는다는 규칙(`instructions` 배열 순서 파생)을 깨지 않도록, 삽입만 하고 번호 데이터를 템플릿에 넣지 않는다.
- 구현 스케치: `src/core/templates.ts`에 순수 함수(기본 목록, 병합, 검증) → `src/ui`에 드롭다운 → 선택 시 현재 지시문 커서 위치에 삽입. 단위 테스트(Vitest) 대상.

| 항목 | 평가 |
|---|---|
| 실현 가능성 | **상** |
| 실용성 | **상** (반복 작업 시간 절감, 즉시 효과) |
| 비용 | 거의 없음 (수 KB) |
| 권장 우선순위 | **1순위** |

## 4. 권장 백로그 순서
1. **반복 피드백 템플릿** (실현 상, 비용 최소, 즉시 가치). 기본 목록 + 사용자 추가/삭제, `localStorage`.
2. **OCR 실측 스파이크** (Tesseract.js `kor+eng`, fast 모델, 1920x1080 UI 샘플). 결과가 기준치(예: UI 라벨 CER 목표치)를 넘으면 구현. 측정 결과를 `docs/VERIFICATION.md`에 기록.
3. **OCR 기반 텍스트 선택** (2번 결과가 충족될 때만).
4. **PaddleOCR-ONNX 대안 검토**: Tesseract 정확도가 부족한 경우에만. 크기·속도 실측이 선행되어야 함.
5. `TextDetector`는 기능 탐지 폴백 후보로만 기록(단독 사용 금지).

## 5. 미검증 목록
- Chrome 데스크톱에서 `TextDetector` 기본 활성 여부 (미검증)
- Tesseract.js wasm 코어 단독 크기, 영어 traineddata 크기 (미검증)
- 1920x1080 UI 캡처의 OCR 처리 시간과 한글 UI 정확도 (미검증, 문서형 벤치마크만 확인)
- PaddleOCR-ONNX 웹 실행의 크기·속도·한국어 정확도 (미검증)
- 기본 traineddata 로드가 CDN인지 번들인지 (미검증)
