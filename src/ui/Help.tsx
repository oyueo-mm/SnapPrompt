import { tr } from '../core/lang';
import { keys } from '../core/keys';
import { Dialog } from './Dialog';

const GROUPS: { name: string; rows: [string, string][] }[] = [
  {
    name: tr('넣기 · 복사', 'Add · copy'),
    rows: [
      [tr('Ctrl+V / 드래그', 'Ctrl+V / drag'), tr('이미지 붙여넣기 · 열기', 'Paste or open an image')],
      [tr('Ctrl+V · 드롭 (작업 중)', 'Ctrl+V · drop (while working)'), tr('이미지 추가 (번호 이어짐)', 'Add an image (numbers continue)')],
      [tr('Alt+←/→ (Shift)', 'Alt+←/→ (Shift)'), tr('이전/다음 이미지 (순서 변경)', 'Previous/next image (reorder)')],
      ['Ctrl+Enter', tr('전체 복사', 'Copy all')],
    ],
  },
  {
    name: tr('도구', 'Tools'),
    rows: [
      ['V R O A L P T', tr('선택 · 영역 · 원 · 화살표 · 직선 · 펜 · 텍스트', 'Select · box · circle · arrow · line · pen · text')],
      ['H X M B', tr('형광펜 · 가리기 · 모자이크 · 흐림', 'Highlighter · redact · mosaic · blur')],
      ['D I', tr('측정 · 색상 추출', 'Measure · color picker')],
      ['N', tr('번호 지시 켜기/끄기 (선택 개체 또는 새 도형)', 'Numbered instruction on/off (selection or new shapes)')],
      [tr('C → 드래그 → Enter', 'C → drag → Enter'), tr('이미지 자르기 (표시는 위치 유지)', 'Crop the image (marks stay in place)')],
      [tr('C → 드래그 → 텍스트 인식', 'C → drag → Recognize text'), tr('영역 글자 인식 (기기 안에서, 가린 부분 제외)', 'Read the text in an area (on this device, without redacted parts)')],
    ],
  },
  {
    name: tr('표시 편집', 'Edit marks'),
    rows: [
      [tr('캔버스에서 Enter', 'Enter on the canvas'), tr('고른 도구로 가운데에 추가 · 선택 도구면 다음 표시', 'Add with the current tool at the center · with Select, next mark')],
      [tr('번호 배지 클릭 · 드래그', 'Number badge: click · drag'), tr('그 표시 선택 + 지시 입력 · 배지 위치 옮기기', 'Select its mark and type the instruction · move the badge')],
      ['Ctrl+Z / Ctrl+Shift+Z', tr('실행 취소 / 다시 실행', 'Undo / redo')],
      ['Ctrl+D · Delete', tr('복제 · 삭제', 'Duplicate · delete')],
      ['Ctrl+G / Ctrl+Shift+G', tr('그룹 / 그룹 해제', 'Group / ungroup')],
      ['[ ] (Shift)', tr('레이어 뒤로/앞으로 (맨 끝)', 'Layer backward/forward (all the way)')],
      [tr('방향키 (Shift)', 'Arrow keys (Shift)'), tr('1px (10px) 이동', 'Move 1px (10px)')],
      [tr('Shift+드래그', 'Shift+drag'), tr('정사각형·정원 / 45° 단위 선', 'Square or circle / lines in 45° steps')],
      [tr('Alt+드래그', 'Alt+drag'), tr('정렬 가이드 없이 이동', 'Move without alignment guides')],
    ],
  },
  {
    name: tr('지시 · 화면', 'Instructions · view'),
    rows: [
      [tr('Alt+↑/↓ (지시 입력 중)', 'Alt+↑/↓ (while typing an instruction)'), tr('지시 순서 변경', 'Reorder the instruction')],
      ['\\', tr('지시사항 패널 접기/펼치기', 'Hide/show the instructions panel')],
      [tr('Space+드래그 · 휠', 'Space+drag · wheel'), tr('화면 이동', 'Pan')],
      [tr('Ctrl+휠 · + -', 'Ctrl+wheel · + -'), tr('확대/축소', 'Zoom')],
      ['Shift+1 · Shift+0', tr('화면 맞춤 · 100%', 'Fit to view · 100%')],
    ],
  },
];

export function Help({ onClose }: { onClose: () => void }) {
  return (
    <Dialog label={tr('단축키', 'Shortcuts')} onClose={onClose}>
      <div>
        <div className="help-cols">
          {GROUPS.map((g) => (
            <section key={g.name}>
              <h2>{g.name}</h2>
              <table>
                <tbody>
                  {g.rows.map(([k, v]) => (
                    <tr key={k}>
                      <td>
                        <kbd>{keys(k)}</kbd>
                      </td>
                      <td>{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
        </div>
        <p className="muted">
          {tr(
            '가리기(X)는 내보낼 때 해당 영역 픽셀을 불투명하게 덮어씁니다. 모자이크·흐림은 원본 추정이 가능할 수 있어 민감정보에는 가리기를 쓰세요. 측정값은 이미지 픽셀 기준이며 CSS 픽셀과 다를 수 있습니다(예: 배율 200% 화면 → 2배). 모든 데이터는 이 브라우저에만 저장됩니다.',
            'Redact (X) overwrites the pixels of that area in everything you export. Mosaic and blur can sometimes be reversed, so use Redact for sensitive information. Measurements are in image pixels and may differ from CSS pixels (a display at 200% gives twice the value). All data stays in this browser.',
          )}
        </p>
      </div>
    </Dialog>
  );
}
