/** Shared helpers for ticket WebRTC audio + ringtone (no third-party). */

export function attachRemoteAudio(
  el: HTMLAudioElement | null | undefined,
  trackOrStream: MediaStreamTrack | MediaStream,
) {
  if (!el) return;
  const stream =
    trackOrStream instanceof MediaStream
      ? trackOrStream
      : new MediaStream([trackOrStream]);
  el.srcObject = stream;
  el.autoplay = true;
  el.setAttribute('playsinline', 'true');
  el.muted = false;
  el.volume = 1;
  const tryPlay = () => {
    void el.play().catch(() => undefined);
  };
  tryPlay();
  // Some browsers need a second kick after track becomes live.
  window.setTimeout(tryPlay, 120);
  window.setTimeout(tryPlay, 500);
}

/** Unlock autoplay / AudioContext from a user gesture (Pick up / Call). */
export async function unlockAudioPlayback() {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return null;
    const ctx: AudioContext = new Ctx();
    if (ctx.state === 'suspended') await ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.01);
    return ctx;
  } catch {
    return null;
  }
}

function beep(
  ctx: AudioContext,
  freq: number,
  start: number,
  dur: number,
  volume = 0.22,
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

/** Classic double-ring pattern (louder). */
export function playRingtoneBurst(ctx: AudioContext) {
  const t = ctx.currentTime;
  beep(ctx, 880, t, 0.2, 0.28);
  beep(ctx, 988, t + 0.22, 0.2, 0.28);
  beep(ctx, 880, t + 0.55, 0.2, 0.22);
  beep(ctx, 988, t + 0.77, 0.2, 0.22);
  try {
    if (navigator.vibrate) navigator.vibrate([180, 80, 180]);
  } catch {
    /* ignore */
  }
}

export type RingtoneHandle = {
  stop: () => void;
};

export function startRingtoneLoop(existing?: AudioContext | null): RingtoneHandle {
  let ctx = existing || null;
  let timer: number | null = null;
  let stopped = false;

  const kick = async () => {
    if (stopped) return;
    try {
      if (!ctx) {
        const Ctx = window.AudioContext || (window as any).webkitAudioContext;
        if (!Ctx) return;
        ctx = new Ctx();
      }
      if (ctx.state === 'suspended') await ctx.resume();
      playRingtoneBurst(ctx);
    } catch {
      /* autoplay blocked until gesture */
    }
  };

  void kick();
  timer = window.setInterval(() => void kick(), 1800);

  return {
    stop: () => {
      stopped = true;
      if (timer) window.clearInterval(timer);
      timer = null;
      try {
        void ctx?.close();
      } catch {
        /* ignore */
      }
    },
  };
}
