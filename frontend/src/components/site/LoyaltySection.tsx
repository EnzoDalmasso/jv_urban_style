import { Check, Loader2, Scissors } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { fetchLoyaltyCard, fetchLoyaltyConfig } from '../../lib/api';
import type { LoyaltyCard, LoyaltyConfig } from '../../types';

function describeProgress(card: LoyaltyCard) {
  if (card.visits === 0) {
    return 'Todavía no tenés sellos. Se suman con cada corte que hagas en el local.';
  }

  const reached = card.rewards.find((reward) => reward.stamp === card.stamped);

  if (reached) {
    return `Llegaste al sello ${reached.stamp}: te corresponde ${reached.label}. Avisale al barbero en tu próximo turno.`;
  }

  const next = card.rewards.find((reward) => reward.stamp > card.stamped);

  if (next) {
    const missing = next.stamp - card.stamped;
    return `Tenés ${card.stamped} de ${card.stamps} sellos. Te ${missing === 1 ? 'falta 1' : `faltan ${missing}`} para ${next.label}.`;
  }

  return `Tenés ${card.stamped} de ${card.stamps} sellos.`;
}

export function LoyaltySection() {
  const [config, setConfig] = useState<LoyaltyConfig | null>(null);
  const [card, setCard] = useState<LoyaltyCard | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchLoyaltyConfig()
      .then((response) => setConfig(response.loyalty))
      .catch(() => setConfig(null));
  }, []);

  if (!config || !config.enabled) {
    return null;
  }

  const shown = card ?? { ...config, visits: 0, stamped: 0 };

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setLoading(true);
    setError(null);

    try {
      const response = await fetchLoyaltyCard(
        String(formData.get('firstName') ?? ''),
        String(formData.get('lastName') ?? '')
      );
      setCard(response.card);
    } catch (err) {
      setCard(null);
      setError(err instanceof Error ? err.message : 'No pudimos consultar tu tarjeta.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="site-section site-loyalty" id="fidelidad" aria-labelledby="fidelidad-title">
      <div className="site-container site-loyalty-grid">
        <header className="site-section-header">
          <h2 id="fidelidad-title">Tarjeta de fidelidad</h2>
          <p>
            Cada corte suma un sello. Ingresá tu nombre y apellido, como los pusiste al reservar, para ver cuántos tenés.
          </p>

          <form className="loyalty-form" onSubmit={handleSubmit}>
            <label>
              Nombre
              <input name="firstName" autoComplete="given-name" required minLength={2} maxLength={60} />
            </label>
            <label>
              Apellido
              <input name="lastName" autoComplete="family-name" required minLength={2} maxLength={60} />
            </label>
            <button className="site-button" type="submit" disabled={loading}>
              {loading ? <Loader2 className="dt-spin" aria-hidden="true" /> : null}
              {loading ? 'Buscando…' : 'Ver mi tarjeta'}
            </button>
          </form>
        </header>

        <div className="loyalty-card">
          <div className="loyalty-card-top">
            <span className="loyalty-card-title">Urban Style</span>
            <Scissors aria-hidden="true" />
          </div>

          <ol className="loyalty-stamps" aria-label={`${shown.stamped} de ${shown.stamps} sellos`}>
            {Array.from({ length: shown.stamps }, (_, index) => {
              const number = index + 1;
              const reward = shown.rewards.find((item) => item.stamp === number);
              const stamped = number <= shown.stamped;

              return (
                <li
                  key={number}
                  className={['loyalty-stamp', reward ? 'is-reward' : '', stamped ? 'is-stamped' : ''].filter(Boolean).join(' ')}
                >
                  {stamped ? <Check aria-hidden="true" /> : <span className="loyalty-stamp-number">{number}</span>}
                  {reward && <span className="loyalty-stamp-reward">{reward.label}</span>}
                  <span className="sr-only">{stamped ? `Sello ${number} marcado` : `Sello ${number}`}</span>
                </li>
              );
            })}
          </ol>

          <p className="loyalty-card-status" role="status">
            {error
              ? <span className="site-error">{error}</span>
              : card
                ? describeProgress(card)
                : 'Ingresá tu nombre y apellido para ver tu tarjeta.'}
          </p>
        </div>
      </div>
    </section>
  );
}
