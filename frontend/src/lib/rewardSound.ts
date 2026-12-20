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

// Frecuencia de una nota a partir de su número MIDI (60 = Do central).
function midi(note: number) {
  return 440 * 2 ** ((note - 69) / 12);
}

type ToneOptions = {
  at: number;
  frequency: number;
  endFrequency?: number;
  duration: number;
  volume: number;
  type?: OscillatorType;
  attack?: number;
  // Filtro pasa bajos para suavizar ondas brillantes (sierra = trompeta).
  lowpass?: number;
  vibrato?: boolean;
};

// Nota con envolvente (ataque y caída), barrido de tono, filtro y vibrato opcionales.
function tone(ctx: AudioContext, output: AudioNode, options: ToneOptions) {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  const attack = options.attack ?? 0.008;
  oscillator.type = options.type ?? 'sine';
  oscillator.frequency.setValueAtTime(options.frequency, options.at);

  if (options.endFrequency) {
    oscillator.frequency.exponentialRampToValueAtTime(options.endFrequency, options.at + options.duration);
  }

  if (options.vibrato) {
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = 6;
    depth.gain.setValueAtTime(0, options.at);
    depth.gain.linearRampToValueAtTime(options.frequency * 0.012, options.at + 0.25);
    lfo.connect(depth).connect(oscillator.frequency);
    lfo.start(options.at);
    lfo.stop(options.at + options.duration + 0.05);
  }

  gain.gain.setValueAtTime(0.0001, options.at);
  gain.gain.exponentialRampToValueAtTime(options.volume, options.at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, options.at + options.duration);

  let chain: AudioNode = oscillator;

  if (options.lowpass) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = options.lowpass;
    chain.connect(filter);
    chain = filter;
  }

  chain.connect(gain).connect(output);
  oscillator.start(options.at);
  oscillator.stop(options.at + options.duration + 0.05);
}

// Campanita: fundamental más armónicos que se apagan rápido.
function bell(ctx: AudioContext, output: AudioNode, at: number, frequency: number, volume: number, duration = 0.6) {
  tone(ctx, output, { at, frequency, duration, volume, type: 'sine' });
  tone(ctx, output, { at, frequency: frequency * 2.01, duration: duration * 0.6, volume: volume * 0.45, type: 'sine' });
  tone(ctx, output, { at, frequency: frequency * 3.02, duration: duration * 0.35, volume: volume * 0.2, type: 'sine' });
}

// "Pop" de cotillón: ráfaga corta de ruido filtrado.
function pop(ctx: AudioContext, output: AudioNode, at: number, volume: number) {
  const length = Math.floor(ctx.sampleRate * 0.25);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  for (let index = 0; index < length; index += 1) {
    data[index] = (Math.random() * 2 - 1) * (1 - index / length) ** 3;
  }

  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = 1800;
  filter.Q.value = 0.8;
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(output);
  source.start(at);
}

function master(ctx: AudioContext, volume = 0.6) {
  const gain = ctx.createGain();
  gain.gain.value = volume;
  gain.connect(ctx.destination);
  return gain;
}

export type RewardSound = { stop: () => void };

// Escala pentatónica mayor (suena alegre en cualquier orden).
const PENTATONIC = [0, 2, 4, 7, 9];

// Notitas de cajita musical mientras giran los rodillos y una campana al frenar cada uno.
export function playReelsSound(stopTimesMs: number[]): RewardSound {
  const ctx = ready();

  if (!ctx) {
    return { stop: () => undefined };
  }

  const output = master(ctx, 0.75);
  const start = ctx.currentTime + 0.05;
  const last = Math.max(...stopTimesMs) / 1000;
  let elapsed = 0;
  let gap = 0.06;
  let step = 0;

  while (elapsed < last - 0.08) {
    const octave = Math.floor(step / PENTATONIC.length) % 2;
    const note = 79 + PENTATONIC[step % PENTATONIC.length] + octave * 12;
    tone(ctx, output, { at: start + elapsed, frequency: midi(note), duration: 0.09, volume: 0.13, type: 'triangle' });
    elapsed += gap;
    gap = Math.min(gap * 1.03, 0.17);
    step += 1;
  }

  // Mi, Sol y Do agudos: cada rodillo que frena suena más arriba.
  const stopNotes = [88, 91, 96];
  stopTimesMs.forEach((ms, index) => {
    bell(ctx, output, start + ms / 1000, midi(stopNotes[index % stopNotes.length]), 0.22, 0.5);
  });

  return { stop: () => output.disconnect() };
}

// Fanfarria de trompetas, acorde mayor, cotillón, destellos y monedas.
export function playWinSound(): RewardSound {
  const ctx = ready();

  if (!ctx) {
    return { stop: () => undefined };
  }

  const output = master(ctx, 0.9);
  const start = ctx.currentTime + 0.03;
  const brass = (at: number, note: number, duration: number, volume: number) => {
    tone(ctx, output, { at, frequency: midi(note), duration, volume, type: 'sawtooth', attack: 0.03, lowpass: 2600, vibrato: duration > 0.4 });
    tone(ctx, output, { at, frequency: midi(note) * 1.004, duration, volume: volume * 0.6, type: 'square', attack: 0.03, lowpass: 1800 });
  };

  // "Ta-ta-ta-taaa": Sol, Do, Mi, Sol rápidos y un Do agudo largo.
  const melody: Array<[number, number, number]> = [
    [0, 67, 0.12],
    [0.12, 72, 0.12],
    [0.24, 76, 0.12],
    [0.36, 79, 0.2],
    [0.58, 76, 0.1],
    [0.7, 84, 0.95]
  ];
  melody.forEach(([offset, note, duration]) => brass(start + offset, note, duration, 0.12));

  // Acorde de Do mayor bajo la nota final, con bombo grave.
  [60, 64, 67, 72].forEach((note) => brass(start + 0.7, note, 0.95, 0.05));
  tone(ctx, output, { at: start + 0.7, frequency: midi(36), endFrequency: midi(31), duration: 0.5, volume: 0.35, type: 'sine' });

  // Cotillón.
  [0.72, 0.86, 1.0].forEach((offset) => pop(ctx, output, start + offset, 0.5));

  // Destellos subiendo.
  for (let index = 0; index < 12; index += 1) {
    const note = 84 + PENTATONIC[index % PENTATONIC.length] + Math.floor(index / PENTATONIC.length) * 12;
    bell(ctx, output, start + 0.9 + index * 0.045, midi(note), 0.06, 0.4);
  }

  // Monedas.
  for (let index = 0; index < 16; index += 1) {
    const at = start + 1.5 + index * 0.08 + (index % 3) * 0.02;
    const frequency = 2400 + ((index * 389) % 1600);
    tone(ctx, output, { at, frequency, endFrequency: frequency * 1.3, duration: 0.08, volume: 0.07, type: 'sine' });
    tone(ctx, output, { at: at + 0.03, frequency: frequency * 1.5, duration: 0.07, volume: 0.04, type: 'sine' });
  }

  return { stop: () => output.disconnect() };
}
