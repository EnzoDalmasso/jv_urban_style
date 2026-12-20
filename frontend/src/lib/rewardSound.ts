// Sonidos de la celebración de premio, generados con Web Audio (sin archivos).
// Los navegadores solo permiten audio después de un toque del usuario: por eso
// unlockRewardAudio() se llama al tocar "Confirmar turno", antes de esperar al backend.

type AudioContextConstructor = typeof AudioContext;

let context: AudioContext | null = null;

function getContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }

  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext ?? null;
}

export function unlockRewardAudio() {
  try {
    const Constructor = getContextConstructor();

    if (!Constructor) {
      return;
    }

    context ??= new Constructor();

    if (context.state === 'suspended') {
      void context.resume();
    }
  } catch {
    context = null;
  }
}

function ready() {
  return context && context.state !== 'closed' ? context : null;
}

// Nota corta con envolvente (ataque rápido y caída), opcionalmente con barrido de tono.
function tone(ctx: AudioContext, output: AudioNode, options: {
  at: number;
  frequency: number;
  endFrequency?: number;
  duration: number;
  volume: number;
  type?: OscillatorType;
}) {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = options.type ?? 'sine';
  oscillator.frequency.setValueAtTime(options.frequency, options.at);

  if (options.endFrequency) {
    oscillator.frequency.exponentialRampToValueAtTime(options.endFrequency, options.at + options.duration);
  }

  gain.gain.setValueAtTime(0.0001, options.at);
  gain.gain.exponentialRampToValueAtTime(options.volume, options.at + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, options.at + options.duration);
  oscillator.connect(gain).connect(output);
  oscillator.start(options.at);
  oscillator.stop(options.at + options.duration + 0.02);
}

function master(ctx: AudioContext) {
  const gain = ctx.createGain();
  gain.gain.value = 0.55;
  gain.connect(ctx.destination);
  return gain;
}

export type RewardSound = { stop: () => void };

// Tic-tic de los rodillos (cada vez más lento) y un "clac" cuando frena cada uno.
export function playReelsSound(stopTimesMs: number[]): RewardSound {
  const ctx = ready();

  if (!ctx) {
    return { stop: () => undefined };
  }

  const output = master(ctx);
  const start = ctx.currentTime + 0.05;
  const last = Math.max(...stopTimesMs) / 1000;
  let elapsed = 0;
  let gap = 0.045;

  while (elapsed < last - 0.05) {
    tone(ctx, output, { at: start + elapsed, frequency: 1800, endFrequency: 900, duration: 0.03, volume: 0.12, type: 'square' });
    elapsed += gap;
    gap = Math.min(gap * 1.035, 0.16);
  }

  stopTimesMs.forEach((ms) => {
    const at = start + ms / 1000;
    tone(ctx, output, { at, frequency: 220, endFrequency: 90, duration: 0.12, volume: 0.35, type: 'triangle' });
    tone(ctx, output, { at, frequency: 1400, duration: 0.05, volume: 0.12, type: 'square' });
  });

  return { stop: () => output.disconnect() };
}

// Fanfarria ascendente y tintineo de monedas al ganar.
export function playWinSound(): RewardSound {
  const ctx = ready();

  if (!ctx) {
    return { stop: () => undefined };
  }

  const output = master(ctx);
  const start = ctx.currentTime + 0.02;
  const fanfare = [523.25, 659.25, 783.99, 1046.5];

  fanfare.forEach((frequency, index) => {
    const at = start + index * 0.11;
    const duration = index === fanfare.length - 1 ? 0.7 : 0.16;
    tone(ctx, output, { at, frequency, duration, volume: 0.28, type: 'triangle' });
    tone(ctx, output, { at, frequency: frequency * 2, duration, volume: 0.08, type: 'sine' });
  });

  for (let index = 0; index < 14; index += 1) {
    const at = start + 0.45 + index * 0.07 + (index % 3) * 0.015;
    const frequency = 2200 + ((index * 389) % 1400);
    tone(ctx, output, { at, frequency, endFrequency: frequency * 1.25, duration: 0.09, volume: 0.1, type: 'sine' });
  }

  return { stop: () => output.disconnect() };
}
