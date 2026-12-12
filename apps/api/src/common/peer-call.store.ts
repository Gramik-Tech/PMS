/** In-memory WebRTC signaling for staff↔staff audio (no third-party call provider). */

export type PeerCallStatus = 'idle' | 'ringing' | 'active' | 'ended';

export type SdpPayload = { type: string; sdp: string };
export type IcePayload = {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
};

export type PeerCallSession = {
  callId: string;
  status: PeerCallStatus;
  callerUserId: string;
  callerName: string;
  callerTitle: string | null;
  calleeUserId: string;
  calleeName: string;
  offer: SdpPayload | null;
  answer: SdpPayload | null;
  iceCaller: IcePayload[];
  iceCallee: IcePayload[];
  callerSeenAt: number;
  calleeSeenAt: number;
  updatedAt: number;
  endedAt: number | null;
};

const END_TTL_MS = 12_000;
const STALE_MS = 8_000;
const store = new Map<string, PeerCallSession>();

function markEnded(s: PeerCallSession) {
  s.status = 'ended';
  s.endedAt = Date.now();
  s.updatedAt = s.endedAt;
  s.offer = null;
  s.answer = null;
  store.set(s.callId, s);
}

function prune(callId: string) {
  const s = store.get(callId);
  if (!s) return null;
  if (s.status === 'ended' && s.endedAt && Date.now() - s.endedAt > END_TTL_MS) {
    store.delete(callId);
    return null;
  }
  if (s.status === 'ringing' || s.status === 'active') {
    const now = Date.now();
    if (now - s.callerSeenAt > STALE_MS || now - s.calleeSeenAt > STALE_MS) {
      markEnded(s);
    }
  }
  return store.get(callId) || null;
}

function idleView() {
  return {
    status: 'idle' as const,
    ticketId: null as string | null,
    ticketNumber: null as string | null,
    title: null as string | null,
    caller: null as 'guest' | 'staff' | null,
    callerUserId: null as string | null,
    callerName: null as string | null,
    callerTitle: null as string | null,
    callee: null as 'guest' | 'staff' | null,
    calleeUserId: null as string | null,
    offer: null as SdpPayload | null,
    answer: null as SdpPayload | null,
    ice: [] as IcePayload[],
    role: null as 'caller' | 'callee' | null,
    updatedAt: 0,
    kind: 'peer' as const,
  };
}

function endedView(s: PeerCallSession, role: 'caller' | 'callee' | null = null) {
  return {
    status: s.status,
    ticketId: s.callId,
    ticketNumber: 'Team call',
    title: role === 'callee' ? s.callerName : s.calleeName,
    caller: 'staff' as const,
    callerUserId: s.callerUserId,
    callerName: s.callerName,
    callerTitle: s.callerTitle,
    callee: 'staff' as const,
    calleeUserId: s.calleeUserId,
    offer: null as SdpPayload | null,
    answer: null as SdpPayload | null,
    ice: [] as IcePayload[],
    role,
    updatedAt: s.updatedAt,
    kind: 'peer' as const,
  };
}

function viewFor(s: PeerCallSession, userId: string) {
  const isCaller = s.callerUserId === userId;
  const isCallee = s.calleeUserId === userId;
  if (!isCaller && !isCallee) return idleView();
  if (s.status === 'ended') return endedView(s, isCaller ? 'caller' : 'callee');
  const role = isCaller ? 'caller' : 'callee';
  const ice = isCaller ? [...s.iceCallee] : [...s.iceCaller];
  return {
    status: s.status,
    ticketId: s.callId,
    ticketNumber: 'Team call',
    title: isCallee ? s.callerName : s.calleeName,
    caller: 'staff' as const,
    callerUserId: s.callerUserId,
    callerName: s.callerName,
    callerTitle: s.callerTitle,
    callee: 'staff' as const,
    calleeUserId: s.calleeUserId,
    offer: s.offer,
    answer: s.answer,
    ice,
    role: role as 'caller' | 'callee',
    updatedAt: s.updatedAt,
    kind: 'peer' as const,
  };
}

