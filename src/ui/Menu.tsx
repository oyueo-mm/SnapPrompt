import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Icon } from './icons';

interface Props {
  icon: string;
  title: string;
  /** Opens toward the right edge of the button (default) or the left. */
  side?: 'left' | 'right';
  testid?: string;
  children: ReactNode;
}

/**
 * Toolbar button with a drop-down menu. Closes on Esc, on a press anywhere else and after choosing an item;
 * ↑/↓/Home/End move between items (←/→ too, for the choices shown side by side).
 */
export function Menu({ icon, title, side = 'right', testid, children }: Props) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const items = () => [...(list.current?.querySelectorAll<HTMLElement>('[role^=menuitem]:not(:disabled)') ?? [])];

  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    const outside = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    // capture: the canvas handles pointer events itself
    window.addEventListener('pointerdown', outside, true);
    return () => window.removeEventListener('pointerdown', outside, true);
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Tab') return setOpen(false);
    // editor shortcuts (tools, delete, arrow-key moves) must not act on the canvas behind the menu
    if (!e.ctrlKey && !e.metaKey) e.nativeEvent.stopPropagation();
    if (e.key === 'Escape') {
      setOpen(false);
      button.current?.focus();
      return;
    }
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to =
      e.key === 'ArrowDown' || e.key === 'ArrowRight' ? (at + 1) % all.length
      : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? (at <= 0 ? all.length : at) - 1
      : e.key === 'Home' ? 0
      : e.key === 'End' ? all.length - 1
      : -1;
    if (to < 0) return;
    e.preventDefault();
    all[to]?.focus();
  };

  return (
    <div className="menu-wrap" ref={wrap}>
      <button ref={button} className="ib" title={title} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-testid={testid}>
        <Icon name={icon} />
      </button>
      {open && (
        <div
          ref={list}
          className={`menu ${side === 'left' ? 'left' : ''}`}
          role="menu"
          aria-label={title}
          tabIndex={-1}
          onKeyDown={onKeyDown}
          onClick={(e) => {
            if (!(e.target as HTMLElement).closest('[role^=menuitem]')) return;
            button.current?.focus(); // before the action's dialog opens, so closing it can return here
            setOpen(false);
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}
