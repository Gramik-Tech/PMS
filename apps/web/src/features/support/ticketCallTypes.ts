export type TicketCallParty = 'guest' | 'staff';

export type TicketCallState = {
  status: 'idle' | 'ringing' | 'active' | 'ended';
  ticketId?: string | null;
  ticketNumber?: string | null;
  title?: string | null;
  caller: TicketCallParty | null;
  callerUserId?: string | null;
  callerName: string | null;
  callerTitle?: string | null;
  callee?: TicketCallParty | null;
  calleeUserId?: string | null;
  offer: { type: string; sdp: string } | null;
  answer: { type: string; sdp: string } | null;
  ice: Array<{
    candidate: string;
    sdpMid?: string | null;
    sdpMLineIndex?: number | null;
  }>;
  role?: 'caller' | 'callee' | null;
  updatedAt: number;
  /** ticket guest call vs staff↔staff (Employees list). */
  kind?: 'ticket' | 'peer';
};

export type TicketCallSignal = {
  action: 'invite' | 'accept' | 'reject' | 'hangup' | 'ice' | 'heartbeat';
  sdp?: { type: string; sdp: string };
  ice?: {
    candidate: string;
    sdpMid?: string | null;
    sdpMLineIndex?: number | null;
  };
  callId?: string;
  calleeUserId?: string;
};
