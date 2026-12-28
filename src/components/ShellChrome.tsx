import { type Ref } from 'react';
import { GITHUB_REPO_URL, UPDATE_READY_TEXT } from '../utils/shell';

function GitHubMark() {
  return (
    <svg className="github-link-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"
      />
    </svg>
  );
}

export function GitHubLink({ variant = 'header' }: { variant?: 'header' | 'footer' }) {
  const isHeader = variant === 'header';
  return (
    <a
      className={isHeader ? 'btn github-link' : 'footer-link'}
      href={GITHUB_REPO_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={isHeader ? 'Guitar Tool on GitHub' : 'Open-source Guitar Tool on GitHub'}
    >
      {isHeader && <GitHubMark />}
      <span className={isHeader ? 'github-link-label' : undefined}>{isHeader ? 'GitHub' : 'Open-source'}</span>
    </a>
  );
}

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
