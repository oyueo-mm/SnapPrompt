import { vi } from 'vitest';

// tests assert the Korean text unless they pick a language themselves (core/lang.ts)
vi.stubGlobal('navigator', { languages: ['ko-KR'], language: 'ko-KR', userAgent: 'vitest' });
