/**
 * AgentDock hand-off (docs/AGENTDOCK.md, stage 3). Pure checks only — no DOM.
 * Results go to the AgentDock side panel that opened this window, via postMessage. No server.
 */
export const AGENTDOCK_ORIGIN = 'chrome-extension://nhpklcbloldfeobacdhhokdiokoolfce';
export const PROJECT_TOKEN = /^p-[a-z0-9]{8}$/;
export const AD_TARGETS = ['claude', 'chatgpt', 'codex', 'other'] as const;
export type AdTarget = (typeof AD_TARGETS)[number];

/** AgentDock v0.7.0 receiver limits (src/core/snapprompt.ts): over-limit items are dropped there, so we refuse first. */
export const LIMITS = { text: 20_000, images: 20, imageBytes: 10 * 1024 * 1024, totalBytes: 50 * 1024 * 1024 };

export interface Link {
  project: string;
  returnOrigin: string;
}

/** Deep-link params → hand-off link, only for the exact AgentDock origin and a well-formed project token. */
export function parseLink(params: URLSearchParams): Link | null {
  const project = params.get('project') ?? '';
  const returnOrigin = params.get('return') ?? '';
  if (returnOrigin !== AGENTDOCK_ORIGIN || !PROJECT_TOKEN.test(project)) return null;
  return { project, returnOrigin };
}

const mib = (n: number) => `${(n / 1048576).toFixed(1)}MB`;

/** Every reason the receiver would refuse or silently drop something. Empty = OK to send. */
export function checkLimits(markdown: string, images: { size: number }[], composite?: { size: number }): string[] {
  const out: string[] = [];
  if (!markdown.trim()) out.push('지시문이 비어 있습니다. AgentDock은 지시문이 있어야 받습니다');
  if (markdown.length > LIMITS.text) out.push(`지시문이 ${markdown.length.toLocaleString()}자로 한도 ${LIMITS.text.toLocaleString()}자를 넘습니다`);
  if (images.length > LIMITS.images) out.push(`이미지가 ${images.length}장으로 한도 ${LIMITS.images}장을 넘습니다`);
  images.forEach((im, i) => {
    if (im.size > LIMITS.imageBytes) out.push(`이미지 ${i + 1}이 ${mib(im.size)}로 장당 한도 10MB를 넘습니다 (자르기로 줄여 주세요)`);
  });
  if (composite && composite.size > LIMITS.imageBytes) out.push(`합성 이미지가 ${mib(composite.size)}로 장당 한도 10MB를 넘습니다`);
  const total = images.reduce((n, im) => n + im.size, 0) + (composite?.size ?? 0);
  if (total > LIMITS.totalBytes) out.push(`이미지 합계가 ${mib(total)}로 한도 50MB를 넘습니다`);
  return out;
}

export interface Ack {
  type: 'snapprompt/ack';
  version: 1;
  id: string;
  ok: boolean;
  reason?: string;
}

/** Accept an ACK only from the opener, from the AgentDock origin, for the message we sent. */
export function readAck(data: unknown, origin: string, fromOpener: boolean, id: string): Ack | null {
  if (!fromOpener || origin !== AGENTDOCK_ORIGIN) return null;
  const d = data as Partial<Ack> | null;
  if (!d || d.type !== 'snapprompt/ack' || d.version !== 1 || d.id !== id || typeof d.ok !== 'boolean') return null;
  return { type: 'snapprompt/ack', version: 1, id, ok: d.ok, reason: typeof d.reason === 'string' ? d.reason.slice(0, 40) : undefined };
}

export const REASONS: Record<string, string> = {
  origin: '보낸 곳(origin)이 허용되지 않았습니다',
  format: '형식이 맞지 않습니다 (버전 차이)',
  'unknown-project': '이 창을 연 프로젝트와 다릅니다',
  empty: '지시문이 비어 있습니다',
  'too-large': '크기 한도를 넘었습니다',
  storage: 'AgentDock 대기열에 저장하지 못했습니다',
};
