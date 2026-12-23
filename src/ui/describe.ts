import { numberMap } from '../core/instructions';
import { count, tr } from '../core/lang';
import type { EditorState } from '../engine/editor';

/** What is selected, in words, for screen readers. */
export function describeSelection(state: EditorState): string {
  const sel = state.selection;
  if (!sel) return '';
  if (sel.count > 1) return tr(`표시 ${sel.count}개 선택됨`, `${count(sel.count, 'mark')} selected`);
  if (sel.isGroup) return tr('그룹 선택됨', 'Group selected');
  const name =
    sel.fontSize !== null
      ? tr('텍스트', 'Text')
      : sel.role === 'highlight'
        ? tr('형광펜', 'Highlight')
        : sel.role === 'redact'
          ? tr('가리기', 'Redaction')
          : sel.role === 'mosaic'
            ? tr('모자이크', 'Mosaic')
            : sel.role === 'blur'
              ? tr('흐림', 'Blur')
              : sel.role === 'measure'
                ? tr('측정선', 'Measurement')
                : tr('표시', 'Mark');
  const n = numberMap(state.instructions, state.numberOffset).get(sel.sids[0]);
  return n === undefined ? tr(`${name} 선택됨`, `${name} selected`) : tr(`${name} ${n}번 선택됨`, `${name} ${n} selected`);
}
