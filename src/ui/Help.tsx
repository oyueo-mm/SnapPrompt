const ROWS: [string, string][] = [
  ['Ctrl+V / 드래그', '이미지 붙여넣기 · 열기'],
  ['V R O A L P T', '선택 · 영역 · 원 · 화살표 · 직선 · 펜 · 텍스트'],
  ['H X M B', '형광펜 · 가리기 · 모자이크 · 흐림'],
  ['D I', '측정 · 색상 추출'],
  ['N', '번호 지시 켜기/끄기 (선택 개체 또는 새 도형)'],
  ['번호 배지 클릭 · 드래그', '그 표시 선택 + 지시 입력 · 배지 위치 옮기기'],
  ['Ctrl+Enter', '전체 복사'],
  ['Ctrl+Z / Ctrl+Shift+Z', '실행 취소 / 다시 실행'],
  ['Ctrl+D · Delete', '복제 · 삭제'],
  ['Ctrl+G / Ctrl+Shift+G', '그룹 / 그룹 해제'],
  ['[ ] (Shift)', '레이어 뒤로/앞으로 (맨 끝)'],
  ['방향키 (Shift)', '1px (10px) 이동'],
  ['Shift+드래그', '정사각형·정원 / 45° 단위 선'],
  ['Space+드래그 · 휠', '화면 이동'],
  ['Ctrl+휠 · + -', '확대/축소'],
  ['Shift+1 · Shift+0', '화면 맞춤 · 100%'],
  ['Alt+↑/↓ (지시 입력 중)', '지시 순서 변경'],
  ['Alt+←/→', '이전/다음 이미지'],
  ['Alt+드래그', '정렬 가이드 없이 이동'],
  ['C → 드래그 → Enter', '이미지 자르기 (표시는 위치 유지)'],
  ['C → 드래그 → 텍스트 인식', '영역 글자 인식 (기기 안에서, 가린 부분 제외)'],
  ['Ctrl+V · 드롭 (작업 중)', '이미지 추가 (번호 이어짐)'],
  ['\\', '지시사항 패널 접기/펼치기'],
];

export function Help({ onClose }: { onClose: () => void }) {
  return (
    <div className="help" role="dialog" aria-label="단축키" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()}>
        <table>
          <tbody>
            {ROWS.map(([k, v]) => (
              <tr key={k}>
                <td>
                  <kbd>{k}</kbd>
                </td>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">
          가리기(X)는 내보낼 때 해당 영역 픽셀을 불투명하게 덮어씁니다. 모자이크·흐림은 원본 추정이 가능할 수 있어 민감정보에는 가리기를 쓰세요.
          측정값은 이미지 픽셀 기준이며 CSS 픽셀과 다를 수 있습니다(예: 배율 200% 화면 → 2배). 모든 데이터는 이 브라우저에만 저장됩니다.
        </p>
      </div>
    </div>
  );
}
