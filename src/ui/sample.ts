import { tr } from '../core/lang';
import type { Editor } from '../engine/editor';

/** Mock sign-up screen for first-time visitors (drawn here, no real data), with two example instructions. Returns the image id. */
export async function loadSample(ed: Editor) {
  const c = document.createElement('canvas');
  c.width = 1200;
  c.height = 750;
  const x = c.getContext('2d')!;
  const box = (color: string, l: number, t: number, w: number, h: number) => {
    x.fillStyle = color;
    x.fillRect(l, t, w, h);
  };
  const text = (s: string, l: number, t: number, font: string, color: string) => {
    x.fillStyle = color;
    x.font = `${font} system-ui, sans-serif`;
    x.fillText(s, l, t);
  };
  box('#eef1f6', 0, 0, 1200, 750);
  box('#1f2a44', 0, 0, 1200, 60);
  text(tr('예시 서비스', 'Example service'), 28, 38, '600 22px', '#ffffff');
  box('#ffffff', 340, 110, 520, 570);
  text(tr('회원가입', 'Sign up'), 390, 180, '700 30px', '#1f2a44');
  x.strokeStyle = '#c3cad8';
  x.lineWidth = 2;
  [tr('이메일', 'Email'), tr('비밀번호', 'Password'), tr('비밀번호 확인', 'Confirm password')].forEach((label, i) => {
    const y = 235 + i * 100;
    text(label, 390, y, '18px', '#5b6578');
    x.strokeRect(390, y + 14, 420, 48);
  });
  box('#2d6cdf', 390, 560, 190, 52);
  text(tr('가입하기', 'Sign up'), 448, 593, '600 20px', '#ffffff');
  text(tr('가입하면 이용약관에 동의하게 됩니다', 'By signing up you agree to the terms'), 390, 650, '15px', '#c9ced8');

  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
  if (!blob) throw new Error(tr('예시 이미지를 만들지 못했습니다', 'Could not create the example image'));
  const { id } = await ed.addImage(blob);
  // show the finished result: no instruction field focused, nothing selected
  const { onCreated } = ed;
  ed.onCreated = () => {};
  ed.addNumberedRect({ x: 380, y: 550, w: 210, h: 72 }, tr('가입 버튼을 입력창과 같은 너비로 늘려 주세요', 'Make the sign-up button as wide as the input fields'));
  ed.addNumberedRect({ x: 380, y: 628, w: 280, h: 34 }, tr('약관 문구가 너무 흐립니다. 대비를 높여 주세요', 'The terms text is too faint. Increase its contrast'));
  ed.onCreated = onCreated;
  // the page strip appears with the first image and narrows the canvas
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  ed.fit();
  return id;
}
