import { useEffect, useState } from 'react';

interface Props {
  label: string;
  title: string;
  value: number;
  onCommit: (v: number) => void;
  min?: number;
}

/** Compact numeric field: commits on Enter/blur, ↑/↓ step 1 (Shift 10). */
export function NumField({ label, title, value, onCommit, min }: Props) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const commit = (raw = v) => {
    const n = Math.round(Number(raw));
    if (!Number.isFinite(n) || (min !== undefined && n < min)) return setV(String(value));
    if (n !== value) onCommit(n);
  };
  return (
    <label className="num-f" title={title}>
      <span>{label}</span>
      <input
        inputMode="numeric"
        value={v}
        aria-label={title}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => commit()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          else if (e.key === 'Escape') {
            setV(String(value));
            (e.target as HTMLInputElement).blur();
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const n = (Number(v) || 0) + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1);
            setV(String(n));
            commit(String(n));
          }
        }}
      />
    </label>
  );
}
