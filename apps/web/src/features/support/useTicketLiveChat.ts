import { useEffect, useRef } from 'react';

type Options = {
  enabled: boolean;
  ticketId: string | null | undefined;
  pollMs?: number;
  onPoll: () => Promise<void> | void;
  onTyping: (typing: boolean) => Promise<void> | void;
  replyText: string;
};

/** Poll open ticket for new messages + publish typing heartbeat. */
export function useTicketLiveChat({
  enabled,
  ticketId,
  pollMs = 2000,
  onPoll,
  onTyping,
  replyText,
}: Options) {
  const onPollRef = useRef(onPoll);
  const onTypingRef = useRef(onTyping);
  onPollRef.current = onPoll;
  onTypingRef.current = onTyping;
  const lastTypedRef = useRef(false);
  const typingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled || !ticketId) return;
    let cancelled = false;
    const tick = async () => {
      if (cancelled || document.visibilityState === 'hidden') return;
      try {
        await onPollRef.current();
      } catch {
        /* ignore poll errors */
      }
    };
    void tick();
    const id = window.setInterval(() => void tick(), pollMs);
    const onVis = () => {
      if (document.visibilityState === 'visible') void tick();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [enabled, ticketId, pollMs]);

  useEffect(() => {
    if (!enabled || !ticketId) return;
    const typing = replyText.trim().length > 0;
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);

    if (typing) {
      if (!lastTypedRef.current) {
        lastTypedRef.current = true;
        void onTypingRef.current(true);
      } else {
        // refresh TTL while still typing
        typingTimerRef.current = window.setTimeout(() => {
          void onTypingRef.current(true);
        }, 1200);
      }
    } else if (lastTypedRef.current) {
      lastTypedRef.current = false;
      void onTypingRef.current(false);
    }

    return () => {
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    };
  }, [enabled, ticketId, replyText]);

  useEffect(() => {
    return () => {
      if (lastTypedRef.current && ticketId) {
        lastTypedRef.current = false;
        void onTypingRef.current(false);
      }
    };
  }, [ticketId]);
}
