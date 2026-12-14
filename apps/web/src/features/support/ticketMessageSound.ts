import {
  armNotificationSoundUnlock,
  playNotificationChime,
} from '../../lib/notificationSound';

type Unreadish = { id: string; unreadCount?: number };
type Commentish = { id: string; isStaff: boolean };

/** Track list unread totals; chime when peer unread rises (after first snapshot). */
export function createUnreadSoundTracker() {
  let primed = false;
  let lastTotal = 0;

  return {
    arm: armNotificationSoundUnlock,
    /** Call after each ticket-list fetch. Skips the ticket currently open. */
    onList(tickets: Unreadish[], openTicketId: string | null | undefined) {
      const total = tickets.reduce((sum, t) => {
        if (openTicketId && t.id === openTicketId) return sum;
        return sum + (t.unreadCount || 0);
      }, 0);
      if (!primed) {
        primed = true;
        lastTotal = total;
        return;
      }
      if (total > lastTotal) playNotificationChime();
      lastTotal = total;
    },
  };
}

/** Track open-thread peer replies; chime when a new peer message appears. */
export function createThreadSoundTracker(opts: { peerIsStaff: boolean }) {
  let ticketId: string | null = null;
  const seen = new Set<string>();

  return {
    arm: armNotificationSoundUnlock,
    /** Reset when opening a different ticket (no chime for history). */
    reset(nextTicketId: string, comments: Commentish[] | undefined) {
      ticketId = nextTicketId;
      seen.clear();
      for (const c of comments || []) seen.add(c.id);
    },
    /** After poll/refresh of the open ticket. */
    onComments(nextTicketId: string, comments: Commentish[] | undefined) {
      if (ticketId !== nextTicketId) {
        this.reset(nextTicketId, comments);
        return;
      }
      let played = false;
      for (const c of comments || []) {
        if (seen.has(c.id)) continue;
        seen.add(c.id);
        const fromPeer = opts.peerIsStaff ? c.isStaff : !c.isStaff;
        if (fromPeer && !played) {
          playNotificationChime();
          played = true;
        }
      }
    },
  };
}
