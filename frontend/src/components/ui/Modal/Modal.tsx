import { useId, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { IconButton } from '../IconButton/IconButton';
import './Modal.css';

export interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Optional action row, usually the confirm and cancel buttons. */
  footer?: ReactNode;
}

/**
 * A dialog built on the native <dialog> element.
 *
 * Using the browser's own dialog means focus trapping, the Escape key, the
 * backdrop and top-layer stacking are handled for us. This component only adds
 * the title, the close button, scroll locking and focus restoration.
 */
export function Modal({ open, title, onClose, children, footer }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        // A click on the backdrop is delivered to the dialog element itself.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal__header">
        <h2 className="modal__title" id={titleId}>
          {title}
        </h2>
        <IconButton label="Close dialog" onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </IconButton>
      </div>

      <div className="modal__body">{children}</div>

      {footer ? <div className="modal__footer">{footer}</div> : null}
    </dialog>
  );
}
