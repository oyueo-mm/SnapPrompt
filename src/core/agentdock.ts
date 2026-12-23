import { tr } from './lang';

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
  if (!markdown.trim()) out.push(tr('지시문이 비어 있습니다. AgentDock은 지시문이 있어야 받습니다', 'There are no instructions. AgentDock only accepts prompts with instructions'));
  if (markdown.length > LIMITS.text) out.push(tr(`지시문이 ${markdown.length.toLocaleString()}자로 한도 ${LIMITS.text.toLocaleString()}자를 넘습니다`, `The prompt is ${markdown.length.toLocaleString()} characters, over the ${LIMITS.text.toLocaleString()} limit`));
  if (images.length > LIMITS.images) out.push(tr(`이미지가 ${images.length}장으로 한도 ${LIMITS.images}장을 넘습니다`, `There are ${images.length} images, over the limit of ${LIMITS.images}`));
  images.forEach((im, i) => {
    if (im.size > LIMITS.imageBytes) out.push(tr(`이미지 ${i + 1}이 ${mib(im.size)}로 장당 한도 10MB를 넘습니다 (자르기로 줄여 주세요)`, `Image ${i + 1} is ${mib(im.size)}, over the 10MB limit per image (crop it to make it smaller)`));
  });
  if (composite && composite.size > LIMITS.imageBytes) out.push(tr(`합성 이미지가 ${mib(composite.size)}로 장당 한도 10MB를 넘습니다`, `The combined image is ${mib(composite.size)}, over the 10MB limit per image`));
  const total = images.reduce((n, im) => n + im.size, 0) + (composite?.size ?? 0);
  if (total > LIMITS.totalBytes) out.push(tr(`이미지 합계가 ${mib(total)}로 한도 50MB를 넘습니다`, `The images total ${mib(total)}, over the 50MB limit`));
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
  origin: tr('보낸 곳(origin)이 허용되지 않았습니다', 'the sender (origin) is not allowed'),
  format: tr('형식이 맞지 않습니다 (버전 차이)', 'the format does not match (different versions)'),
  'unknown-project': tr('이 창을 연 프로젝트와 다릅니다', 'it is not the project that opened this window'),
  empty: tr('지시문이 비어 있습니다', 'there are no instructions'),
  'too-large': tr('크기 한도를 넘었습니다', 'it is over the size limit'),
  storage: tr('AgentDock 대기열에 저장하지 못했습니다', 'it could not be saved to the AgentDock queue'),
};
