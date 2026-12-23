export const isMacPlatform = (nav: { platform?: string; userAgent?: string }): boolean => /Mac|iPhone|iPad/.test(nav.platform || nav.userAgent || '');

export const isMac = isMacPlatform(navigator);

/** Shortcut text as printed on this computer's keyboard: "Ctrl+Z" → "⌘+Z" on a Mac. */
export const keys = (text: string, mac = isMac): string => (mac ? text.replace(/\bCtrl\b/g, '⌘').replace(/\bAlt\b/g, '⌥') : text);
