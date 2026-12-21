import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchAvailability } from '../lib/api';
import { formatNameList } from '../lib/format';
import type { AvailabilitySlot } from '../types';

type DateTimeSelectorProps = {
  serviceIds: string[];
  selectedSlot?: AvailabilitySlot;
  onSelectSlot: (slot: AvailabilitySlot | undefined) => void;
  refreshToken?: number;
  // Precio del servicio elegido con cada barbero.
  priceFor?: (staffId: string) => string | undefined;
};

const weekdayLabels = ['Dom', 'Lun', 'Mar', 'Mie', 'Jue', 'Vie', 'Sab'];

function toISODate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function buildCalendarDays(monthCursor: Date) {
  const firstDay = startOfMonth(monthCursor);
  const gridStart = new Date(firstDay);
  gridStart.setDate(firstDay.getDate() - firstDay.getDay());

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(gridStart);
    date.setDate(gridStart.getDate() + index);

    return {
      date,
      iso: toISODate(date),
      day: date.getDate(),
      inCurrentMonth: date.getMonth() === monthCursor.getMonth()
    };
  });
}

function formatMonthLabel(date: Date) {
  return new Intl.DateTimeFormat('es-AR', {
    month: 'long',
    year: 'numeric'
  }).format(date);
}

function formatSelectedDate(value: string) {
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long'
  }).format(new Date(`${value}T12:00:00`));
}

