import { tr } from '../core/lang';
import { type AdTarget, checkLimits, type Link, readAck, REASONS } from '../core/agentdock';
import { compositeText, promptText } from './actions';
import type { CopyMode } from '../core/types';
import type { Editor } from '../engine/editor';
import { composite, stack, toBlob } from '../export/composite';
import { CanvasTooLarge } from '../core/layout';

export type SendResult =
  | { kind: 'acked' }
  | { kind: 'refused'; text: string }
  | { kind: 'no-ack' }
  | { kind: 'blocked'; text: string };

const ACK_TIMEOUT = 5000;
/** keep listening a while longer so a slow ACK still flips the UI to sent */
const LATE_ACK_WINDOW = 30_000;

/** The AgentDock panel that opened us, if it is still there. */
export const opener = (): Window | null => {
  const o = window.opener as Window | null;
  return o && !o.closed ? o : null;
};

/**
 * Builds snapprompt/result v1 at original resolution and posts it to the opener (exact origin only),
 * then waits for snapprompt/ack. Success is only reported when AgentDock acknowledges.
 */
export async function sendToAgentDock(
  ed: Editor,
  link: Link,
  target: AdTarget,
  mode: CopyMode,
  onLateAck?: () => void,
): Promise<SendResult> {
  const win = opener();
  if (!win) return { kind: 'blocked', text: tr('AgentDock 패널이 닫혀 있어 보낼 수 없습니다. AgentDock에서 SnapPrompt를 다시 열거나 복사를 사용하세요', 'The AgentDock panel is closed, so nothing can be sent. Open SnapPrompt from AgentDock again, or copy instead') };
  const markdown = promptText(ed);
  const pages = ed.allPages().filter((p) => p.image);
  const early = checkLimits(markdown, pages.map(() => ({ size: 0 })));
  if (early.length) return { kind: 'blocked', text: early.join(' · ') };

  const canvases = await ed.renderAllPages();
  const images = await Promise.all(
    canvases.map(async (c, i) => ({ name: `snapprompt-${i + 1}.png`, png: await toBlob(c), width: c.width, height: c.height })),
  );
  let comp: Blob | undefined;
  if (mode === 'composite' && canvases.length) {
    try {
      const t = compositeText(ed);
      comp = await toBlob(composite(stack(canvases), t.items, t.notes));
    } catch (e) {
      if (e instanceof CanvasTooLarge) return { kind: 'blocked', text: `${e.message}. ${tr('대상의 복사 방식을 바꾸거나 이미지를 나눠 보내세요', 'Change the copy mode or send the images separately')}` };
      throw e;
    }
  }
  const problems = checkLimits(markdown, images.map((i) => i.png), comp);
  if (problems.length) return { kind: 'blocked', text: problems.join(' · ') };

  const id = crypto.randomUUID();
  const ack = new Promise<SendResult>((resolve) => {
    let settled = false;
    const finish = () => {
      clearTimeout(late);
      window.removeEventListener('message', onMsg);
    };
    const onMsg = (ev: MessageEvent) => {
      const a = readAck(ev.data, ev.origin, ev.source === window.opener, id);
      if (!a) return;
      finish();
      if (settled) {
        // arrived after we reported "no ACK": correct the UI
        if (a.ok) onLateAck?.();
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve(a.ok ? { kind: 'acked' } : { kind: 'refused', text: REASONS[a.reason ?? ''] ?? a.reason ?? tr('알 수 없는 이유', 'unknown reason') });
    };
    const timer = setTimeout(() => {
      settled = true;
      resolve({ kind: 'no-ack' });
    }, ACK_TIMEOUT);
    const late = setTimeout(finish, LATE_ACK_WINDOW);
    window.addEventListener('message', onMsg);
  });
  // targetOrigin is the exact extension origin: if the opener is anything else, the browser drops it.
  win.postMessage(
    { type: 'snapprompt/result', version: 1, id, project: link.project, target, markdown, images, ...(comp ? { composite: comp } : {}) },
    link.returnOrigin,
  );
  return ack;
}
