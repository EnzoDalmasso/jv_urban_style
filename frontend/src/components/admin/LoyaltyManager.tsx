import { ChevronDown, ChevronRight, Minus, Plus, Save, Stamp } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { fetchAdminLoyalty, updateAdminLoyalty } from '../../lib/api';
import type { LoyaltyConfig } from '../../types';

type LoyaltyManagerProps = {
  pin: string;
};

export function LoyaltyManager({ pin }: LoyaltyManagerProps) {
  const [open, setOpen] = useState(false);
  const [config, setConfig] = useState<LoyaltyConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open || config !== null) {
      return;
    }

    fetchAdminLoyalty(pin)
      .then((response) => setConfig(response.loyalty))
      .catch((err: Error) => setError(err.message));
  }, [open, config, pin]);

  function update(partial: Partial<LoyaltyConfig>) {
    setConfig((current) => current ? { ...current, ...partial } : current);
    setNotice(null);
  }

  function updateReward(index: number, partial: { stamp?: number; label?: string }) {
    if (!config) {
      return;
    }

    update({ rewards: config.rewards.map((reward, i) => i === index ? { ...reward, ...partial } : reward) });
  }

  function addReward() {
    if (!config) {
      return;
    }

    const used = new Set(config.rewards.map((reward) => reward.stamp));
    const free = Array.from({ length: config.stamps }, (_, i) => config.stamps - i).find((stamp) => !used.has(stamp));
    update({ rewards: [...config.rewards, { stamp: free ?? config.stamps, label: '' }] });
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!config) {
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      const { loyalty } = await updateAdminLoyalty(pin, {
        ...config,
        rewards: config.rewards.map((reward) => ({ stamp: Number(reward.stamp), label: reward.label.trim() }))
      });
      setConfig(loyalty);
      setNotice('Tarjeta guardada. Ya se ve así en la web.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la tarjeta.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="admin-panel wide loyalty-manager">
      <div className="panel-heading collapsible-heading">
        <button className="panel-toggle-button" type="button" onClick={() => setOpen((current) => !current)} aria-expanded={open}>
          <div>
            <p className="eyebrow">Clientes</p>
            <h2>Tarjeta de fidelidad</h2>
          </div>
          {open ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
        </button>
        <Stamp aria-hidden="true" />
      </div>

      {open && (
        <div className="loyalty-manager-body">
          {config === null && !error && <p className="muted">Cargando tarjeta…</p>}

          {config && (
            <form className="loyalty-manager-form" onSubmit={handleSave}>
              <p className="muted">
                Cada turno que marcás como <strong>Vino</strong> le suma un sello al cliente. Los clientes consultan
                su tarjeta en la web con su nombre y apellido.
              </p>

              <div className="loyalty-manager-settings">
                <label className="checkbox-row">
                  <input type="checkbox" checked={config.enabled} onChange={(event) => update({ enabled: event.target.checked })} />
                  Mostrar la tarjeta en la web
                </label>
                <label>
                  Cantidad de sellos
                  <input
                    type="number"
                    min={2}
                    max={30}
                    value={config.stamps}
                    onChange={(event) => update({ stamps: Number(event.target.value) })}
                  />
                </label>
              </div>

              <div className="loyalty-rewards">
                <h3>Premios</h3>
                {config.rewards.length === 0 && <p className="muted">Sin premios. Agregá al menos uno.</p>}
                {config.rewards.map((reward, index) => (
                  <div className="loyalty-reward-row" key={index}>
                    <label>
                      Sello
                      <input
                        type="number"
                        min={1}
                        max={config.stamps}
                        value={reward.stamp}
                        onChange={(event) => updateReward(index, { stamp: Number(event.target.value) })}
                      />
                    </label>
                    <label>
                      Premio
                      <input
                        value={reward.label}
                        maxLength={24}
                        placeholder="Ej: 50% OFF"
                        required
                        onChange={(event) => updateReward(index, { label: event.target.value })}
                      />
                    </label>
                    <button
                      className="icon-button danger"
                      type="button"
                      onClick={() => update({ rewards: config.rewards.filter((_, i) => i !== index) })}
                      aria-label="Quitar premio"
                      title="Quitar premio"
                    >
                      <Minus aria-hidden="true" />
                    </button>
                  </div>
                ))}
                <button className="secondary-button" type="button" onClick={addReward} disabled={config.rewards.length >= 10}>
                  <Plus aria-hidden="true" />
                  Agregar premio
                </button>
              </div>

              <div className="loyalty-preview" aria-label="Vista previa de la tarjeta">
                {Array.from({ length: Math.min(Math.max(config.stamps, 0), 30) }, (_, index) => {
                  const number = index + 1;
                  const reward = config.rewards.find((item) => Number(item.stamp) === number);

                  return (
                    <span key={number} className={reward ? 'loyalty-preview-cell is-reward' : 'loyalty-preview-cell'}>
                      <strong>{number}</strong>
                      {reward?.label && <small>{reward.label}</small>}
                    </span>
                  );
                })}
              </div>

              {notice && <p className="success-text" role="status">{notice}</p>}
              {error && <p className="error-text" role="alert">{error}</p>}

              <button className="primary-cta form-cta" type="submit" disabled={saving}>
                <Save aria-hidden="true" />
                {saving ? 'Guardando…' : 'Guardar tarjeta'}
              </button>
            </form>
          )}

          {config === null && error && <p className="error-text" role="alert">{error}</p>}
        </div>
      )}
    </section>
  );
}
