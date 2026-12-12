/** In-memory WebRTC signaling for ticket audio calls (no third-party call provider). */

export type CallParty = 'guest' | 'staff';
export type CallStatus = 'idle' | 'ringing' | 'active' | 'ended';

export type SdpPayload = { type: string; sdp: string };
export type IcePayload = {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
};

export type CallSession = {
  ticketId: string;
  ticketNumber: string;
  title: string;
  status: CallStatus;
  caller: CallParty;
  callerUserId: string | null;
  callerName: string;
  /** e.g. IT Head — shown on ring UI */
  callerTitle: string | null;
  callee: CallParty;
  calleeUserId: string | null;
  /** Ticket creator email when callee is guest. */
  guestEmail: string | null;
  offer: SdpPayload | null;
  answer: SdpPayload | null;
  iceCaller: IcePayload[];
  iceCallee: IcePayload[];
  /** Presence clocks — refresh/leave without hangup ends the call for both. */
  callerSeenAt: number;
  calleeSeenAt: number;
  updatedAt: number;
  endedAt: number | null;
};

const END_TTL_MS = 12_000;
/** If either side stops polling/heartbeating (e.g. refresh), drop the call. */
const STALE_MS = 8_000;
const store = new Map<string, CallSession>();

function markEnded(s: CallSession) {
  s.status = 'ended';
  s.endedAt = Date.now();
  s.updatedAt = s.endedAt;
  s.offer = null;
  s.answer = null;
  store.set(s.ticketId, s);
}

function prune(ticketId: string) {
  const s = store.get(ticketId);
  if (!s) return null;
  if (s.status === 'ended' && s.endedAt && Date.now() - s.endedAt > END_TTL_MS) {
    store.delete(ticketId);
    return null;
  }
  if (s.status === 'ringing' || s.status === 'active') {
    const now = Date.now();
    if (now - s.callerSeenAt > STALE_MS || now - s.calleeSeenAt > STALE_MS) {
      markEnded(s);
    }
  }
  return store.get(ticketId) || null;
}

function idleView() {
  return {
    status: 'idle' as const,
    ticketId: null as string | null,
    ticketNumber: null as string | null,
    title: null as string | null,
    caller: null as CallParty | null,
    callerUserId: null as string | null,
    callerName: null as string | null,
    callerTitle: null as string | null,
    callee: null as CallParty | null,
    calleeUserId: null as string | null,
    offer: null as SdpPayload | null,
    answer: null as SdpPayload | null,
    ice: [] as IcePayload[],
    role: null as 'caller' | 'callee' | null,
    updatedAt: 0,
  };
}

function isCaller(s: CallSession, party: CallParty, userId?: string | null) {
  if (s.caller !== party) return false;
  if (party === 'guest') return true;
  return Boolean(userId && s.callerUserId === userId);
}

function isCallee(s: CallSession, party: CallParty, userId?: string | null) {
  if (s.callee !== party) return false;
  if (party === 'guest') return true;
  return Boolean(userId && s.calleeUserId === userId);
}

function touchParty(s: CallSession, party: CallParty, userId?: string | null) {
  const now = Date.now();
  if (isCaller(s, party, userId)) {
    s.callerSeenAt = now;
    s.updatedAt = now;
  } else if (isCallee(s, party, userId)) {
    s.calleeSeenAt = now;
    s.updatedAt = now;
  }
  store.set(s.ticketId, s);
}

function endedView(s: CallSession) {
  return {
    status: s.status,
    ticketId: s.ticketId,
    ticketNumber: s.ticketNumber,
    title: s.title,
    caller: s.caller,
    callerUserId: s.callerUserId,
    callerName: s.callerName,
    callerTitle: s.callerTitle,
    callee: s.callee,
    calleeUserId: s.calleeUserId,
    offer: null as SdpPayload | null,
    answer: null as SdpPayload | null,
    ice: [] as IcePayload[],
    role: null as 'caller' | 'callee' | null,
    updatedAt: s.updatedAt,
  };
}

/**
 * Snapshot for a viewer (ICE is copied; clients dedupe).
 * Does NOT refresh presence — only heartbeat / ICE / incoming-list do,
 * so a refresh without hangup can still expire the session.
 */
export function getTicketCall(
  ticketId: string,
  party: CallParty,
  userId?: string | null,
) {
  const s = prune(ticketId);
  if (!s || s.status === 'idle') return idleView();
  if (s.status === 'ended') return endedView(s);

  const caller = isCaller(s, party, userId);
  const callee = isCallee(s, party, userId);
  const role = caller ? 'caller' : callee ? 'callee' : null;
  const ice = caller ? [...s.iceCallee] : callee ? [...s.iceCaller] : [];

  return {
    status: s.status,
    ticketId: s.ticketId,
    ticketNumber: s.ticketNumber,
    title: s.title,
    caller: s.caller,
    callerUserId: s.callerUserId,
    callerName: s.callerName,
    callerTitle: s.callerTitle,
    callee: s.callee,
    calleeUserId: s.calleeUserId,
    offer: s.offer,
    answer: s.answer,
    ice,
    role,
    updatedAt: s.updatedAt,
  };
}