export function DateTimeSelector({
  serviceIds,
  selectedSlot,
  onSelectSlot,
  refreshToken = 0,
  priceFor
}: DateTimeSelectorProps) {
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const todayISO = useMemo(() => toISODate(currentTime), [currentTime]);
  const currentTimestamp = currentTime.getTime();
  const today = currentTime;
  const currentMonthISO = useMemo(() => toISODate(startOfMonth(today)), [today]);
  const [selectedDate, setSelectedDate] = useState(todayISO);
  const [monthCursor, setMonthCursor] = useState(() => startOfMonth(today));
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickedTime, setPickedTime] = useState<string | null>(null);
  const barberPickerRef = useRef<HTMLDivElement>(null);

  const calendarDays = useMemo(() => buildCalendarDays(monthCursor), [monthCursor]);
  const canGoPrevious = toISODate(startOfMonth(monthCursor)) > currentMonthISO;
  const visibleSlots = useMemo(
    () => slots.filter((slot) => new Date(slot.startsAt).getTime() > currentTimestamp),
    [slots, currentTimestamp]
  );
  // Un boton por horario; los barberos de ese horario se eligen despues.
  const timeGroups = useMemo(() => {
    const groups = new Map<string, { startsAt: string; time: string; options: AvailabilitySlot[] }>();

    for (const slot of visibleSlots) {
      const group = groups.get(slot.startsAt) ?? { startsAt: slot.startsAt, time: slot.time, options: [] };
      group.options.push(slot);
      groups.set(slot.startsAt, group);
    }

    return [...groups.values()];
  }, [visibleSlots]);
  const activeTime = selectedSlot?.startsAt ?? pickedTime;
  const activeGroup = timeGroups.find((group) => group.startsAt === activeTime);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCurrentTime(new Date());
    }, 60000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (selectedDate < todayISO) {
      setSelectedDate(todayISO);
      setMonthCursor(startOfMonth(currentTime));
      onSelectSlot(undefined);
    }
  }, [currentTime, onSelectSlot, selectedDate, todayISO]);

  useEffect(() => {
    if (selectedSlot && new Date(selectedSlot.startsAt).getTime() <= currentTimestamp) {
      onSelectSlot(undefined);
    }
  }, [currentTimestamp, onSelectSlot, selectedSlot]);

  useEffect(() => {
    if (serviceIds.length === 0) {
      setSlots([]);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setPickedTime(null);

    fetchAvailability({ date: selectedDate, serviceIds, signal: controller.signal })
      .then((response) => setSlots(response.slots))
      .catch((err: Error) => {
        if (!controller.signal.aborted) {
          setError(err.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [selectedDate, serviceIds, refreshToken]);

  function moveMonth(delta: number) {
    setMonthCursor((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  }

  function selectDate(date: Date, iso: string) {
    if (iso < todayISO) {
      return;
    }

    setSelectedDate(iso);
    setMonthCursor(startOfMonth(date));
    setPickedTime(null);
    onSelectSlot(undefined);
  }

  function pickTime(group: { startsAt: string; options: AvailabilitySlot[] }) {
    const free = group.options.filter((slot) => slot.isAvailable);

    // Si en ese horario atiende un solo barbero, no hay nada que elegir.
    if (group.options.length === 1 && free.length === 1) {
      setPickedTime(group.startsAt);
      onSelectSlot(free[0]);
      return;
    }

    setPickedTime(group.startsAt);
    onSelectSlot(undefined);
    window.requestAnimationFrame(() => {
      barberPickerRef.current?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'nearest'
      });
    });
  }

  return (
    <div className="dt-picker">
      <div className="dt-calendar" role="group" aria-label="Calendario de turnos">
        <div className="dt-calendar-header">
          <button
            className="dt-icon-button"
            type="button"
            onClick={() => moveMonth(-1)}
            disabled={!canGoPrevious}
            aria-label="Mes anterior"
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <strong>{formatMonthLabel(monthCursor)}</strong>
          <button
            className="dt-icon-button"
            type="button"
            onClick={() => moveMonth(1)}
            aria-label="Mes siguiente"
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </div>

        <div className="dt-calendar-grid">
          {weekdayLabels.map((label) => (
            <span className="dt-weekday" key={label}>{label}</span>
          ))}

          {calendarDays.map((day) => {
            const isPast = day.iso < todayISO;
            const isSelected = day.iso === selectedDate;
            const className = [
              'dt-day',
              day.inCurrentMonth ? '' : 'is-outside',
              day.iso === todayISO ? 'is-today' : '',
              isSelected ? 'is-selected' : ''
            ].filter(Boolean).join(' ');

            return (
              <button
                className={className}
                key={day.iso}
                type="button"
                disabled={isPast}
                aria-pressed={isSelected}
                aria-label={formatSelectedDate(day.iso)}
                onClick={() => selectDate(day.date, day.iso)}
              >
                {day.day}
              </button>
            );
          })}
        </div>
      </div>

      <div className="dt-slots">
        <p className="dt-date-label">{formatSelectedDate(selectedDate)}</p>

        {serviceIds.length === 0 && (
          <p className="site-muted">Elegí un servicio para ver los horarios.</p>
        )}

        {loading && (
          <div className="dt-loading" role="status">
            <Loader2 className="dt-spin" aria-hidden="true" />
            Buscando horarios libres…
          </div>
        )}

        {error && <p className="site-error">{error}</p>}

        {!loading && !error && serviceIds.length > 0 && visibleSlots.length === 0 && (
          <p className="site-muted">No hay horarios libres este día. Probá con otra fecha.</p>
        )}

        {!loading && timeGroups.length > 0 && (
          <div className="dt-slot-grid" role="group" aria-label="Horarios">
            {timeGroups.map((group) => {
              const free = group.options.filter((slot) => slot.isAvailable);
              const isActive = group.startsAt === activeTime;
              const label = free.length === 0
                ? (group.options[0].reason ?? 'Reservado')
                : free.length <= 2
                  ? formatNameList(free.map((slot) => slot.staffName), 'disjunction')
                  : `${free.length} barberos libres`;

              return (
                <button
                  className={[
                    'dt-slot',
                    isActive ? 'is-selected' : '',
                    free.length > 0 ? '' : 'is-taken'
                  ].filter(Boolean).join(' ')}
                  key={group.startsAt}
                  type="button"
                  disabled={free.length === 0}
                  aria-pressed={isActive}
                  onClick={() => pickTime(group)}
                >
                  <span className="dt-slot-time">{group.time}</span>
                  <small>{label}</small>
                </button>
              );
            })}
          </div>
        )}

        {!loading && activeGroup && activeGroup.options.length > 1 && (
          <div className="dt-barbers" ref={barberPickerRef} role="group" aria-label={`Con quién a las ${activeGroup.time}`}>
            <p className="dt-barbers-title">¿Con quién te querés cortar a las {activeGroup.time}?</p>
            <div className="dt-barber-options">
              {activeGroup.options.map((slot) => {
                const isSelected = selectedSlot?.startsAt === slot.startsAt && selectedSlot.staffId === slot.staffId;

                return (
                  <button
                    className={['dt-barber', isSelected ? 'is-selected' : ''].filter(Boolean).join(' ')}
                    key={slot.staffId}
                    type="button"
                    disabled={!slot.isAvailable}
                    aria-pressed={isSelected}
                    onClick={() => onSelectSlot(slot)}
                  >
                    <span className="dt-barber-initial" aria-hidden="true">{slot.staffName.charAt(0)}</span>
                    <span className="dt-barber-text">
                      <span className="dt-barber-name">{slot.staffName}</span>
                      {slot.isAvailable
                        ? priceFor && <small>{priceFor(slot.staffId)}</small>
                        : <small>{slot.reason ?? 'Reservado'}</small>}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
