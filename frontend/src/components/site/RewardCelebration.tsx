import { Crown, Gift, Scissors, Sparkles, Star, Volume2, VolumeX } from 'lucide-react';
import { type CSSProperties, type ComponentType, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { playReelsSound, playWinSound, type RewardSound } from '../../lib/rewardSound';
import type { LoyaltyStampInfo } from '../../types';

type RewardCelebrationProps = {
  loyalty: LoyaltyStampInfo & { reward: string };
  onClose: () => void;
};

type Symbol = { id: string; Icon: ComponentType<{ 'aria-hidden'?: boolean | 'true' }> };

const SYMBOLS: Symbol[] = [
  { id: 'scissors', Icon: Scissors },
  { id: 'star', Icon: Star },
  { id: 'gift', Icon: Gift },
  { id: 'sparkles', Icon: Sparkles },
  { id: 'crown', Icon: Crown }
];

const REEL_LENGTH = 16;
// Cada rodillo frena un poco después del anterior, como en una tragamonedas.
const REEL_DURATIONS_MS = [1500, 2000, 2500];
const WIN_DELAY_MS = REEL_DURATIONS_MS[REEL_DURATIONS_MS.length - 1] + 150;

// Tira de símbolos al azar que siempre termina en la corona (el premio).
function buildReel(seed: number) {
  const strip = Array.from({ length: REEL_LENGTH - 1 }, (_, index) => SYMBOLS[(index * 3 + seed * 2 + index * seed) % (SYMBOLS.length - 1)]);
  return [...strip, SYMBOLS[SYMBOLS.length - 1]];
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

// Celebración tipo tragamonedas cuando el corte reservado tiene premio en la tarjeta.
export function RewardCelebration({ loyalty, onClose }: RewardCelebrationProps) {
  const reducedMotion = useMemo(prefersReducedMotion, []);
  // Con "reducir movimiento" (común en Windows con los efectos de animación apagados)
  // la celebración se ve igual; solo se omite la lluvia de monedas.
  const [won, setWon] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const reels = useMemo(() => [buildReel(1), buildReel(2), buildReel(3)], []);
  const coins = useMemo(() => Array.from({ length: 28 }, (_, index) => ({
    left: (index * 37) % 100,
    delay: (index % 9) * 0.12,
    duration: 1.8 + ((index * 7) % 10) / 10,
    size: 14 + ((index * 5) % 12),
    drift: ((index * 13) % 60) - 30
  })), []);
  const isFree = /gratis/i.test(loyalty.reward);
  const [muted, setMuted] = useState(() => window.localStorage.getItem('reward_muted') === '1');
  const sounds = useRef<RewardSound[]>([]);

  function stopSounds() {
    sounds.current.forEach((sound) => sound.stop());
    sounds.current = [];
  }

  function toggleMuted() {
    setMuted((value) => {
      window.localStorage.setItem('reward_muted', value ? '0' : '1');
      if (!value) {
        stopSounds();
      }
      return !value;
    });
  }

  // Rodillos al abrir; la fanfarria suena cuando frena el último.
  useEffect(() => {
    if (muted) {
      return;
    }

    sounds.current.push(playReelsSound(REEL_DURATIONS_MS));
    return stopSounds;
    // Solo al abrir: silenciar corta el sonido, pero no lo vuelve a arrancar.
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setWon(true);
      navigator.vibrate?.([60, 40, 140]);

      if (window.localStorage.getItem('reward_muted') !== '1') {
        sounds.current.push(playWinSound());
      }
    }, WIN_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (won) {
      closeRef.current?.focus();
    }
  }, [won]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  // Portal al body: así ninguna sección con transform o z-index propio queda por encima.
  return createPortal(
    <div className="reward-overlay" role="dialog" aria-modal="true" aria-labelledby="reward-title">
      {won && !reducedMotion && (
        <div className="reward-coins" aria-hidden="true">
          {coins.map((coin, index) => (
            <span
              key={index}
              className="reward-coin"
              style={{
                left: `${coin.left}%`,
                width: coin.size,
                height: coin.size,
                animationDelay: `${coin.delay}s`,
                animationDuration: `${coin.duration}s`,
                '--coin-drift': `${coin.drift}px`
              } as CSSProperties}
            />
          ))}
        </div>
      )}

      <div className={won ? 'reward-card is-won' : 'reward-card'}>
        <button
          className="reward-mute"
          type="button"
          onClick={toggleMuted}
          aria-label={muted ? 'Activar sonido' : 'Silenciar'}
          aria-pressed={muted}
        >
          {muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
        </button>
        <p className="reward-eyebrow">Tarjeta de fidelidad</p>

        <div className="reward-machine" aria-hidden="true">
          {reels.map((reel, reelIndex) => (
            <div className="reward-reel" key={reelIndex}>
              <div
                className="reward-strip"
                style={{
                  '--reel-steps': REEL_LENGTH - 1,
                  animationDuration: `${REEL_DURATIONS_MS[reelIndex]}ms`
                } as CSSProperties}
              >
                {reel.map(({ id, Icon }, index) => (
                  <span className={`reward-symbol is-${id}`} key={index}>
                    <Icon aria-hidden="true" />
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="reward-result" aria-live="polite">
          {won ? (
            <>
              <h2 id="reward-title">{isFree ? '¡Tu corte es gratis!' : '¡Ganaste!'}</h2>
              <p className="reward-prize">{loyalty.reward}</p>
              <p className="reward-detail">
                Este corte completa el sello {loyalty.stamp} de {loyalty.stamps} de tu tarjeta.
                {isFree ? ' No pagás este corte.' : ' El descuento se aplica cuando venís a cortarte.'}
              </p>
            </>
          ) : (
            <h2 id="reward-title" className="reward-spinning">Girando…</h2>
          )}
        </div>

        <button ref={closeRef} className="reward-close" type="button" onClick={onClose} disabled={!won}>
          {won ? '¡Genial!' : 'Un segundo…'}
        </button>
      </div>
    </div>,
    document.body
  );
}
