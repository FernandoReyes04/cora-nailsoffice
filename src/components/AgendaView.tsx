import React, { useMemo, useState } from 'react';
import {
  addDays,
  addMonths,
  addWeeks,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
  subWeeks,
} from 'date-fns';
import { es } from 'date-fns/locale';
import {
  Calendar as CalendarIcon,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  computeAvailableGaps,
  formatCurrency,
  formatDuration,
  formatMinutes12h,
  formatTime12h,
  getEndTime,
  getRemainingBalance,
  getStatusBadgeStyle,
  getStatusLabel,
  minutesToTime,
  timeToMinutes,
} from '../lib/scheduleUtils';
import { useGlassDialog } from './GlassDialogContext';
import type {
  Appointment,
  AppointmentPhoto,
  Client,
  NailType,
} from '../types';

interface AgendaViewProps {
  appointments: Appointment[];
  clients: Client[];
  nailTypes: NailType[];
  photos: AppointmentPhoto[];
  onNewAppointment: (date: string, startTime?: string) => void;
  onEditAppointment: (appointment: Appointment) => void;
  onDeleteAppointment: (id: string) => Promise<void>;
  onCompleteAppointment: (appointment: Appointment) => Promise<void>;
  onOpenClientRecord: (clientId: string) => void;
}

const HOUR_HEIGHT_PX = 64;

