import { describe, expect, it } from 'vitest';
import { hashBlob, shouldImport } from './clipboardWatch';

describe('clipboardWatch', () => {
  it('hashBlob is stable SHA-256 hex', async () => {
    const h = await hashBlob(new Blob(['abc']));
    expect(h).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await hashBlob(new Blob(['abd']))).not.toBe(h);
  });
  it('shouldImport skips baseline and duplicates', () => {
    expect(shouldImport('a', null, true)).toBe(false);
    expect(shouldImport('a', 'a', false)).toBe(false);
    expect(shouldImport('b', 'a', false)).toBe(true);
    expect(shouldImport('a', null, false)).toBe(true);
  });
});
