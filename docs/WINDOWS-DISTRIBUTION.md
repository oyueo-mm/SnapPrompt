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
3. Partner Center API 비밀값(`PARTNER_CENTER_TENANT_ID/SELLER_ID/CLIENT_ID/CLIENT_SECRET`)이 있으면 `msstore publish --noCommit`로 Store 제출 **초안**까지 업로드. 최종 "제출"은 사람이 Partner Center에서 누름
   - 비밀값 준비: Partner Center에 Entra ID 앱 연결(무료, 권한 추가) → 사용자 승인 필요. 없으면 이 단계는 건너뜀
   - 첫 제출은 수동(API는 기존 앱의 새 제출만 지원)
- 설치된 앱의 업데이트는 Store가 자동 처리

제출 자료: `desktop/store/` — `listing.md`(ko/en 설명·기능·검색어·runFullTrust 사유·인증 참고), `screenshots/`(1920×1080), `store-logo-300.png`. 개인정보처리방침: `public/privacy.html` → https://oyueo-mm.github.io/SnapPrompt/privacy.html

## 진행 상태 (2026-12-13)
1. ~~계정·이름 예약~~ (SnapPrompt 선점 → SnapPrompt Studio)
2. ~~제출 1 초안~~: 가격 무료·속성·패키지(Validated)·목록 ko/en(설명·기능·키워드·스크린샷·300 로고)·인증 참고·runFullTrust 사유·게시 보류(지금 게시 수동) — Claude가 Chrome으로 입력
3. 사용자: 연령 등급 IARC 약관 동의 체크·저장 → "인증을 위해 제출" → 인증 통과 후 "지금 게시"

### 브라우저 업로드 방법 (첫 제출·API 불가 시)
Chrome 자동화는 로컬 파일을 직접 고를 수 없다. 대신 `desktop.yml`을 `store_upload=true`로 workflow_dispatch → 고아 브랜치 `store-upload`에 MSIX·SHA256 → Partner Center 탭에서 JS로 `raw.githubusercontent.com` 파일을 받아 SHA256 확인 후 `input[type=file]`에 DataTransfer로 넣음(Partner Center CSP가 허용). 스크린샷·로고도 같은 방식(main의 `desktop/store/`). 끝나면 브랜치 삭제(프록시가 막아 GitHub 웹에서 삭제).

## 출시 후 자동 제출 (Store 제출 API)
- 조건: 첫 제출(연령 등급 포함)을 Partner Center에서 마친 뒤에만 API 사용 가능
- 인증: Partner Center 계정에 Entra ID 테넌트 연결(무료, 전역 관리자) → Entra 앱 추가·Manager 역할 → Tenant ID·Client ID·키
- GitHub Secrets: `PARTNER_CENTER_TENANT_ID`, `PARTNER_CENTER_SELLER_ID`, `PARTNER_CENTER_CLIENT_ID`, `PARTNER_CENTER_CLIENT_SECRET` — 비밀값 입력은 사용자가 직접(Claude는 키를 입력하지 않음)
- 이후: 버전 올림 → 태그 `desktop-vX.Y.Z` → 빌드·스모크·MSIX → `msstore publish --noCommit`(제출 초안) → 사용자가 Partner Center에서 제출
