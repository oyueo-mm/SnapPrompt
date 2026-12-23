<p align="center"><img src="public/icons/icon-192.png" width="88" alt=""></p>
<h1 align="center">SnapPrompt</h1>
<p align="center">스크린샷에 고칠 곳을 표시하고, 번호별 지시문과 함께 한 번에 복사해 AI에 붙여넣는 편집기</p>
<p align="center">
  <a href="https://oyueo-mm.github.io/SnapPrompt/"><b>웹에서 바로 쓰기</b></a>
  &nbsp;·&nbsp;
  <a href="https://apps.microsoft.com/detail/9PNMVMKM6XL7"><b>Windows 앱 받기 (Microsoft Store)</b></a>
</p>

![스크린샷에 두 곳을 표시하고 지시를 적은 뒤, 전체 복사를 눌러 AI 대화창에 붙여넣는 과정](docs/images/demo.gif)

"오른쪽 위 버튼 말고 그 아래 것"처럼 위치를 말로 설명하는 대신, 화면에 번호를 달고 번호마다 할 일을 적습니다. AI는 번호가 찍힌 이미지와 아래 같은 지시문을 함께 받습니다.

```text
첨부한 스크린샷에 번호로 표시한 부분을 아래 지시대로 수정해 주세요.

1. 버튼이 너무 작습니다. 높이 48px로 키워 주세요
2. 상태 글자가 흐려서 안 보입니다. 더 진하게 해 주세요
```

**English:** Mark up a screenshot, write a note for each number, and paste both into an AI chat in one go. Free, no account, everything stays on your device. [Open the web app in English](https://oyueo-mm.github.io/SnapPrompt/?lang=en)

무료이고 회원가입이 없습니다. 이미지와 작업 내용은 서버로 보내지 않고 내 기기에만 저장합니다.

## 사용법

1. `Ctrl+V`로 스크린샷을 붙여넣습니다. 끌어다 놓거나 파일을 열어도 됩니다.
2. 영역(`R`), 원(`O`), 화살표(`A`), 펜(`P`)으로 고칠 곳을 표시하고, 오른쪽에 생긴 번호 칸에 지시를 적습니다.
3. `Ctrl+Enter`로 전체 복사한 뒤 AI 대화창에 `Ctrl+V` 합니다.

아래쪽에서 붙여넣을 서비스를 고르면 그에 맞는 방식으로 복사합니다. Claude에는 이미지와 텍스트를 함께, ChatGPT에는 지시문까지 넣은 이미지 한 장을 복사합니다. 전체 단축키는 편집기에서 `?`를 누르면 나옵니다.

## 기능

- **표시:** 영역, 원, 화살표, 직선, 펜, 텍스트, 형광펜. 번호는 순서를 바꾸거나 지워도 자동으로 다시 매겨집니다.
- **가리기:** `X`로 덮은 부분은 복사한 이미지에서 픽셀째 지워집니다. 모자이크와 흐림은 원본을 추정할 수 있으니 민감한 정보에는 가리기를 쓰세요.
- **측정:** 간격과 크기를 px로 재고, 그 값을 지시로 넣습니다. 색상 추출과 정렬 맞춤도 있습니다.
- **여러 장과 전후 비교:** 여러 스크린샷에 번호를 이어서 달고, 수정 전후를 겹쳐 봅니다.
- **글자 인식:** 이미지 속 한국어와 영어를 기기 안에서 읽습니다.
- **한국어와 영어 화면:** 브라우저 언어에 맞춰 나오고 메뉴에서 바꿀 수 있습니다. 복사되는 지시문도 같은 언어로 나갑니다.
- **원본 해상도:** 화면을 확대하거나 줄여도 이미지는 원래 크기로 복사됩니다.

![수정 전후를 슬라이더로 비교하는 화면](desktop/store/screenshots/4-compare.png)

## Windows 앱

트레이에 상주하면서 단축키로 화면을 바로 캡처합니다. 편집 기능은 웹과 같습니다.

| 단축키 | 동작 |
|---|---|
| `Ctrl+Shift+1` | SnapPrompt 창 열기 (0.1.1부터) |
| `Ctrl+Shift+2` | 영역을 골라 캡처 |
| `Ctrl+Shift+3` | 전체 화면 캡처 |

단축키는 캡처 메뉴의 캡처 설정에서 바꿀 수 있습니다. Windows 10 1809 이상(x64)에서 동작하며, 스토어 이름은 **SnapPrompt Studio**입니다.

## 의견 보내기

불편한 점이나 필요한 기능은 [이슈](https://github.com/oyueo-mm/SnapPrompt/issues/new/choose)로 남겨 주세요. 개인정보 처리는 [개인정보처리방침](https://oyueo-mm.github.io/SnapPrompt/privacy.html)에 있습니다.

## 개발

React, TypeScript, Fabric.js로 만들었고 Windows 앱은 Tauri를 씁니다. Node.js 22가 필요합니다.

```bash
npm ci
npm run dev       # 개발 서버
npm run check     # 타입·린트·단위 테스트·빌드
npm run e2e       # Playwright (빌드 후)
```

구조와 작업 규칙은 [CLAUDE.md](CLAUDE.md), 현재 상태는 [NEXT_CHAT.md](NEXT_CHAT.md), 결정과 검증 기록은 [docs](docs), Windows 앱은 [desktop](desktop/README.md)에 있습니다.

## In English

SnapPrompt turns a screenshot into instructions an AI can follow: mark what to change, write a note for each number, and copy the image and the notes together. It is free, needs no account, and keeps everything on your device. Use it [in the browser](https://oyueo-mm.github.io/SnapPrompt/) or as a [Windows app](https://apps.microsoft.com/detail/9PNMVMKM6XL7). The interface is currently in Korean.
