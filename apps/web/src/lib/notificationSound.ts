/** WhatsApp-style notification chime from `/notification-chime.wav`. */

const CHIME_SRC = '/notification-chime.wav';

let unlocked = false;
let primedEl: HTMLAudioElement | null = null;

function makeAudio(): HTMLAudioElement {
  const el = new Audio(CHIME_SRC);
  el.preload = 'auto';
  el.volume = 1;
  return el;
}

function getPrimed(): HTMLAudioElement {
  if (!primedEl) primedEl = makeAudio();
  return primedEl;
}

/**
 * Call from a user gesture so later auto-notifications can play sound
 * (browsers block audio until interaction).
 */
export async function unlockNotificationSound() {
  try {
    const el = getPrimed();
    // Silent prime unlocks autoplay for this element / origin session.
    el.muted = true;
    el.currentTime = 0;
    await el.play();
    el.pause();
    el.currentTime = 0;
    el.muted = false;
    unlocked = true;
  } catch {
    unlocked = false;
  }
}

/** Play the notification sound (no-ops if still locked by the browser). */
export function playNotificationChime() {
  try {
    if (!unlocked) {
      // Best-effort: some browsers allow after any prior gesture on the page.
      void unlockNotificationSound().then(() => {
        if (unlocked) playUnlocked();
      });
      return;
    }
    playUnlocked();
  } catch {
    /* ignore */
  }
}

function playUnlocked() {
  try {
    // Fresh element each time so overlapping notifs still chirp.
    const el = makeAudio();
    el.currentTime = 0;
    void el.play().catch(() => {
      // Retry via primed element after re-unlock.
      void unlockNotificationSound().then(() => {
        const again = getPrimed();
        again.muted = false;
        again.currentTime = 0;
        void again.play().catch(() => undefined);
      });
    });
  } catch {
    /* ignore */
  }
}

/** Unlock on first pointer/keyboard activity (once). */
export function armNotificationSoundUnlock() {
  if (typeof window === 'undefined') return;
  // Warm cache early.
  try {
    getPrimed();
  } catch {
    /* ignore */
  }
  const unlock = () => {
    void unlockNotificationSound();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
}
