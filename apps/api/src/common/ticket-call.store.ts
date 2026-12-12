/** In-memory WebRTC signaling for ticket audio calls (no third-party call provider). */

export type CallParty = 'guest' | 'staff';
export type CallStatus = 'idle' | 'ringing' | 'active' | 'ended';

export type SdpPayload = { type: string; sdp: string };
export type IcePayload = {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
};

type CallSession = {
  ticketId: string;
  status: CallStatus;
  caller: CallParty;
  callerName: string;
  offer: SdpPayload | null;
  answer: SdpPayload | null;
  iceGuest: IcePayload[];
  iceStaff: IcePayload[];
  updatedAt: number;
  endedAt: number | null;
};

const END_TTL_MS = 8_000;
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
    caller: null as CallParty | null,
    callerName: null as string | null,
    offer: null as SdpPayload | null,
    answer: null as SdpPayload | null,
    ice: [] as IcePayload[],
    updatedAt: 0,
  };
}

/** Snapshot for a viewer; drains peer ICE candidates. */
export function getTicketCall(ticketId: string, viewer: CallParty) {
  const s = prune(ticketId);
  if (!s || s.status === 'idle') return idleView();
  const ice = viewer === 'guest' ? s.iceStaff.splice(0) : s.iceGuest.splice(0);
  return {
    status: s.status,
    caller: s.caller,
    callerName: s.callerName,
    offer: s.offer,
    answer: s.answer,
    ice,
    updatedAt: s.updatedAt,
  };
}

export function inviteTicketCall(
  ticketId: string,
  caller: CallParty,
  callerName: string,
  offer: SdpPayload,
) {
  const existing = prune(ticketId);
  if (existing && (existing.status === 'ringing' || existing.status === 'active')) {
    throw new Error('A call is already in progress on this ticket');
  }
  const session: CallSession = {
    ticketId,
    status: 'ringing',
    caller,
    callerName: callerName || (caller === 'staff' ? 'Support' : 'Guest'),
    offer,
    answer: null,
    iceGuest: [],
    iceStaff: [],
    updatedAt: Date.now(),
    endedAt: null,
  };
  store.set(ticketId, session);
  return getTicketCall(ticketId, caller);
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

export function addTicketCallIce(ticketId: string, party: CallParty, ice: IcePayload) {
  const s = prune(ticketId);
  if (!s || (s.status !== 'ringing' && s.status !== 'active')) return;
  if (!ice?.candidate) return;
  if (party === 'guest') s.iceGuest.push(ice);
  else s.iceStaff.push(ice);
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
    caller: s.caller,
    callerName: s.callerName,
    offer: null,
    answer: null,
    ice: [] as IcePayload[],
    updatedAt: s.updatedAt,
  };
}
