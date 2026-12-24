import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { IconButton } from '../ui/IconButton/IconButton';

export interface NavDrawerProps {
  open: boolean;
  /** Announced as the dialog's accessible name. */
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * The slide-in menu used on small screens.
 *
 * It uses the native <dialog> element so the browser handles focus trapping,
 * the Escape key and the backdrop. The layout only decides when it opens.
 * Focus is returned to the control that opened the drawer when it closes.
 */
export function NavDrawer({ open, title, onClose, children }: NavDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      triggerRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (open) {
      return;
    }

    const trigger = triggerRef.current;
    triggerRef.current = null;

    if (trigger && trigger.isConnected) {
      trigger.focus();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="mobile-menu"
      aria-label={title}
      onClose={onClose}
      onClick={(event) => {
        // A click on the backdrop is delivered to the dialog itself.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="mobile-menu__inner">
        <div className="mobile-menu__header">
          <span className="mobile-menu__title">{title}</span>
          <IconButton label="Close menu" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </IconButton>
        </div>

        {children}
      </div>
    </dialog>
  );
}
