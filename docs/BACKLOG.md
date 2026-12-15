# BACKLOG

우선순위 순. 완료 항목은 삭제하고 필요하면 DECISIONS/LESSONS에 남긴다.

## P0 (실사용 피드백 대기)
- [ ] 복사 방식을 대상(Claude/ChatGPT) 기준으로 고르는 UI 검토 — ChatGPT는 텍스트 동반 시 이미지 무시 (검증됨)

## Phase 2
- [ ] 정렬 가이드 확장: 드래그 중 간격 균등 가이드 표시 (선택 개체 정렬·간격 균등·크기 맞춤 명령은 구현)
- [ ] 측정 고도화: 정렬 비교(두 요소 가장자리 차이) (DPR 환산·W/H·두 개체 간격은 구현)
- [ ] 캔버스 위 번호 배지 드래그로 위치 옮기기 (클릭 → 개체 선택·지시 입력은 구현)
- [ ] Fabric 지연 로딩으로 초기 번들 축소
- [ ] main 브랜치 보호 규칙 (사용자 승인 필요)
- [ ] PR 프리뷰 배포 (Pages는 단일 사이트 → 별도 방식 검토)

## Phase 3
- [ ] 전후 비교: 지정 이미지 쌍 선택, 표시 포함/제외 전환
- [ ] AgentDock 연동 규격 (사용자 제어 전송)
- [ ] PWA 실설치 검증(Windows Chrome/Edge) 후 share_target 추가
- [ ] Windows 트레이 앱(Tauri v2) 단계:
  1. ~~스캐폴드·Windows 빌드·트레이·Ctrl+Shift+2 전체 모니터 캡처·직접 전달~~ (구현, 실기기 미검증)
  2. ~~영역 선택 오버레이, 단축키 변경, 다중 모니터 선택~~ (구현, 실기기 미검증)
  3. ~~단일 인스턴스~~ (구현, 실기기 미검증), 시작 시 자동 실행(선택 — MSIX StartupTask, 사용자 결정)
  4. ~~MSIX 패키징·CI 스모크~~ → Store 계정·앱 이름 예약(사용자) → Identity 변수 설정·제출 (`WINDOWS-DISTRIBUTION.md`)
- [x] OCR(Tesseract.js, 지연 로딩, 자체 호스팅 데이터) → 영역 텍스트 인식·지시로 추가. 남은 것: 글자 단위 선택 (오프라인 캐시는 구현)
- [ ] AgentDock postMessage 핸드오프 (`AGENTDOCK.md` 3단계)
- [ ] 흐름 연결: 캡처→편집→AI 전달→완료 확인(새 캡처를 다음 이미지로)→전후 비교
- [ ] 대용량: 실기기(저사양 PC·WebView2) 메모리 측정. 헤드리스 기준치는 `npm run perf:large` (VERIFICATION)
