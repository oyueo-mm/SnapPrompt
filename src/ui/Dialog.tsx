import { type ReactNode, useLayoutEffect, useRef } from 'react';

interface Props {
  label: string;
  onClose: () => void;
  children: ReactNode;
  /** full-window view (compare) instead of a box over a dimmed page */
  className?: string;
}

/**
 * Modal on the native <dialog>: the browser keeps focus inside, makes the page behind inert, and gives
 * focus back on closing. Closes on Esc and on a click beside the box. The element marked
 * `data-autofocus` gets focus first (React's autoFocus would run too early and lose the way back).
 */
export function Dialog({ label, onClose, children, className = 'help' }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    el.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={className}
      aria-label={label}
      tabIndex={-1}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      {children}
    </dialog>
  );
}

export const dialogOpen = () => !!document.querySelector('dialog[open]');
