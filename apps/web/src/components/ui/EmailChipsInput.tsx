import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(raw: string) {
  return raw.trim().toLowerCase();
}

function parseEmails(raw: string) {
  return raw
    .split(/[,;\n\s]+/)
    .map(normalizeEmail)
    .filter(Boolean);
}

type EmailChipsInputProps = {
  value: string[];
  onChange: (emails: string[]) => void;
  placeholder?: string;
  id?: string;
};

export function EmailChipsInput({
  value,
  onChange,
  placeholder = 'Add email and press Enter',
  id,
}: EmailChipsInputProps) {
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  function commit(raw: string) {
    const next = [...value];
    for (const email of parseEmails(raw)) {
      if (!EMAIL_RE.test(email)) continue;
      if (next.includes(email)) continue;
      next.push(email);
    }
    if (next.length !== value.length) onChange(next);
    setDraft('');
  }

  function removeAt(index: number) {
    onChange(value.filter((_, i) => i !== index));
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',' || e.key === 'Tab' || e.key === ';') {
      if (draft.trim()) {
        e.preventDefault();
        commit(draft);
      }
      return;
    }
    if (e.key === 'Backspace' && !draft && value.length > 0) {
      e.preventDefault();
      removeAt(value.length - 1);
    }
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData('text');
    if (!text || !/[,;\n\s]/.test(text)) return;
    e.preventDefault();
    commit(`${draft} ${text}`);
  }

  return (
    <div
      className="email-chips input"
      onClick={() => inputRef.current?.focus()}
      role="group"
      aria-label="Email recipients"
    >
      {value.map((email, index) => (
        <span key={email} className="email-chip">
          <span className="email-chip-text">{email}</span>
          <button
            type="button"
            className="email-chip-remove"
            aria-label={`Remove ${email}`}
            onClick={(e) => {
              e.stopPropagation();
              removeAt(index);
            }}
          >
            ×
          </button>
        </span>
      ))}
      <input
        ref={inputRef}
        id={id}
        className="email-chips-input"
        type="email"
        value={draft}
        placeholder={value.length === 0 ? placeholder : ''}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onBlur={() => {
          if (draft.trim()) commit(draft);
        }}
        autoComplete="off"
      />
    </div>
  );
}
