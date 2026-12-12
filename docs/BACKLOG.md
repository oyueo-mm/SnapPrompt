# BACKLOG

우선순위 순. 완료 항목은 삭제하고 필요하면 DECISIONS/LESSONS에 남긴다.

## P0 (실사용 피드백 대기)
- [ ] 복사 방식을 대상(Claude/ChatGPT) 기준으로 고르는 UI 검토 — ChatGPT는 텍스트 동반 시 이미지 무시 (검증됨)

## Phase 2
- [ ] 정렬 가이드 확장: 간격 균등 표시, 크기 맞춤
- [ ] 회전 각도·선 굵기 숫자 입력
- [ ] 측정 고도화: 요소 너비·높이, 간격, 정렬 비교, DPR 입력해 CSS px 환산
- [ ] 캔버스 위 번호 배지 클릭/드래그
- [ ] 지시 텍스트 프롬프트 머리말 사용자 설정
- [ ] 이미지 교체(주석 유지) 명시적 동작
- [ ] Fabric 지연 로딩으로 초기 번들 축소
- [ ] main 브랜치 보호 규칙 (사용자 승인 필요)
- [ ] PR 프리뷰 배포 (Pages는 단일 사이트 → 별도 방식 검토)

## Phase 3
- [ ] 전후 비교: 지정 이미지 쌍 선택, 표시 포함/제외 전환
- [ ] AgentDock 연동 규격 (사용자 제어 전송)
- [ ] PWA 실설치 검증(Windows Chrome/Edge) 후 share_target 추가
- [ ] Windows 트레이 앱(Tauri v2) 단계:
  1. `desktop/` 스캐폴드 + GitHub Actions Windows 빌드(미서명 설치 파일, 무료) — 편집기는 배포 사이트 그대로 탑재
  2. 트레이 상주 + 전역 단축키(기본 Ctrl+Shift+2, 변경 가능) → 모니터 캡처 → 영역 선택 오버레이
  3. 캡처를 클립보드 없이 편집기에 직접 전달(새 이미지로 추가)
  4. 자동 업데이트·코드 서명(유료 인증서 또는 Microsoft Store) — 사용자 승인 필요
- [ ] 피드백 템플릿(자주 쓰는 지시 문구) → OCR(Tesseract.js fast, 지연 로딩) 스파이크 → 이미지 내 텍스트 선택 (`research/ocr-templates.md`)
- [ ] AgentDock postMessage 핸드오프 (`AGENTDOCK.md` 3단계)
- [ ] 흐름 연결: 캡처→편집→AI 전달→완료 확인(새 캡처를 다음 이미지로)→전후 비교
- [ ] 대용량(8K+) 이미지 메모리·성능 측정
