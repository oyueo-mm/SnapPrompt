# Windows 배포 — Smart App Control 대응 (2026-12-12 조사)

**문제:** 미서명 NSIS 설치 파일은 Smart App Control(SAC)이 실행 자체를 차단. SAC는 클라우드 평판 또는 **유효한 서명**이 있어야 허용([FAQ](https://support.microsoft.com/windows/smart-app-control-faq-285ea03d-fa88-4d56-882e-6698afdb7003)). 보안 기능 해제·우회는 하지 않는다.

## 경로 비교
| 경로 | 비용 | 조건 | 판단 |
|---|---|---|---|
| **Microsoft Store + MSIX** | 무료 | 개인 개발자 계정(무료, 정부 신분증+셀카 인증, [가입 안내](https://learn.microsoft.com/windows/apps/publish/partner-center/opening-a-developer-account)). Store가 MSIX를 Microsoft 인증서로 서명 | **채택(권장)**. 자동 업데이트도 Store가 처리 |
| Azure Artifact Signing(구 Trusted Signing) | 월 과금(Basic) | 개인은 **미국·캐나다 거주자만** 공개 신뢰 인증서 가능([quickstart](https://learn.microsoft.com/azure/artifact-signing/quickstart)). 한국은 조직만 | 개인 계정으로 불가 |
| SignPath Foundation(OSS 무료) | 무료 | OSI 라이선스 필수, 평판 심사([조건](https://signpath.org/terms)) | 현재 라이선스 없음 → 사용자 결정 필요 |
| 상용 OV/EV 인증서 | 연 수십만 원 이상 | 신원 확인 | 유료 → 사용자 승인 필요 |
| 자가 서명 인증서 배포 | 무료 | 사용자가 신뢰 저장소에 인증서 설치 | 보안 우회에 해당 → 사용 안 함 |

Tauri 공식 Store 안내는 EXE/MSI 링크 방식인데, 이 방식은 **설치 파일을 직접 서명**해야 해 무료가 아니다([Tauri](https://v2.tauri.app/distribute/microsoft-store/)). 그래서 Tauri exe를 MSIX로 직접 감싸 Store가 서명하게 한다([winapp CLI Tauri 가이드](https://learn.microsoft.com/windows/apps/dev-tools/winapp-cli/guides/tauri)와 같은 구조, 도구는 SDK 내장 MakeAppx 사용 → 추가 의존성 없음).

## MSIX 호환성 (full-trust 데스크톱 앱, `runFullTrust`)
| 기능 | MSIX에서 | 근거 |
|---|---|---|
| 전역 단축키 Ctrl+Shift+2 | 유지 | Win32 `RegisterHotKey` 그대로. **CI 스모크 테스트에서 설치된 패키지가 단축키를 점유하는지 확인** |
| 트레이 상주 | 유지 | CI: UI Automation으로 트레이 아이콘(툴팁 "Ctrl+Shift+2") 확인 |
| 화면 캡처(xcap) | 유지 | CI: 단축키 → 편집기에 캡처 이미지 표시(화면 캡처로 확인) |
| 클립보드 복사 | 유지 | CI: Ctrl+Enter 후 클립보드에 이미지 확인 |
| 편집기 데이터(IndexedDB) | 유지 | AppData 쓰기는 패키지 전용 위치로 리디렉션. **앱 제거 시 함께 삭제** |
| WebView2 | Windows 11 기본 포함 | 구형 Windows 10에서 런타임 없으면 실행 불가 → Store 설명에 명시 |
| 시작 시 자동 실행(향후) | 레지스트리 Run 대신 `StartupTask` 확장 필요 | 구현 시 매니페스트 수정 |

## 자동화 (`.github/workflows/desktop.yml`, `desktop/msix/`)
1. 웹 빌드 → Tauri 빌드(NSIS 유지)
2. `pack.ps1`: exe + 아이콘 + 매니페스트 → `makeappx pack /h SHA256` → **미서명 Store 업로드용 MSIX** + `.sha256`
3. `smoke.ps1`: 같은 MSIX를 일회용 인증서로 서명해 **CI 러너에서만** 설치 → 패키지 경로에서 실행 유지·단축키 점유 확인 → 제거
4. 아티팩트 `SnapPrompt-msix-store-unsigned` (14일)

Store 정체성은 `desktop/msix/store.json`(공개 값): **SnapPrompt Studio**, `oyueo.mm.SnapPromptStudio`, `CN=145F6423-…`, Store ID `9PNMVMKM6XL7`. 저장소 이름·웹 주소는 SnapPrompt 유지.
CI 추가 검사: Windows App Certification Kit(WACK) **전체 PASS**(선택 항목 'Blocked executables'만 경고: Rust/Tauri 바이너리의 CreateProcess·cmd 문자열 참조, 앱은 실제로 실행하지 않음), 단축키→캡처→Enter→Ctrl+Enter 복사 후 클립보드 확인, UI Automation으로 트레이 아이콘 확인, 단계별 화면 캡처(`msix-ci-evidence` 아티팩트).

## 업데이트·배포 자동화 (`.github/workflows/desktop-release.yml`)
1. `desktop/src-tauri/tauri.conf.json`의 `version` 올림(Store는 버전이 증가해야 함, 4번째 자리는 항상 0)
2. 태그 `desktop-vX.Y.Z` 푸시 → 빌드·MSIX·스모크 → GitHub **초안** 릴리스(MSIX·NSIS·SHA256)
3. Store 단계(Secrets 있을 때만, 아래 "출시 후 자동 제출"): 초안 제출 → `store-production` 승인 → 인증 제출 → 인증 통과 시 자동 게시
   - 첫 제출은 Partner Center에서(API는 기존 앱의 새 제출만 지원)
- 설치된 앱의 업데이트는 Store가 자동 처리

제출 자료: `desktop/store/` — `listing.md`(ko/en 설명·기능·검색어·runFullTrust 사유·인증 참고), `screenshots/`(1920×1080), `store-logo-300.png`. 개인정보처리방침: `public/privacy.html` → https://oyueo-mm.github.io/SnapPrompt/privacy.html

## 진행 상태 (2026-12-22)
1. ~~계정·이름 예약~~ (SnapPrompt 선점 → SnapPrompt Studio)
2. ~~제출 1 초안~~: 가격 무료·속성·패키지(Validated)·목록 ko/en(설명·기능·키워드·스크린샷·300 로고)·인증 참고·runFullTrust 사유·게시 보류(지금 게시 수동) — Claude가 Chrome으로 입력
3. ~~인증~~: 사용자 IARC 동의 → Claude가 인증 제출(12-13, 사용자 승인) → 통과(12-15)
4. ~~공개~~: 사용자 승인 후 Claude가 "지금 게시"(12-22) → 스토어 페이지 공개 확인(KR). 스토어 설치 실사용 검증은 미검증

### 브라우저 업로드 방법 (첫 제출·API 불가 시)
Chrome 자동화는 로컬 파일을 직접 고를 수 없다. 대신 `desktop.yml`을 `store_upload=true`로 workflow_dispatch → 고아 브랜치 `store-upload`에 MSIX·SHA256 → Partner Center 탭에서 JS로 `raw.githubusercontent.com` 파일을 받아 SHA256 확인 후 `input[type=file]`에 DataTransfer로 넣음(Partner Center CSP가 허용). 스크린샷·로고도 같은 방식(main의 `desktop/store/`). 끝나면 브랜치 삭제(프록시가 막아 GitHub 웹에서 삭제).

## 출시 후 자동 제출 (공식 Store 제출 API, `desktop/store/store-api.ps1`)
REST `manage.devcenter.microsoft.com` 직접 호출(msstore CLI는 초안 처리 동작이 문서화되지 않아 사용 안 함). 모두 무료.

| 단계 | 어디서 | 사람 |
|---|---|---|
| 빌드·MSIX·스모크·WACK | `desktop.yml`(PR·main), `desktop-release.yml`(태그) | - |
| 패키지·등록 정보 → 제출 초안 | `desktop-release.yml` store-draft (`-Action draft`) | - |
| 인증 제출 | store-commit, 환경 `store-production` 필수 검토자(oyueo-mm) | **승인 1클릭**(최종 공개 승인) |
| 게시 | 초안의 게시 모드를 Immediate로 → 인증 통과 시 자동 공개 | - |
| 심사 상태·실패 원인·게시 확인 | `store-status.yml` 3시간마다 + 릴리스 후 | - |
| 오류 알림 | `store-alert` 라벨 이슈 1개(실패 사유·인증 보고서 링크), 게시·카탈로그 반영 확인 시 자동 종료 | - |

- 등록 정보 변경: `desktop/store/listing-updates.json`(있을 때만) `{"ko-kr": {"description": "...", "features": [...], "keywords": [...], "shortDescription": "..."}}` 형식, 적은 항목만 덮어씀. 출시 노트: `desktop/store/release-notes.txt`
- 심사 실패 시: 이슈의 오류·보고서를 보고 수정 → 버전 올려 새 태그(초안이 남아 있으면 그대로 재사용)
- 안전장치: 승인 환경에 필수 검토자가 없으면 커밋 거부, 초안 패키지 버전이 태그와 다르면 커밋 거부, 진행 중 제출이 있으면 새 초안 거부(첫 제출이 심사·게시 대기 중일 때도 거부되는 것이 정상), Store 단계는 `desktop-v*` 태그에서만 실행, `store-production` 배포는 `desktop-v*` 태그만 허용
- 남은 위험(수용): Secrets는 저장소 수준이라 쓰기 권한자가 워크플로를 고치면 게이트를 우회할 수 있음. 현재 쓰기 권한자는 소유자 1명. 협업자를 추가하면 Secrets를 환경 비밀로 옮길 것
- 독립 검토(2026-12-13, 별도 에이전트): 엔드포인트·토큰·패키지 필드·업로드 방식 문서와 일치. 지적된 알림 중복, 태그 외 실행, releaseNotes 속성 누락, 로캘 키 대소문자, 토큰 재시도 수정
- 미검증: 자격 증명이 없어 API 호출 자체는 아직 실행 못 함. CI는 스크립트 구문과 공개 카탈로그 확인 로직만 검사

### 일회성 설정 (사용자)
1. Partner Center → 계정 설정 → 테넌트 관리 → "Microsoft Entra ID 만들기"(무료, 회사/학교 계정 생성: 이메일·비밀번호·본인 확인은 사용자) 또는 기존 테넌트 연결
2. 사용자 관리 → Microsoft Entra 애플리케이션 추가 → 역할 **Manager** → 새 키(클라이언트 비밀, 최대 24개월. 만료 전 store-alert로 오류 알림)
3. GitHub → Settings → Secrets → Actions: `PARTNER_CENTER_TENANT_ID`, `PARTNER_CENTER_CLIENT_ID`, `PARTNER_CENTER_CLIENT_SECRET` (`PARTNER_CENTER_SELLER_ID`는 선택). 비밀값은 사용자가 직접 입력
- `store-production` 환경(필수 검토자 oyueo-mm)은 2026-12-13 Claude가 GitHub 웹에서 생성함