function touch(s: PeerCallSession, userId: string) {
  const now = Date.now();
  if (s.callerUserId === userId) s.callerSeenAt = now;
  else if (s.calleeUserId === userId) s.calleeSeenAt = now;
  else return;
  s.updatedAt = now;
  store.set(s.callId, s);
}

export function getPeerCall(callId: string, userId: string) {
  const s = prune(callId);
  if (!s) return idleView();
  return viewFor(s, userId);
}

export function heartbeatPeerCall(callId: string, userId: string) {
  const s = prune(callId);
  if (!s || (s.status !== 'ringing' && s.status !== 'active')) return idleView();
  touch(s, userId);
  return viewFor(s, userId);
}

export function invitePeerCall(opts: {
  callerUserId: string;
  callerName: string;
  callerTitle?: string | null;
  calleeUserId: string;
  calleeName: string;
  offer: SdpPayload;
}) {
  if (opts.callerUserId === opts.calleeUserId) {
    throw new Error('Cannot call yourself');
  }
  // Drop any active call involving either party.
  for (const id of [...store.keys()]) {
    const s = prune(id);
    if (!s) continue;
    if (s.status !== 'ringing' && s.status !== 'active') continue;
    if (
      s.callerUserId === opts.callerUserId ||
      s.calleeUserId === opts.callerUserId ||
      s.callerUserId === opts.calleeUserId ||
      s.calleeUserId === opts.calleeUserId
    ) {
      markEnded(s);
      store.delete(id);
    }
  }
  const now = Date.now();
  const callId = `peer_${opts.callerUserId}_${opts.calleeUserId}_${now}`;
  const session: PeerCallSession = {
    callId,
    status: 'ringing',
    callerUserId: opts.callerUserId,
    callerName: opts.callerName,
    callerTitle: opts.callerTitle?.trim() || null,
    calleeUserId: opts.calleeUserId,
    calleeName: opts.calleeName,
    offer: opts.offer,
    answer: null,
    iceCaller: [],
    iceCallee: [],
    callerSeenAt: now,
    calleeSeenAt: now,
    updatedAt: now,
    endedAt: null,
  };
  store.set(callId, session);
  return viewFor(session, opts.callerUserId);
}

export function acceptPeerCall(callId: string, userId: string, answer: SdpPayload) {
  const s = prune(callId);
  if (!s || s.status !== 'ringing' || !s.offer) {
    throw new Error('No incoming call to accept');
  }
  if (s.calleeUserId !== userId) throw new Error('Not the callee for this call');
  s.answer = answer;
  s.status = 'active';
  s.updatedAt = Date.now();
  s.calleeSeenAt = s.updatedAt;
  store.set(callId, s);
  return viewFor(s, userId);
}

export function addPeerCallIce(callId: string, userId: string, ice: IcePayload) {
  const s = prune(callId);
  if (!s || (s.status !== 'ringing' && s.status !== 'active')) return;
  if (!ice?.candidate) return;
  if (s.callerUserId === userId) s.iceCaller.push(ice);
  else if (s.calleeUserId === userId) s.iceCallee.push(ice);
  else return;
  touch(s, userId);
}

export function endPeerCall(callId: string, userId?: string) {
  const s = prune(callId);
  if (!s) return idleView();
  if (userId && s.callerUserId !== userId && s.calleeUserId !== userId) {
    return idleView();
  }
  if (s.status === 'ended') return endedView(s);
  markEnded(s);
  return endedView(s, userId ? (s.callerUserId === userId ? 'caller' : 'callee') : null);
}

export function listIncomingPeerCalls(userId: string) {
  const out: ReturnType<typeof getPeerCall>[] = [];
  for (const callId of [...store.keys()]) {
    const s = prune(callId);
    if (!s || s.status !== 'ringing') continue;
    if (s.calleeUserId !== userId) continue;
    touch(s, userId);
    out.push(viewFor(s, userId));
  }
  return out;
}

export function getActivePeerCallForUser(userId: string) {
  for (const callId of [...store.keys()]) {
    const s = prune(callId);
    if (!s) continue;
    if (s.status !== 'ringing' && s.status !== 'active') continue;
    if (s.callerUserId === userId || s.calleeUserId === userId) {
      return viewFor(s, userId);
    }
  }
  return null;
}
