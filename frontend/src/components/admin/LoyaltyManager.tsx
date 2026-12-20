import { ChevronDown, ChevronRight, Loader2, Minus, Plus, Save, Search, Stamp } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { fetchAdminLoyalty, fetchAdminLoyaltyClients, updateAdminLoyalty } from '../../lib/api';
import type { LoyaltyClient, LoyaltyConfig } from '../../types';

type LoyaltyManagerProps = {
  pin: string;
};

const DISCOUNTS = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 75, 80, 90];
const STAMP_OPTIONS = Array.from({ length: 29 }, (_, i) => i + 2);
const FREE_LABEL = 'GRATIS';

// El premio se guarda como texto ("50% OFF", "GRATIS"); en el panel se arma con menús.
type RewardKind = 'discount' | 'free' | 'custom';

function readReward(label: string): { kind: RewardKind; percent: number } {
  const discount = /^(\d{1,2})% OFF$/i.exec(label.trim());

  if (discount) {
    return { kind: 'discount', percent: Number(discount[1]) };
  }

  if (label.trim().toUpperCase() === FREE_LABEL) {
    return { kind: 'free', percent: 50 };
  }

  return { kind: 'custom', percent: 50 };
}

function rewardLabel(kind: RewardKind, percent: number, previous: string) {
  if (kind === 'free') {
    return FREE_LABEL;
  }

  if (kind === 'custom') {
    return previous;
  }

  return `${percent}% OFF`;
}

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleDateString('es-AR') : '';
}

function describeClient(client: LoyaltyClient, config: LoyaltyConfig) {
  const reached = config.rewards.find((reward) => reward.stamp === client.stamped);

  if (reached) {
    return `Le corresponde ${reached.label} (sello ${reached.stamp}).`;
  }

  const next = config.rewards.find((reward) => reward.stamp > client.stamped);

  if (next) {
    const missing = next.stamp - client.stamped;
    return `Le ${missing === 1 ? 'falta 1 corte' : `faltan ${missing} cortes`} para ${next.label}.`;
  }

  return 'Tarjeta en curso.';
}

