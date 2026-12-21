import { CalendarPlus, ChevronDown, ChevronRight } from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { createAdminAppointment, fetchAvailability } from '../../lib/api';
import { formatPrice } from '../../lib/format';
import { priceForStaff } from '../../lib/pricing';
import type { AvailabilitySlot, Service, Staff } from '../../types';

type ManualAppointmentFormProps = {
  pin: string;
  staff: Staff[];
  services: Service[];
  defaultDate: string;
  shopDepositEnabled: boolean;
  onCreated: (date: string) => void | Promise<void>;
};

// Para cargar a mano un turno que llegó por WhatsApp o en persona. Solo ofrece horarios
// libres, así nunca se pisa con otro turno.
export function ManualAppointmentForm({
  pin,
  staff,
  services,
  defaultDate,
  shopDepositEnabled,
  onCreated
}: ManualAppointmentFormProps) {
  const activeStaff = staff.filter((person) => person.is_active !== false);
  const activeServices = services.filter((service) => service.is_active !== false);
  const [open, setOpen] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [date, setDate] = useState(defaultDate);
  const [staffId, setStaffId] = useState(activeStaff[0]?.id ?? '');
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [startsAt, setStartsAt] = useState('');
  const [depositRequired, setDepositRequired] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const selectedStaff = activeStaff.find((person) => person.id === staffId);
  const total = useMemo(
    () => activeServices.filter((service) => serviceIds.includes(service.id)).reduce((sum, service) => sum + priceForStaff(service, staffId), 0),
    [activeServices, serviceIds, staffId]
  );

  useEffect(() => {
    if (!staffId && activeStaff[0]) {
      setStaffId(activeStaff[0].id);
    }
  }, [activeStaff, staffId]);

  // La seña arranca según lo configurado para el barbero; se puede cambiar en el momento.
  useEffect(() => {
    setDepositRequired(shopDepositEnabled && selectedStaff?.requires_deposit !== false);
  }, [shopDepositEnabled, selectedStaff?.id, selectedStaff?.requires_deposit]);

  useEffect(() => {
    setStartsAt('');

    if (!open || !date || !staffId || serviceIds.length === 0) {
      setSlots([]);
      return;
    }

    const controller = new AbortController();
    setLoadingSlots(true);
    fetchAvailability({ date, serviceIds, staffId, signal: controller.signal })
      .then((response) => setSlots(response.slots.filter((slot) => slot.isAvailable)))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setSlots([]);
          setMessage({ type: 'error', text: error instanceof Error ? error.message : 'No pudimos cargar los horarios.' });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingSlots(false);
        }
      });

    return () => controller.abort();
  }, [open, date, staffId, serviceIds]);

  function toggleService(id: string) {
    setServiceIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (!startsAt) {
      setMessage({ type: 'error', text: 'Elegí un horario.' });
      return;
    }

    setSaving(true);
    setMessage(null);

    try {
      const { appointment } = await createAdminAppointment(pin, {
        serviceIds,
        staffId,
        startsAt,
        depositRequired,
        client: { firstName: firstName.trim(), lastName: lastName.trim(), phone: phone.trim() }
      });
      const time = slots.find((slot) => slot.startsAt === startsAt)?.time ?? '';
      setMessage({ type: 'ok', text: `Turno anotado: ${firstName.trim()} ${lastName.trim()} con ${appointment.staffName} a las ${time}.` });
      setFirstName('');
      setLastName('');
      setPhone('');
      setServiceIds([]);
      setStartsAt('');
      await onCreated(date);
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'No pudimos anotar el turno.' });
    } finally {
      setSaving(false);
    }
  }

  const canSubmit = firstName.trim().length >= 2 && lastName.trim().length >= 2 && serviceIds.length > 0 && Boolean(staffId) && Boolean(startsAt) && !saving;

  return (
    <section className="admin-panel wide">
      <div className="panel-heading collapsible-heading">
        <button className="panel-toggle-button" type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
          <div>
            <p className="eyebrow">Agenda</p>
            <h2>Anotar turno a mano</h2>
          </div>
          {open ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
        </button>
        <CalendarPlus aria-hidden="true" />
      </div>

      {open && (
        <form className="manual-appointment" onSubmit={submit}>
          <p className="muted manual-hint">Para clientes que piden por WhatsApp o en persona. El turno queda confirmado.</p>

          <div className="settings-grid">
            <label>
              Nombre
              <input value={firstName} onChange={(event) => setFirstName(event.target.value)} maxLength={60} autoComplete="off" required />
            </label>
            <label>
              Apellido
              <input value={lastName} onChange={(event) => setLastName(event.target.value)} maxLength={60} autoComplete="off" required />
            </label>
            <label>
              WhatsApp
              <input value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={25} inputMode="tel" autoComplete="off" placeholder="Opcional" />
            </label>
          </div>

          <fieldset className="manual-fieldset">
            <legend>Servicios</legend>
            <div className="gallery-staff-chips">
              {activeServices.map((service) => {
                const selected = serviceIds.includes(service.id);
                return (
                  <button
                    key={service.id}
                    type="button"
                    className={selected ? 'gallery-staff-chip is-selected' : 'gallery-staff-chip'}
                    aria-pressed={selected}
                    onClick={() => toggleService(service.id)}
                  >
                    {service.name}
                  </button>
                );
              })}
            </div>
            {serviceIds.length > 0 && <p className="muted manual-total">Total{selectedStaff ? ` con ${selectedStaff.full_name}` : ''}: {formatPrice(total)}</p>}
          </fieldset>

          <div className="settings-grid">
            <label>
              Día
              <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
            </label>
            <label>
              Barbero
              <select value={staffId} onChange={(event) => setStaffId(event.target.value)}>
                {activeStaff.map((person) => (
                  <option key={person.id} value={person.id}>{person.full_name}</option>
                ))}
              </select>
            </label>
          </div>

          <fieldset className="manual-fieldset">
            <legend>Horario</legend>
            {serviceIds.length === 0 && <p className="muted">Elegí al menos un servicio para ver los horarios libres.</p>}
            {serviceIds.length > 0 && loadingSlots && <p className="muted">Buscando horarios libres…</p>}
            {serviceIds.length > 0 && !loadingSlots && slots.length === 0 && (
              <p className="muted">No quedan horarios libres para {selectedStaff?.full_name ?? 'este barbero'} ese día.</p>
            )}
            {!loadingSlots && slots.length > 0 && (
              <div className="manual-slots">
                {slots.map((slot) => (
                  <button
                    key={slot.startsAt}
                    type="button"
                    className={slot.startsAt === startsAt ? 'gallery-staff-chip is-selected' : 'gallery-staff-chip'}
                    aria-pressed={slot.startsAt === startsAt}
                    onClick={() => setStartsAt(slot.startsAt)}
                  >
                    {slot.time}
                  </button>
                ))}
              </div>
            )}
          </fieldset>

          <label className="checkbox-row">
            <input type="checkbox" checked={depositRequired} onChange={(event) => setDepositRequired(event.target.checked)} />
            Pide seña
          </label>

          {message && (
            <p className={message.type === 'ok' ? 'manual-message is-ok' : 'manual-message is-error'} role="status">{message.text}</p>
          )}

          <button className="primary-cta" type="submit" disabled={!canSubmit}>
            <CalendarPlus aria-hidden="true" />
            {saving ? 'Anotando…' : 'Anotar turno'}
          </button>
        </form>
      )}
    </section>
  );
}
