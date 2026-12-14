import type { Appointment, ConflictResult, TimeGap } from '../types';

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(totalMin: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMin)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTime12h(time: string): string {
  const [hRaw, mRaw] = time.split(':').map(Number);
  const h = hRaw ?? 0;
  const m = mRaw ?? 0;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatMinutes12h(totalMin: number): string {
  return formatTime12h(minutesToTime(totalMin));
}

export function formatDuration(durationMin: number): string {
  const h = Math.floor(durationMin / 60);
  const m = durationMin % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function getEndTime(startTime: string, durationMin: number): string {
  return minutesToTime(timeToMinutes(startTime) + durationMin);
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

export function getRemainingBalance(
  price: number,
  depositPaid: boolean,
  depositAmount: number,
  status: Appointment['status']
): number {
  if (status === 'completed' || status === 'cancelled') return 0;
  const paid = depositPaid ? Math.max(0, depositAmount || 0) : 0;
  return Math.max(0, (price || 0) - paid);
}

/**
 * Checks whether a candidate appointment block overlaps any active appointment on the same date.
 * Single-chair rule: two non-cancelled appointments can never overlap.
 */
export function checkAppointmentConflict(
  appointments: Appointment[],
  date: string,
  startTime: string,
  durationMin: number,
  excludeAppointmentId?: string
): ConflictResult {
  const activeDayAppts = appointments
    .filter(
      (a) =>
        a.date === date &&
        a.status !== 'cancelled' &&
        a.id !== excludeAppointmentId
    )
    .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

  const newStart = timeToMinutes(startTime);
  const newEnd = newStart + durationMin;

  const conflicting = activeDayAppts.find((appt) => {
    const start = timeToMinutes(appt.startTime);
    const end = start + appt.durationMin;
    return newStart < end && newEnd > start;
  });

  if (!conflicting) {
    return { hasConflict: false, suggestedSlots: [] };
  }

  // Compute suggested free slots on the same day that fit durationMin (between 08:00 and 21:30)
  const dayStart = 8 * 60;
  const dayEnd = 21 * 60 + 30;
  const gaps = computeAvailableGaps(activeDayAppts, date, dayStart, dayEnd);
  const suggestedSlots: { startTime: string; endTime: string }[] = [];

  for (const gap of gaps) {
    if (gap.durationMin >= durationMin) {
      suggestedSlots.push({
        startTime: minutesToTime(gap.startMin),
        endTime: minutesToTime(gap.startMin + durationMin),
      });
      if (suggestedSlots.length >= 3) break;
    }
  }

  return {
    hasConflict: true,
    conflictingAppointment: conflicting,
    suggestedSlots,
  };
}

/**
 * Computes free time gaps on a given date.
 * Since CORA has no fixed schedule, the display window adapts if bookings fall outside 08:00–21:00.
 */
export function computeAvailableGaps(
  appointments: Appointment[],
  date: string,
  defaultStartMin = 8 * 60,
  defaultEndMin = 21 * 60
): TimeGap[] {
  const active = appointments
    .filter((a) => a.date === date && a.status !== 'cancelled')
    .map((a) => ({
      start: timeToMinutes(a.startTime),
      end: timeToMinutes(a.startTime) + a.durationMin,
    }))
    .sort((a, b) => a.start - b.start);

  if (active.length === 0) {
    return [
      {
        startMin: defaultStartMin,
        endMin: defaultEndMin,
        durationMin: defaultEndMin - defaultStartMin,
      },
    ];
  }

  const windowStart = Math.min(defaultStartMin, active[0].start);
  const windowEnd = Math.max(defaultEndMin, active[active.length - 1].end);

  const gaps: TimeGap[] = [];
  let cursor = windowStart;

  for (const block of active) {
    if (block.start > cursor) {
      const dur = block.start - cursor;
      if (dur >= 30) {
        gaps.push({ startMin: cursor, endMin: block.start, durationMin: dur });
      }
    }
    cursor = Math.max(cursor, block.end);
  }

  if (windowEnd > cursor && windowEnd - cursor >= 30) {
    gaps.push({
      startMin: cursor,
      endMin: windowEnd,
      durationMin: windowEnd - cursor,
    });
  }

  return gaps;
}

export function getStatusLabel(status: Appointment['status']): string {
  switch (status) {
    case 'scheduled':
      return 'Agendada';
    case 'confirmed':
      return 'Confirmada';
    case 'completed':
      return 'Completada';
    case 'cancelled':
      return 'Cancelada';
  }
}

export function getStatusBadgeStyle(status: Appointment['status']): string {
  switch (status) {
    case 'scheduled':
      return 'bg-[#F3ECE4] text-[#7A6B65] border-[#E4D7CA]';
    case 'confirmed':
      return 'bg-[#F7EAEB] text-[#A6656A] border-[#E8C8CB]';
    case 'completed':
      return 'bg-[#EAF1E9] text-[#4F6B4C] border-[#CBE0C8]';
    case 'cancelled':
      return 'bg-[#F3F0EE] text-[#9E928C] border-[#E2DCDA] line-through';
  }
}