/** Explicit heartbeat (while UI is in a call). */
export function heartbeatTicketCall(
  ticketId: string,
  party: CallParty,
  userId?: string | null,
) {
  const s = prune(ticketId);
  if (!s || (s.status !== 'ringing' && s.status !== 'active')) return idleView();
  touchParty(s, party, userId);
  return getTicketCall(ticketId, party, userId);
}

export function inviteTicketCall(opts: {
  ticketId: string;
  ticketNumber: string;
  title: string;
  caller: CallParty;
  callerUserId?: string | null;
  callerName: string;
  callerTitle?: string | null;
  callee: CallParty;
  calleeUserId?: string | null;
  guestEmail?: string | null;
  offer: SdpPayload;
}) {
  const existing = prune(opts.ticketId);
  // New invite always replaces a stuck/left-over session on this ticket
  // (refresh / missed hangup used to block Call forever).
  if (existing && (existing.status === 'ringing' || existing.status === 'active')) {
    markEnded(existing);
    store.delete(opts.ticketId);
  }
  if (opts.callee === 'staff' && !opts.calleeUserId) {
    throw new Error('Assign an employee first, then call');
  }
  if (opts.callee === 'guest' && !opts.guestEmail?.trim()) {
    throw new Error('Guest email missing for call');
  }
  const now = Date.now();
  const session: CallSession = {
    ticketId: opts.ticketId,
    ticketNumber: opts.ticketNumber,
    title: opts.title,
    status: 'ringing',
    caller: opts.caller,
    callerUserId: opts.callerUserId || null,
    callerName: opts.callerName || (opts.caller === 'staff' ? 'Support' : 'Guest'),
    callerTitle: opts.callerTitle?.trim() || null,
    callee: opts.callee,
    calleeUserId: opts.calleeUserId || null,
    guestEmail: opts.guestEmail?.trim().toLowerCase() || null,
    offer: opts.offer,
    answer: null,
    iceCaller: [],
    iceCallee: [],
    callerSeenAt: now,
    calleeSeenAt: now,
    updatedAt: now,
    endedAt: null,
  };
  store.set(opts.ticketId, session);
  return getTicketCall(opts.ticketId, opts.caller, opts.callerUserId);
}

export function acceptTicketCall(ticketId: string, answer: SdpPayload) {
  const s = prune(ticketId);
  if (!s || s.status !== 'ringing' || !s.offer) {
    throw new Error('No incoming call to accept');
  }
  s.answer = answer;
  s.status = 'active';
  s.updatedAt = Date.now();
  s.calleeSeenAt = s.updatedAt;
  store.set(ticketId, s);
  return s;
}

export function addTicketCallIce(
  ticketId: string,
  party: CallParty,
  userId: string | null | undefined,
  ice: IcePayload,
) {
  const s = prune(ticketId);
  if (!s || (s.status !== 'ringing' && s.status !== 'active')) return;
  if (!ice?.candidate) return;
  if (isCaller(s, party, userId)) s.iceCaller.push(ice);
  else if (isCallee(s, party, userId)) s.iceCallee.push(ice);
  else return;
  touchParty(s, party, userId);
}

export function endTicketCall(ticketId: string) {
  const s = prune(ticketId);
  if (!s) return idleView();
  if (s.status === 'ended') return endedView(s);
  markEnded(s);
  return endedView(s);
}

/** Ringing calls where this staff user is the callee (assigned person). */
export function listIncomingStaffCalls(userId: string) {
  const out: ReturnType<typeof getTicketCall>[] = [];
  for (const ticketId of [...store.keys()]) {
    const s = prune(ticketId);
    if (!s || s.status !== 'ringing') continue;
    if (s.callee !== 'staff' || s.calleeUserId !== userId) continue;
    touchParty(s, 'staff', userId);
    out.push(getTicketCall(ticketId, 'staff', userId));
  }
  return out;
}

/** Ringing calls for the ticket creator (guest email). */
export function listIncomingGuestCalls(email: string) {
  const key = email.trim().toLowerCase();
  const out: ReturnType<typeof getTicketCall>[] = [];
  for (const ticketId of [...store.keys()]) {
    const s = prune(ticketId);
    if (!s || s.status !== 'ringing') continue;
    if (s.callee !== 'guest' || s.guestEmail !== key) continue;
    touchParty(s, 'guest');
    out.push(getTicketCall(ticketId, 'guest'));
  }
  return out;
}

export function getActiveStaffCall(userId: string) {
  for (const ticketId of [...store.keys()]) {
    const s = prune(ticketId);
    if (!s) continue;
    if (s.status !== 'ringing' && s.status !== 'active') continue;
    if (isCaller(s, 'staff', userId) || isCallee(s, 'staff', userId)) {
      return getTicketCall(ticketId, 'staff', userId);
    }
  }
  return null;
}