export function LoyaltyManager({ pin }: LoyaltyManagerProps) {
  const [open, setOpen] = useState(false);
  const [config, setConfig] = useState<LoyaltyConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [clients, setClients] = useState<LoyaltyClient[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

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
    update({ rewards: [...config.rewards, { stamp: free ?? config.stamps, label: '50% OFF' }] });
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
      const { loyalty } = await updateAdminLoyalty(pin, config);
      setConfig(loyalty);
      setNotice('Tarjeta guardada. Ya se ve así en la web.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la tarjeta.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearching(true);
    setSearchError(null);

    try {
      const response = await fetchAdminLoyaltyClients(pin, query.trim());
      setClients(response.clients);
    } catch (err) {
      setClients(null);
      setSearchError(err instanceof Error ? err.message : 'No se pudo buscar.');
    } finally {
      setSearching(false);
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
          {config === null && error && <p className="error-text" role="alert">{error}</p>}

          {config && (
            <>
              <div className="loyalty-lookup">
                <h3>Consultar la tarjeta de un cliente</h3>
                <form className="loyalty-lookup-form" onSubmit={handleSearch}>
                  <label>
                    Nombre o apellido
                    <input
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Ej: Agustín o Dalmasso"
                      minLength={2}
                      maxLength={60}
                      required
                    />
                  </label>
                  <button className="primary-cta" type="submit" disabled={searching}>
                    {searching ? <Loader2 className="gallery-spin" aria-hidden="true" /> : <Search aria-hidden="true" />}
                    Buscar
                  </button>
                </form>

                {searchError && <p className="error-text" role="alert">{searchError}</p>}
                {clients !== null && clients.length === 0 && (
                  <p className="muted">No hay clientes con cortes registrados con ese nombre.</p>
                )}

                {clients !== null && clients.length > 0 && (
                  <ul className="loyalty-clients">
                    {clients.map((client) => (
                      <li className="loyalty-client" key={`${client.firstName}-${client.lastName}`}>
                        <div className="loyalty-client-head">
                          <strong>{client.firstName} {client.lastName}</strong>
                          <span>{client.stamped} de {config.stamps} sellos</span>
                        </div>
                        <div className="loyalty-client-stamps" aria-hidden="true">
                          {Array.from({ length: config.stamps }, (_, index) => {
                            const number = index + 1;
                            const reward = config.rewards.some((item) => item.stamp === number);
                            return (
                              <span
                                key={number}
                                className={[
                                  'loyalty-client-stamp',
                                  number <= client.stamped ? 'is-stamped' : '',
                                  reward ? 'is-reward' : ''
                                ].filter(Boolean).join(' ')}
                              />
                            );
                          })}
                        </div>
                        <small>
                          {describeClient(client, config)} {client.visits} cortes en total
                          {client.lastVisit ? ` · último el ${formatDate(client.lastVisit)}` : ''}.
                        </small>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <form className="loyalty-manager-form" onSubmit={handleSave}>
                <h3>Configurar la tarjeta</h3>
                <p className="muted">
                  Cada turno que marcás como <strong>Vino</strong> le suma un sello al cliente.
                </p>

                <div className="loyalty-manager-settings">
                  <label className="checkbox-row">
                    <input type="checkbox" checked={config.enabled} onChange={(event) => update({ enabled: event.target.checked })} />
                    Mostrar la tarjeta en la web
                  </label>
                  <label>
                    Cantidad de sellos
                    <select value={config.stamps} onChange={(event) => update({ stamps: Number(event.target.value) })}>
                      {STAMP_OPTIONS.map((option) => (
                        <option key={option} value={option}>{option} sellos</option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="loyalty-rewards">
                  <h3>Premios</h3>
                  {config.rewards.length === 0 && <p className="muted">Sin premios. Agregá al menos uno.</p>}
                  {config.rewards.map((reward, index) => {
                    const { kind, percent } = readReward(reward.label);

                    return (
                      <div className="loyalty-reward-row" key={index}>
                        <label>
                          Sello
                          <select value={reward.stamp} onChange={(event) => updateReward(index, { stamp: Number(event.target.value) })}>
                            {Array.from({ length: config.stamps }, (_, i) => i + 1).map((stamp) => (
                              <option key={stamp} value={stamp}>{stamp}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Premio
                          <select
                            value={kind}
                            onChange={(event) => updateReward(index, {
                              label: rewardLabel(event.target.value as RewardKind, percent, reward.label)
                            })}
                          >
                            <option value="discount">Descuento</option>
                            <option value="free">Corte gratis</option>
                            {kind === 'custom' && <option value="custom">{reward.label}</option>}
                          </select>
                        </label>
                        <label>
                          Descuento
                          <select
                            value={kind === 'discount' ? percent : ''}
                            disabled={kind !== 'discount'}
                            onChange={(event) => updateReward(index, { label: `${event.target.value}% OFF` })}
                          >
                            {kind !== 'discount' && <option value="">No aplica</option>}
                            {DISCOUNTS.map((value) => (
                              <option key={value} value={value}>{value}%</option>
                            ))}
                          </select>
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
                    );
                  })}
                  <button className="secondary-button" type="button" onClick={addReward} disabled={config.rewards.length >= 10}>
                    <Plus aria-hidden="true" />
                    Agregar premio
                  </button>
                </div>

                <div className="loyalty-preview" aria-label="Vista previa de la tarjeta">
                  {Array.from({ length: config.stamps }, (_, index) => {
                    const number = index + 1;
                    const reward = config.rewards.find((item) => item.stamp === number);

                    return (
                      <span key={number} className={reward ? 'loyalty-preview-cell is-reward' : 'loyalty-preview-cell'}>
                        <strong>{number}</strong>
                        {reward && <small>{reward.label}</small>}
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
            </>
          )}
        </div>
      )}
    </section>
  );
}
