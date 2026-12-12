/** In-memory typing presence for ticket chat (TTL ~3s). */

export type TypingParty = 'guest' | 'staff';

type TypingEntry = {
  party: TypingParty;
  name: string;
  at: number;
};

const TTL_MS = 3500;
const store = new Map<string, TypingEntry[]>();

function prune(ticketId: string, now = Date.now()) {
  const list = store.get(ticketId) || [];
  const next = list.filter((e) => now - e.at < TTL_MS);
  if (next.length) store.set(ticketId, next);
  else store.delete(ticketId);
  return next;
}

export function setTicketTyping(
  ticketId: string,
  party: TypingParty,
  name: string,
  typing: boolean,
) {
  const now = Date.now();
  const list = prune(ticketId, now).filter((e) => e.party !== party);
  if (typing) {
    list.push({ party, name: name || (party === 'staff' ? 'Support' : 'Guest'), at: now });
  }
  if (list.length) store.set(ticketId, list);
  else store.delete(ticketId);
}

export function getTicketTyping(ticketId: string, excludeParty?: TypingParty) {
  const list = prune(ticketId);
  return list
    .filter((e) => (excludeParty ? e.party !== excludeParty : true))
    .map((e) => ({ party: e.party, name: e.name }));
}
