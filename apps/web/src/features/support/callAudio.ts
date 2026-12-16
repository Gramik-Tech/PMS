/** Shared helpers for ticket WebRTC audio + ringtone (no third-party). */

let sharedUnlockCtx: AudioContext | null = null;
let remoteGraph: {
  ctx: AudioContext;
  source: MediaStreamAudioSourceNode;
  streamId: string;
} | null = null;

function getAudioContextCtor(): (typeof AudioContext) | null {
  return window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext || null;
}

function ensureRemoteGraph(stream: MediaStream) {
  const Ctx = getAudioContextCtor();
  if (!Ctx) return;
  try {
    const ctx = sharedUnlockCtx && sharedUnlockCtx.state !== 'closed' ? sharedUnlockCtx : new Ctx();
    sharedUnlockCtx = ctx;
    if (ctx.state === 'suspended') void ctx.resume();
    if (remoteGraph && remoteGraph.streamId === stream.id && remoteGraph.ctx === ctx) return;
    try {
      remoteGraph?.source.disconnect();
    } catch {
      /* ignore */
    }
    const source = ctx.createMediaStreamSource(stream);
    source.connect(ctx.destination);
    remoteGraph = { ctx, source, streamId: stream.id };
  } catch {
    /* ignore */
  }
}

export function attachRemoteAudio(
  el: HTMLAudioElement | null | undefined,
  trackOrStream: MediaStreamTrack | MediaStream,
) {
  if (!el) return;
  const stream =
    trackOrStream instanceof MediaStream
      ? trackOrStream
      : new MediaStream([trackOrStream]);
  stream.getAudioTracks().forEach((t) => {
    t.enabled = true;
  });
  if (el.srcObject !== stream) {
    el.srcObject = stream;
  }
  el.autoplay = true;
  el.setAttribute('playsinline', 'true');
  el.setAttribute('webkit-playsinline', 'true');
  el.muted = false;
  el.volume = 1;
  const tryPlay = () => {
    void el.play().catch(() => {
      // HTMLAudioElement blocked — still push through Web Audio graph.
      ensureRemoteGraph(stream);
    });
  };
  tryPlay();
  // Some browsers need a second kick after track becomes live.
  window.setTimeout(tryPlay, 120);
  window.setTimeout(tryPlay, 500);
  ensureRemoteGraph(stream);
}

/** Unlock autoplay / AudioContext from a user gesture (Pick up / Call). */
export async function unlockAudioPlayback() {
  try {
    const Ctx = getAudioContextCtor();
    if (!Ctx) return null;
    if (!sharedUnlockCtx || sharedUnlockCtx.state === 'closed') {
      sharedUnlockCtx = new Ctx();
    }
    const ctx = sharedUnlockCtx;
    if (ctx.state === 'suspended') await ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.01);
    // Also unlock an HTMLAudioElement path for later MediaStream play().
    try {
      const a = new Audio();
      a.src =
        'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
      a.volume = 0.01;
      await a.play().catch(() => undefined);
      a.pause();
    } catch {
      /* ignore */
    }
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
  let ctx = existing || sharedUnlockCtx || null;
  let timer: number | null = null;
  let stopped = false;

  const kick = async () => {
    if (stopped) return;
    try {
      if (!ctx || ctx.state === 'closed') {
        const Ctx = getAudioContextCtor();
        if (!Ctx) return;
        ctx = new Ctx();
        sharedUnlockCtx = ctx;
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
      // Do not close sharedUnlockCtx — still needed for remote call audio.
    },
  };
}
