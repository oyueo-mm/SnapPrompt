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
| 트레이 상주 | 유지(예상) | `Shell_NotifyIcon`, full-trust 제약 없음. 실기기 미검증 |
| 화면 캡처(xcap) | 유지(예상) | GDI/DXGI 캡처, full-trust 제약 없음. 실기기 미검증 |
| 편집기 데이터(IndexedDB) | 유지 | AppData 쓰기는 패키지 전용 위치로 리디렉션. **앱 제거 시 함께 삭제** |
| WebView2 | Windows 11 기본 포함 | 구형 Windows 10에서 런타임 없으면 실행 불가 → Store 설명에 명시 |
| 시작 시 자동 실행(향후) | 레지스트리 Run 대신 `StartupTask` 확장 필요 | 구현 시 매니페스트 수정 |

## 자동화 (`.github/workflows/desktop.yml`, `desktop/msix/`)
1. 웹 빌드 → Tauri 빌드(NSIS 유지)
2. `pack.ps1`: exe + 아이콘 + 매니페스트 → `makeappx pack /h SHA256` → **미서명 Store 업로드용 MSIX** + `.sha256`
3. `smoke.ps1`: 같은 MSIX를 일회용 인증서로 서명해 **CI 러너에서만** 설치 → 패키지 경로에서 실행 유지·단축키 점유 확인 → 제거
4. 아티팩트 `SnapPrompt-msix-store-unsigned` (14일)

Store 정체성(Identity)은 저장소 변수로 주입: `MSIX_IDENTITY_NAME`, `MSIX_PUBLISHER`(CN=…), `MSIX_PUBLISHER_DISPLAY_NAME` — Partner Center "제품 ID" 화면 값. 없으면 개발용 기본값.

## 사용자 할 일 (계정·심사, 비용 없음)
1. [storedeveloper.microsoft.com](https://storedeveloper.microsoft.com)에서 개인 계정 생성(무료, 신분증+셀카 인증)
2. 앱 이름 예약(이름이 선점됐으면 대안 이름)
3. Identity 3개 값을 Claude에 전달 → 저장소 변수 설정·재빌드는 Claude가 진행
4. 첫 제출: MSIX 업로드, `runFullTrust` 사용 사유 기입(트레이·전역 단축키·화면 캡처), 개인정보 처리방침 URL(데이터 로컬 전용 문서), 연령 등급 설문 → 심사(보통 수일)

이후 업로드 자동화는 Partner Center API 자격 증명(Entra 앱)이 필요 → 별도 승인 후.