export const AgendaView: React.FC<AgendaViewProps> = ({
  appointments,
  clients,
  nailTypes,
  photos,
  onNewAppointment,
  onEditAppointment,
  onDeleteAppointment,
  onCompleteAppointment,
  onOpenClientRecord,
}) => {
  const { confirm } = useGlassDialog();
  const [viewMode, setViewMode] = useState<'week' | 'month'>('week');
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());

  const clientMap = useMemo(
    () => new Map(clients.map((c) => [c.id, c])),
    [clients]
  );
  const nailTypeMap = useMemo(
    () => new Map(nailTypes.map((n) => [n.id, n])),
    [nailTypes]
  );
  const photoCountByAppt = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of photos) {
      map.set(p.appointmentId, (map.get(p.appointmentId) ?? 0) + 1);
    }
    return map;
  }, [photos]);

  const selectedDateStr = format(selectedDate, 'yyyy-MM-dd');

  const weekStart = startOfWeek(selectedDate, { weekStartsOn: 1 });
  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart]
  );

  // Dynamic visible hours for desktop week grid (no fixed schedule: expands if appointments are outside 8-21)
  const { gridStartHour, gridEndHour } = useMemo(() => {
    const weekStrs = new Set(weekDays.map((d) => format(d, 'yyyy-MM-dd')));
    let minH = 8;
    let maxH = 21;
    for (const a of appointments) {
      if (!weekStrs.has(a.date) || a.status === 'cancelled') continue;
      const sH = Math.floor(timeToMinutes(a.startTime) / 60);
      const eH = Math.ceil((timeToMinutes(a.startTime) + a.durationMin) / 60);
      minH = Math.min(minH, sH);
      maxH = Math.max(maxH, eH);
    }
    return { gridStartHour: Math.max(0, minH), gridEndHour: Math.min(24, maxH) };
  }, [appointments, weekDays]);

  const hours = useMemo(
    () =>
      Array.from(
        { length: gridEndHour - gridStartHour },
        (_, i) => gridStartHour + i
      ),
    [gridStartHour, gridEndHour]
  );

  // Selected day appointments & available gaps
  const selectedDayAppts = useMemo(
    () =>
      appointments
        .filter((a) => a.date === selectedDateStr)
        .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)),
    [appointments, selectedDateStr]
  );

  const selectedDayGaps = useMemo(
    () => computeAvailableGaps(appointments, selectedDateStr),
    [appointments, selectedDateStr]
  );

  // Month grid days
  const monthGridDays = useMemo(() => {
    const mStart = startOfMonth(selectedDate);
    const mEnd = endOfMonth(selectedDate);
    const gridStart = startOfWeek(mStart, { weekStartsOn: 1 });
    const gridEnd = endOfWeek(mEnd, { weekStartsOn: 1 });
    const days: Date[] = [];
    let cursor = gridStart;
    while (cursor <= gridEnd) {
      days.push(cursor);
      cursor = addDays(cursor, 1);
    }
    return days;
  }, [selectedDate]);

  const getNailColor = (appt: Appointment): string => {
    if (appt.nailTypeId && nailTypeMap.has(appt.nailTypeId)) {
      return nailTypeMap.get(appt.nailTypeId)!.color;
    }
    const byName = nailTypes.find(
      (n) => n.name.toLowerCase() === appt.nailTypeName.toLowerCase()
    );
    return byName?.color ?? '#C88A8E';
  };

  const handlePrevPeriod = () => {
    setSelectedDate((d) => (viewMode === 'week' ? subWeeks(d, 1) : subMonths(d, 1)));
  };

  const handleNextPeriod = () => {
    setSelectedDate((d) => (viewMode === 'week' ? addWeeks(d, 1) : addMonths(d, 1)));
  };

  const handleToday = () => setSelectedDate(new Date());

  // Build interleaved timeline items (appointments + free gaps) for the selected day
  const dayTimelineItems = useMemo(() => {
    type TimelineItem =
      | { kind: 'appt'; startMin: number; appt: Appointment }
      | { kind: 'gap'; startMin: number; endMin: number; durationMin: number };

    const items: TimelineItem[] = [
      ...selectedDayAppts.map((appt) => ({
        kind: 'appt' as const,
        startMin: timeToMinutes(appt.startTime),
        appt,
      })),
      ...selectedDayGaps.map((gap) => ({
        kind: 'gap' as const,
        startMin: gap.startMin,
        endMin: gap.endMin,
        durationMin: gap.durationMin,
      })),
    ];

    return items.sort((a, b) => a.startMin - b.startMin);
  }, [selectedDayAppts, selectedDayGaps]);

  const activeDayRevenue = useMemo(
    () =>
      selectedDayAppts
        .filter((a) => a.status !== 'cancelled')
        .reduce((sum, a) => sum + a.price, 0),
    [selectedDayAppts]
  );

  const activeDayCount = useMemo(
    () => selectedDayAppts.filter((a) => a.status !== 'cancelled').length,
    [selectedDayAppts]
  );

  return (
    <div className="space-y-6">
      {/* ==================== 1. AGENDA DEL DÍA (PRIMERO) ==================== */}
      <section className="rounded-3xl border border-[#E8DDD3] bg-white p-4 shadow-xs sm:p-5">
        <div className="mb-4 flex flex-col gap-3 border-b border-[#EFE7DF] pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.18em] text-[#C88A8E] uppercase">
              Agenda del día
            </p>
            <h2 className="font-editorial text-2xl font-semibold capitalize text-[#2C221E] sm:text-3xl">
              {format(selectedDate, "EEEE d 'de' MMMM", { locale: es })}
            </h2>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
            {/* Day quick switcher */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSelectedDate((d) => subDays(d, 1))}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#E8DDD3] bg-[#FAF6F2] text-[#2C221E] transition hover:bg-[#F3ECE4]"
                aria-label="Día anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleToday}
                className="rounded-xl border border-[#E8DDD3] bg-[#FAF6F2] px-3 py-1.5 text-xs font-semibold text-[#2C221E] transition hover:bg-[#F3ECE4]"
              >
                Hoy
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate((d) => addDays(d, 1))}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#E8DDD3] bg-[#FAF6F2] text-[#2C221E] transition hover:bg-[#F3ECE4]"
                aria-label="Día siguiente"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-3 text-right">
              <div>
                <p className="text-[10px] text-[#9E8F88]">Citas</p>
                <p className="text-sm font-bold text-[#2C221E]">{activeDayCount}</p>
              </div>
              <div className="h-7 w-px bg-[#E8DDD3]" />
              <div>
                <p className="text-[10px] text-[#9E8F88]">Estimado</p>
                <p className="text-sm font-bold text-[#2C221E]">
                  {formatCurrency(activeDayRevenue)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNewAppointment(selectedDateStr, '10:00')}
                className="ml-1 inline-flex items-center gap-1.5 rounded-xl bg-[#2C221E] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#42342E]"
              >
                <Plus className="h-4 w-4" />
                Nueva cita
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          {dayTimelineItems.map((item, idx) => {
            if (item.kind === 'gap') {
              const startStr = minutesToTime(item.startMin);
              return (
                <button
                  key={`gap-${idx}`}
                  type="button"
                  onClick={() => onNewAppointment(selectedDateStr, startStr)}
                  className="group flex w-full items-center justify-between rounded-2xl border border-dashed border-[#DFD2C6] bg-[#FAF6F2]/75 px-4 py-3 text-left transition hover:border-[#C88A8E] hover:bg-[#F7EAEB]/40"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white text-[#C88A8E] shadow-2xs">
                      <CalendarIcon className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#5E4F49]">
                        Espacio disponible · {formatDuration(item.durationMin)}
                      </p>
                      <p className="text-[11px] text-[#9E8F88]">
                        {formatMinutes12h(item.startMin)} – {formatMinutes12h(item.endMin)}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-[#A6656A] shadow-2xs transition group-hover:bg-[#2C221E] group-hover:text-white">
                    <Plus className="h-3 w-3" />
                    Agendar
                  </span>
                </button>
              );
            }

            const { appt } = item;
            const client = clientMap.get(appt.clientId);
            const color = getNailColor(appt);
            const photoCount = photoCountByAppt.get(appt.id) ?? 0;

            return (
              <div
                key={appt.id}
                onClick={() => onEditAppointment(appt)}
                style={{ borderLeftColor: color }}
                className={`cursor-pointer rounded-2xl border border-[#E8DDD3] border-l-4 bg-white p-4 shadow-2xs transition hover:border-[#C88A8E] hover:shadow-sm ${
                  appt.status === 'cancelled' ? 'opacity-60' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (client) onOpenClientRecord(client.id);
                        }}
                        className="truncate text-sm font-bold text-[#2C221E] hover:text-[#A6656A] hover:underline"
                      >
                        {client?.name ?? 'Clienta'}
                      </button>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getStatusBadgeStyle(
                          appt.status
                        )}`}
                      >
                        {getStatusLabel(appt.status)}
                      </span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#7A6B65]">
                      <span className="inline-flex items-center gap-1 font-medium text-[#2C221E]">
                        <Clock className="h-3.5 w-3.5 text-[#C88A8E]" />
                        {formatTime12h(appt.startTime)} –{' '}
                        {formatTime12h(getEndTime(appt.startTime, appt.durationMin))}
                        <span className="text-[#9E8F88]">
                          ({formatDuration(appt.durationMin)})
                        </span>
                      </span>
                      <span
                        className="inline-flex items-center gap-1 font-semibold"
                        style={{ color }}
                      >
                        <Sparkles className="h-3 w-3" />
                        {appt.nailTypeName}
                      </span>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="text-sm font-bold text-[#2C221E]">
                      {formatCurrency(appt.price)}
                    </p>
                    {appt.status !== 'cancelled' && (
                      <div className="mt-1 flex flex-col items-end gap-1">
                        {appt.status === 'completed' ? (
                          <span className="rounded-full bg-[#EAF1E9] px-2 py-0.5 text-[10px] font-semibold text-[#4F6B4C]">
                            Liquidada
                          </span>
                        ) : appt.depositPaid && appt.depositAmount > 0 ? (
                          <span className="rounded-full bg-[#EAF1E9] px-2 py-0.5 text-[10px] font-semibold text-[#4F6B4C]">
                            ✓ Anticipo {formatCurrency(appt.depositAmount)} · Falta{' '}
                            {formatCurrency(
                              getRemainingBalance(
                                appt.price,
                                appt.depositPaid,
                                appt.depositAmount,
                                appt.status
                              )
                            )}
                          </span>
                        ) : (
                          <span className="rounded-full bg-[#F5EFE6] px-2 py-0.5 text-[10px] font-semibold text-[#8C6D3F]">
                            Sin anticipo · Falta {formatCurrency(appt.price)}
                          </span>
                        )}
                      </div>
                    )}
                    {photoCount > 0 && (
                      <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#F7EAEB] px-2 py-0.5 text-[10px] font-semibold text-[#A6656A]">
                        <Camera className="h-3 w-3" />
                        {photoCount} {photoCount === 1 ? 'foto' : 'fotos'}
                      </span>
                    )}
                  </div>
                </div>

                {appt.designNotes && (
                  <p className="mt-2.5 rounded-xl bg-[#FAF6F2] px-3 py-2 text-xs text-[#5E4F49]">
                    {appt.designNotes}
                  </p>
                )}

                {/* Quick CRUD Actions on Appointment Card */}
                <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5 border-t border-[#EFE7DF] pt-2.5">
                  {appt.status !== 'completed' && appt.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCompleteAppointment(appt);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#EAF1E9] px-2.5 py-1.5 text-[11px] font-semibold text-[#4F6B4C] transition hover:bg-[#DCE9DA]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Liquidar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditAppointment(appt);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#FAF6F2] px-2.5 py-1.5 text-[11px] font-semibold text-[#7A6B65] transition hover:bg-[#F3ECE4] hover:text-[#2C221E]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      const ok = await confirm({
                        title: 'Eliminar cita',
                        message: `¿Deseas eliminar la cita de ${client?.name ?? 'esta clienta'}? Esta acción liberará el horario.`,
                        confirmLabel: 'Sí, eliminar',
                        cancelLabel: 'Cancelar',
                        tone: 'danger',
                      });
                      if (ok) {
                        await onDeleteAppointment(appt.id);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-[#A65353] transition hover:bg-[#FDF1F1]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Eliminar
                  </button>
                </div>
              </div>
            );
          })}

          {selectedDayAppts.length === 0 && (
            <p className="pt-1 text-center text-xs text-[#9E8F88]">
              Día completamente libre — toca el espacio disponible para bloquear tu primera cita.
            </p>
          )}
        </div>
      </section>

      {/* ==================== 2. CALENDARIO GENERAL (SEMANA / MES) ==================== */}
      <section className="space-y-3.5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.18em] text-[#C88A8E] uppercase">
              Calendario general
            </p>
            <div className="mt-0.5 flex items-center gap-2.5">
              <h3 className="font-editorial text-2xl font-semibold capitalize text-[#2C221E]">
                {format(selectedDate, 'MMMM yyyy', { locale: es })}
              </h3>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handlePrevPeriod}
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#E8DDD3] bg-white text-[#2C221E] transition hover:bg-[#F3ECE4]"
                  aria-label="Anterior"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNextPeriod}
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#E8DDD3] bg-white text-[#2C221E] transition hover:bg-[#F3ECE4]"
                  aria-label="Siguiente"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Segmented Week / Month Switch */}
          <div className="inline-flex self-start rounded-xl border border-[#E8DDD3] bg-[#F3ECE4] p-1 sm:self-auto">
            <button
              type="button"
              onClick={() => setViewMode('week')}
              className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                viewMode === 'week'
                  ? 'bg-white text-[#2C221E] shadow-xs'
                  : 'text-[#7A6B65] hover:text-[#2C221E]'
              }`}
            >
              Semana
            </button>
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                viewMode === 'month'
                  ? 'bg-white text-[#2C221E] shadow-xs'
                  : 'text-[#7A6B65] hover:text-[#2C221E]'
              }`}
            >
              Mes
            </button>
          </div>
        </div>

        {/* ---- WEEK VIEW ---- */}
        {viewMode === 'week' && (
          <>
            {/* Mobile & Tablet Horizontal 7-Day Strip */}
            <div className="grid grid-cols-7 gap-1.5 rounded-2xl border border-[#E8DDD3] bg-white p-2 lg:hidden">
              {weekDays.map((day) => {
                const dStr = format(day, 'yyyy-MM-dd');
                const isSelected = isSameDay(day, selectedDate);
                const isToday = isSameDay(day, new Date());
                const dayCount = appointments.filter(
                  (a) => a.date === dStr && a.status !== 'cancelled'
                ).length;

                return (
                  <button
                    key={dStr}
                    type="button"
                    onClick={() => setSelectedDate(day)}
                    className={`flex flex-col items-center rounded-xl py-2 transition ${
                      isSelected
                        ? 'bg-[#2C221E] text-white shadow-xs'
                        : isToday
                          ? 'bg-[#F7EAEB] text-[#A6656A]'
                          : 'text-[#2C221E] hover:bg-[#FAF6F2]'
                    }`}
                  >
                    <span
                      className={`text-[10px] font-semibold uppercase ${
                        isSelected ? 'text-[#E8DDD3]' : 'text-[#7A6B65]'
                      }`}
                    >
                      {format(day, 'EEE', { locale: es }).slice(0, 3)}
                    </span>
                    <span className="mt-0.5 text-sm font-bold">{format(day, 'd')}</span>
                    <div className="mt-1 flex gap-0.5">
                      {Array.from({ length: Math.min(3, dayCount) }).map((_, i) => (
                        <span
                          key={i}
                          className="h-1 w-1 rounded-full bg-[#C88A8E]"
                        />
                      ))}
                      {dayCount === 0 && <span className="h-1 w-1 rounded-full opacity-0" />}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop 7-Column Proportional Time-Block Grid */}
            <div className="hidden overflow-hidden rounded-3xl border border-[#E8DDD3] bg-white shadow-xs lg:block">
              <div className="grid grid-cols-[68px_repeat(7,minmax(0,1fr))] border-b border-[#E8DDD3] bg-[#FAF6F2]">
                <div className="flex items-center justify-center border-r border-[#E8DDD3] py-3 text-[10px] font-semibold tracking-wider text-[#9E8F88] uppercase">
                  Hora
                </div>
                {weekDays.map((day) => {
                  const dStr = format(day, 'yyyy-MM-dd');
                  const isToday = isSameDay(day, new Date());
                  const isSelected = isSameDay(day, selectedDate);
                  const count = appointments.filter(
                    (a) => a.date === dStr && a.status !== 'cancelled'
                  ).length;

                  return (
                    <button
                      key={dStr}
                      type="button"
                      onClick={() => setSelectedDate(day)}
                      className={`flex flex-col items-center border-r border-[#E8DDD3] py-2.5 last:border-r-0 transition hover:bg-[#F3ECE4]/70 ${
                        isSelected ? 'bg-[#F7EAEB]/55' : ''
                      }`}
                    >
                      <span className="text-[11px] font-semibold uppercase text-[#7A6B65]">
                        {format(day, 'EEE', { locale: es })}
                      </span>
                      <span
                        className={`mt-0.5 flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold ${
                          isToday ? 'bg-[#C88A8E] text-white' : 'text-[#2C221E]'
                        }`}
                      >
                        {format(day, 'd')}
                      </span>
                      <span className="mt-0.5 text-[10px] text-[#9E8F88]">
                        {count === 0 ? 'Libre' : `${count} ${count === 1 ? 'cita' : 'citas'}`}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="max-h-[65vh] overflow-y-auto">
                <div className="grid grid-cols-[68px_repeat(7,minmax(0,1fr))]">
                  <div className="border-r border-[#E8DDD3] bg-[#FAF6F2]/60">
                    {hours.map((h) => (
                      <div
                        key={h}
                        style={{ height: `${HOUR_HEIGHT_PX}px` }}
                        className="flex items-start justify-end border-b border-[#EFE7DF] pr-2.5 pt-1 text-[11px] font-medium text-[#9E8F88]"
                      >
                        {formatTime12h(`${String(h).padStart(2, '0')}:00`)}
                      </div>
                    ))}
                  </div>

                  {weekDays.map((day) => {
                    const dStr = format(day, 'yyyy-MM-dd');
                    const dayAppts = appointments.filter(
                      (a) => a.date === dStr && a.status !== 'cancelled'
                    );

                    return (
                      <div
                        key={dStr}
                        className="relative border-r border-[#E8DDD3] last:border-r-0"
                      >
                        {hours.map((h) => (
                          <button
                            key={h}
                            type="button"
                            style={{ height: `${HOUR_HEIGHT_PX}px` }}
                            onClick={() =>
                              onNewAppointment(dStr, `${String(h).padStart(2, '0')}:00`)
                            }
                            title={`Agendar el ${format(day, "d 'de' MMM", { locale: es })} a las ${formatTime12h(`${String(h).padStart(2, '0')}:00`)}`}
                            className="group block w-full border-b border-[#EFE7DF] text-left transition hover:bg-[#F7EAEB]/40"
                          >
                            <span className="ml-1.5 mt-1 inline-block text-[10px] font-medium text-[#C88A8E] opacity-0 transition group-hover:opacity-100">
                              + Agendar
                            </span>
                          </button>
                        ))}

                        {dayAppts.map((appt) => {
                          const startMin = timeToMinutes(appt.startTime);
                          const topPx =
                            ((startMin - gridStartHour * 60) / 60) * HOUR_HEIGHT_PX;
                          const heightPx = Math.max(
                            38,
                            (appt.durationMin / 60) * HOUR_HEIGHT_PX - 4
                          );
                          const client = clientMap.get(appt.clientId);
                          const color = getNailColor(appt);
                          const photoCount = photoCountByAppt.get(appt.id) ?? 0;

                          return (
                            <button
                              key={appt.id}
                              type="button"
                              onClick={() => onEditAppointment(appt)}
                              style={{
                                top: `${topPx + 2}px`,
                                height: `${heightPx}px`,
                                borderLeftColor: color,
                              }}
                              className="absolute inset-x-1 z-10 flex flex-col overflow-hidden rounded-xl border border-[#E8DDD3] border-l-4 bg-[#FAF6F2]/95 p-2 text-left shadow-xs transition hover:z-20 hover:bg-white hover:shadow-md"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="truncate text-xs font-bold text-[#2C221E]">
                                  {client?.name ?? 'Clienta'}
                                </span>
                                {photoCount > 0 && (
                                  <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] text-[#A6656A]">
                                    <Camera className="h-3 w-3" />
                                    {photoCount}
                                  </span>
                                )}
                              </div>
                              <span
                                className="truncate text-[11px] font-semibold"
                                style={{ color }}
                              >
                                {appt.nailTypeName} · {formatDuration(appt.durationMin)}
                              </span>
                              <span className="text-[10px] text-[#7A6B65]">
                                {formatTime12h(appt.startTime)} –{' '}
                                {formatTime12h(getEndTime(appt.startTime, appt.durationMin))}
                              </span>
                              {heightPx > 72 && appt.designNotes && (
                                <p className="mt-1 line-clamp-2 text-[10px] text-[#7A6B65]">
                                  {appt.designNotes}
                                </p>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </>
        )}

        {/* ---- MONTH VIEW ---- */}
        {viewMode === 'month' && (
          <div className="rounded-3xl border border-[#E8DDD3] bg-white p-3 shadow-xs sm:p-4">
            <div className="mb-2 grid grid-cols-7 text-center text-[11px] font-semibold uppercase text-[#9E8F88]">
              {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {monthGridDays.map((day) => {
                const dStr = format(day, 'yyyy-MM-dd');
                const inMonth = isSameMonth(day, selectedDate);
                const isSelected = isSameDay(day, selectedDate);
                const isToday = isSameDay(day, new Date());
                const dayAppts = appointments
                  .filter((a) => a.date === dStr && a.status !== 'cancelled')
                  .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

                return (
                  <button
                    key={dStr}
                    type="button"
                    onClick={() => setSelectedDate(day)}
                    className={`flex min-h-[64px] flex-col items-start rounded-2xl border p-1.5 text-left transition sm:min-h-[88px] sm:p-2 ${
                      isSelected
                        ? 'border-[#2C221E] bg-[#FAF6F2] ring-1 ring-[#2C221E]'
                        : isToday
                          ? 'border-[#C88A8E] bg-[#F7EAEB]/40'
                          : 'border-[#EFE7DF] bg-white hover:bg-[#FAF6F2]'
                    } ${!inMonth ? 'opacity-40' : ''}`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                          isToday ? 'bg-[#C88A8E] text-white' : 'text-[#2C221E]'
                        }`}
                      >
                        {format(day, 'd')}
                      </span>
                      {dayAppts.length > 0 && (
                        <span className="rounded-full bg-[#F3ECE4] px-1.5 py-0.5 text-[10px] font-semibold text-[#7A6B65]">
                          {dayAppts.length}
                        </span>
                      )}
                    </div>

                    {/* Mobile dots */}
                    <div className="mt-auto flex flex-wrap gap-1 sm:hidden">
                      {dayAppts.slice(0, 4).map((a) => (
                        <span
                          key={a.id}
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: getNailColor(a) }}
                        />
                      ))}
                    </div>

                    {/* Desktop mini pills */}
                    <div className="mt-1 hidden w-full space-y-1 sm:block">
                      {dayAppts.slice(0, 2).map((a) => (
                        <div
                          key={a.id}
                          className="truncate rounded-md px-1.5 py-0.5 text-[10px] font-medium text-[#2C221E]"
                          style={{ backgroundColor: `${getNailColor(a)}22` }}
                        >
                          {a.startTime} {clientMap.get(a.clientId)?.name.split(' ')[0]}
                        </div>
                      ))}
                      {dayAppts.length > 2 && (
                        <div className="text-[10px] font-semibold text-[#9E8F88]">
                          +{dayAppts.length - 2} más
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
