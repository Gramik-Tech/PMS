export type TicketCallParty = 'guest' | 'staff';

export type TicketCallState = {
  status: 'idle' | 'ringing' | 'active' | 'ended';
  caller: TicketCallParty | null;
  callerName: string | null;
  offer: { type: string; sdp: string } | null;
  answer: { type: string; sdp: string } | null;
  ice: Array<{
    candidate: string;
    sdpMid?: string | null;
    sdpMLineIndex?: number | null;
  }>;
  updatedAt: number;
};

export type TicketCallSignal = {
  action: 'invite' | 'accept' | 'reject' | 'hangup' | 'ice';
  sdp?: { type: string; sdp: string };
  ice?: {
    candidate: string;
    sdpMid?: string | null;
    sdpMLineIndex?: number | null;
  };
};
