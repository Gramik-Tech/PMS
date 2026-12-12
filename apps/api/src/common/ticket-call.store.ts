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
  updatedAt: number;
  endedAt: number | null;
};

const END_TTL_MS = 12_000;
const store = new Map<string, CallSession>();

function prune(ticketId: string) {
  const s = store.get(ticketId);
  if (!s) return null;
  if (s.status === 'ended' && s.endedAt && Date.now() - s.endedAt > END_TTL_MS) {
    store.delete(ticketId);
    return null;
  }
  return s;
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

/** Snapshot for a viewer (ICE is copied; clients dedupe). */
export function getTicketCall(
  ticketId: string,
  party: CallParty,
  userId?: string | null,
) {
  const s = prune(ticketId);
  if (!s || s.status === 'idle') return idleView();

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
  if (existing && (existing.status === 'ringing' || existing.status === 'active')) {
    throw new Error('A call is already in progress on this ticket');
  }
  if (opts.callee === 'staff' && !opts.calleeUserId) {
    throw new Error('Assign an employee first, then call');
  }
  if (opts.callee === 'guest' && !opts.guestEmail?.trim()) {
    throw new Error('Guest email missing for call');
  }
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
    updatedAt: Date.now(),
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
  s.updatedAt = Date.now();
  store.set(ticketId, s);
}

export function endTicketCall(ticketId: string) {
  const s = prune(ticketId);
  if (!s) return idleView();
  s.status = 'ended';
  s.endedAt = Date.now();
  s.updatedAt = s.endedAt;
  store.set(ticketId, s);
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
    offer: null,
    answer: null,
    ice: [] as IcePayload[],
    role: null as 'caller' | 'callee' | null,
    updatedAt: s.updatedAt,
  };
}

/** Ringing calls where this staff user is the callee (assigned person). */
export function listIncomingStaffCalls(userId: string) {
  const out: ReturnType<typeof getTicketCall>[] = [];
  for (const ticketId of store.keys()) {
    const s = prune(ticketId);
    if (!s || s.status !== 'ringing') continue;
    if (s.callee !== 'staff' || s.calleeUserId !== userId) continue;
    out.push(getTicketCall(ticketId, 'staff', userId));
  }
  return out;
}

/** Ringing calls for the ticket creator (guest email). */
export function listIncomingGuestCalls(email: string) {
  const key = email.trim().toLowerCase();
  const out: ReturnType<typeof getTicketCall>[] = [];
  for (const ticketId of store.keys()) {
    const s = prune(ticketId);
    if (!s || s.status !== 'ringing') continue;
    if (s.callee !== 'guest' || s.guestEmail !== key) continue;
    out.push(getTicketCall(ticketId, 'guest'));
  }
  return out;
}

export function getActiveStaffCall(userId: string) {
  for (const ticketId of store.keys()) {
    const s = prune(ticketId);
    if (!s) continue;
    if (s.status !== 'ringing' && s.status !== 'active') continue;
    if (isCaller(s, 'staff', userId) || isCallee(s, 'staff', userId)) {
      return getTicketCall(ticketId, 'staff', userId);
    }
  }
  return null;
}
