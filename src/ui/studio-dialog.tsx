import {
  useId,
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from 'react';

export function StudioDialog({
  dialogRef,
  title,
  children,
  onClick,
  ...props
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  title: string;
  children: ReactNode;
} & Pick<
  ComponentProps<'dialog'>,
  'onCancel' | 'onClick' | 'onClose' | 'onKeyDown'
>) {
  const id = useId();
  return (
    <dialog
      ref={dialogRef}
      className="studio-dialog"
      aria-labelledby={id}
      onClick={(event) => {
        onClick?.(event);
        if (
          !event.defaultPrevented &&
          event.target === dialogRef.current &&
          dialogRef.current.open
        ) {
          const cancelEvent = new Event('cancel', { cancelable: true });
          if (dialogRef.current.dispatchEvent(cancelEvent)) {
            dialogRef.current.close();
          }
        }
      }}
      {...props}
    >
      <h2 id={id}>{title}</h2>
      {children}
    </dialog>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancelar',
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (open && element && !element.open) {
      element.showModal();
      cancel.current?.focus();
    } else if (!open && element?.open) element.close();
  }, [open]);
  return (
    <StudioDialog
      dialogRef={dialog}
      title={title}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onCancel();
      }}
      onClose={() => {
        if (open) onCancel();
      }}
    >
      <p>{description}</p>
      <div className="studio-dialog-actions">
        <button
          ref={cancel}
          type="button"
          className="tool-secondary"
          onClick={onCancel}
        >
          {cancelLabel}
        </button>
        <button type="button" className="tool-primary" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </StudioDialog>
  );
}
