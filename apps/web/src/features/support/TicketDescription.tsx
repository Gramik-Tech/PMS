import type { ReactNode } from 'react';

const URL_RE = /https?:\/\/[^\s<>"']+/g;

type Props = {
  text?: string | null;
};

/** Ticket details with audit URLs as real links, not plain text. */
export function TicketDescription({ text }: Props) {
  const value = text || '';
  const nodes: ReactNode[] = [];
  const re = new RegExp(URL_RE.source, 'g');
  let last = 0;
  let key = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(value))) {
    if (match.index > last) nodes.push(value.slice(last, match.index));
    const raw = match[0];
    const url = raw.replace(/[),.;]+$/, '');
    const trailing = raw.slice(url.length);
    nodes.push(
      <a
        key={key}
        href={url}
        target="_blank"
        rel="noreferrer"
        className="tk-drawer-link"
      >
        {url}
      </a>,
    );
    key += 1;
    if (trailing) nodes.push(trailing);
    last = match.index + raw.length;
  }
  if (last < value.length) nodes.push(value.slice(last));

  return (
    <p className="tk-drawer-desc" title={value}>
      {nodes.length ? nodes : '—'}
    </p>
  );
}
