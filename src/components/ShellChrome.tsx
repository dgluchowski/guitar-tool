import { type Ref } from 'react';
import { UPDATE_READY_TEXT } from '../utils/shell';

export function UpdateBanner({ onReload, onDismiss }: { onReload: () => void; onDismiss: () => void }) {
  return (
    <div className="update-banner" role="status">
      <span>{UPDATE_READY_TEXT}</span>
      <button type="button" className="btn btn-primary btn-sm" onClick={onReload}>
        Reload
      </button>
      <button type="button" className="btn btn-sm" onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  );
}

export function ManualLinkField({
  value,
  onClose,
  inputRef,
}: {
  value: string;
  onClose: () => void;
  inputRef?: Ref<HTMLInputElement | null>;
}) {
  return (
    <span className="link-fallback-row">
      <input
        ref={inputRef}
        className="control link-fallback"
        readOnly
        value={value}
        aria-label="Page link"
        onFocus={(event) => event.currentTarget.select()}
      />
      <button type="button" className="btn btn-sm" onClick={onClose}>
        Close
      </button>
    </span>
  );
}
