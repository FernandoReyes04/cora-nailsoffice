import React, { useMemo, useState } from 'react';
import {
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isWithinInterval,
  parseISO,
  startOfMonth,
  startOfWeek,
  subDays,
} from 'date-fns';
import { es } from 'date-fns/locale';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Award,
  Clock,
  DollarSign,
  Lightbulb,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  formatCurrency,
  formatDuration,
  getRemainingBalance,
} from '../lib/scheduleUtils';
import type { Appointment, Client, NailType } from '../types';

interface MetricsViewProps {
  appointments: Appointment[];
  clients: Client[];
  nailTypes: NailType[];
  onOpenClientRecord: (clientId: string) => void;
}

type PeriodKey = 'week' | 'month' | 'quarter' | 'all';

const WEEKDAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export const MetricsView: React.FC<MetricsViewProps> = ({
  appointments,
  clients,
  nailTypes,
  onOpenClientRecord,
}) => {
  const [period, setPeriod] = useState<PeriodKey>('week');

  const clientMap = useMemo(
    () => new Map(clients.map((c) => [c.id, c])),
    [clients]
  );

  const colorByNailName = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of nailTypes) {
      map.set(n.name.toLowerCase(), n.color);
    }
    return map;
  }, [nailTypes]);

  const { startDate, endDate, periodLabel } = useMemo(() => {
    const now = new Date();
    if (period === 'week') {
      const s = startOfWeek(now, { weekStartsOn: 1 });
      const e = endOfWeek(now, { weekStartsOn: 1 });
      return {
        startDate: s,
        endDate: e,
        periodLabel: `${format(s, "d MMM", { locale: es })} – ${format(e, "d MMM", { locale: es })}`,
      };
    }
    if (period === 'month') {
      const s = startOfMonth(now);
      const e = endOfMonth(now);
      return {
        startDate: s,
        endDate: e,
        periodLabel: format(now, 'MMMM yyyy', { locale: es }),
      };
    }
    if (period === 'quarter') {
      return {
        startDate: subDays(now, 89),
        endDate: now,
        periodLabel: 'Últimos 90 días',
      };
    }
    return {
      startDate: null,
      endDate: null,
      periodLabel: 'Histórico completo',
    };
  }, [period]);

  const activeAppts = useMemo(() => {
    return appointments.filter((a) => {
      if (a.status === 'cancelled') return false;
      if (!startDate || !endDate) return true;
      const d = parseISO(a.date);
      return isWithinInterval(d, { start: startDate, end: endDate });
    });
  }, [appointments, startDate, endDate]);

  // Core KPIs
  const kpis = useMemo(() => {
    const totalRevenue = activeAppts.reduce((sum, a) => sum + a.price, 0);
    const receivedRevenue = activeAppts.reduce((sum, a) => {
      if (a.status === 'completed') return sum + a.price;
      if (a.depositPaid) return sum + Math.min(a.price, Math.max(0, a.depositAmount));
      return sum;
    }, 0);
    const pendingBalance = activeAppts.reduce(
      (sum, a) =>
        sum + getRemainingBalance(a.price, a.depositPaid, a.depositAmount, a.status),
      0
    );
    const totalAppts = activeAppts.length;
    const uniqueClientIds = new Set(activeAppts.map((a) => a.clientId));
    const totalMinutes = activeAppts.reduce((sum, a) => sum + a.durationMin, 0);
    const totalHours = totalMinutes / 60;
    const revenuePerHour = totalHours > 0 ? totalRevenue / totalHours : 0;
    const avgDurationMin = totalAppts > 0 ? Math.round(totalMinutes / totalAppts) : 0;

    // Repeat client rate across all appointments
    const visitsByClient = new Map<string, number>();
    for (const a of appointments) {
      if (a.status === 'cancelled') continue;
      visitsByClient.set(a.clientId, (visitsByClient.get(a.clientId) ?? 0) + 1);
    }
    const repeatClients = Array.from(visitsByClient.values()).filter((v) => v >= 2).length;
    const retentionRate =
      visitsByClient.size > 0
        ? Math.round((repeatClients / visitsByClient.size) * 100)
        : 0;

    return {
      totalRevenue,
      receivedRevenue,
      pendingBalance,
      totalAppts,
      uniqueClients: uniqueClientIds.size,
      totalMinutes,
      totalHours,
      revenuePerHour,
      avgDurationMin,
      retentionRate,
    };
  }, [activeAppts, appointments]);

  // Revenue by Day chart
  const dailyRevenueData = useMemo(() => {
    if (period === 'week' && startDate && endDate) {
      return eachDayOfInterval({ start: startDate, end: endDate }).map((day) => {
        const dStr = format(day, 'yyyy-MM-dd');
        const dayAppts = activeAppts.filter((a) => a.date === dStr);
        return {
          label: format(day, 'EEE d', { locale: es }),
          ingresos: dayAppts.reduce((s, a) => s + a.price, 0),
          citas: dayAppts.length,
        };
      });
    }

    // Group by date for month / quarter / all
    const map = new Map<string, { ingresos: number; citas: number }>();
    for (const a of activeAppts) {
      const cur = map.get(a.date) ?? { ingresos: 0, citas: 0 };
      cur.ingresos += a.price;
      cur.citas += 1;
      map.set(a.date, cur);
    }
    return Array.from(map.entries())
      .sort(([d1], [d2]) => d1.localeCompare(d2))
      .slice(-14)
      .map(([dStr, val]) => ({
        label: format(parseISO(dStr), 'd MMM', { locale: es }),
        ingresos: val.ingresos,
        citas: val.citas,
      }));
  }, [activeAppts, period, startDate, endDate]);

  // Service Breakdown (Nail Type BI)
  const serviceBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { name: string; count: number; revenue: number; minutes: number; color: string }
    >();
    for (const a of activeAppts) {
      const key = a.nailTypeName || 'Otro';
      const existing = map.get(key) ?? {
        name: key,
        count: 0,
        revenue: 0,
        minutes: 0,
        color: colorByNailName.get(key.toLowerCase()) ?? '#C88A8E',
      };
      existing.count += 1;
      existing.revenue += a.price;
      existing.minutes += a.durationMin;
      map.set(key, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [activeAppts, colorByNailName]);

  // Demand by Day of Week (helpful since she has no fixed schedule)
  const weekdayDemand = useMemo(() => {
    const order = [1, 2, 3, 4, 5, 6, 0]; // Mon..Sun
    const counts = new Map<number, { citas: number; ingresos: number }>();
    for (const idx of order) counts.set(idx, { citas: 0, ingresos: 0 });
    for (const a of activeAppts) {
      const dow = parseISO(a.date).getDay();
      const cur = counts.get(dow)!;
      cur.citas += 1;
      cur.ingresos += a.price;
    }
    return order.map((idx) => ({
      day: WEEKDAY_NAMES[idx],
      citas: counts.get(idx)!.citas,
      ingresos: counts.get(idx)!.ingresos,
    }));
  }, [activeAppts]);

  // Top Clients in Period
  const topClients = useMemo(() => {
    const map = new Map<string, { clientId: string; visits: number; spent: number }>();
    for (const a of activeAppts) {
      const cur = map.get(a.clientId) ?? { clientId: a.clientId, visits: 0, spent: 0 };
      cur.visits += 1;
      cur.spent += a.price;
      map.set(a.clientId, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 5);
  }, [activeAppts]);

  // Automated BI Insights
  const insights = useMemo(() => {
    const list: string[] = [];
    if (serviceBreakdown.length > 0) {
      const top = serviceBreakdown[0];
      const pct =
        kpis.totalRevenue > 0
          ? Math.round((top.revenue / kpis.totalRevenue) * 100)
          : 0;
      list.push(
        `Tu servicio estrella es ${top.name}: genera ${formatCurrency(top.revenue)} (${pct}% de tus ingresos).`
      );
    }
    const peakDay = [...weekdayDemand].sort((a, b) => b.citas - a.citas)[0];
    if (peakDay && peakDay.citas > 0) {
      list.push(
        `Tu día con mayor demanda es ${peakDay.day} (${peakDay.citas} ${peakDay.citas === 1 ? 'cita' : 'citas'}).`
      );
    }
    if (kpis.revenuePerHour > 0) {
      list.push(
        `Tu valor promedio por hora trabajada es de ${formatCurrency(kpis.revenuePerHour)}/h.`
      );
    }
    if (kpis.retentionRate > 0) {
      list.push(
        `${kpis.retentionRate}% de tus clientas han regresado a una segunda cita.`
      );
    }
    return list;
  }, [serviceBreakdown, weekdayDemand, kpis]);

  return (
    <div className="space-y-5">
      {/* Header & Period Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#C88A8E] uppercase">
            Business Intelligence
          </p>
          <h2 className="font-editorial text-2xl font-semibold capitalize text-[#2C221E]">
            Métricas · {periodLabel}
          </h2>
        </div>

        <div className="inline-flex self-start rounded-xl border border-[#E8DDD3] bg-[#F3ECE4] p-1">
          {(
            [
              ['week', 'Semana'],
              ['month', 'Mes'],
              ['quarter', '90 días'],
              ['all', 'Todo'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPeriod(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                period === key
                  ? 'bg-white text-[#2C221E] shadow-xs'
                  : 'text-[#7A6B65] hover:text-[#2C221E]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-3xl border border-[#E8DDD3] bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase text-[#9E8F88]">
              Ganancias
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F7EAEB] text-[#A6656A]">
              <DollarSign className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#2C221E]">
            {formatCurrency(kpis.totalRevenue)}
          </p>
          <p className="mt-1 text-[11px] text-[#7A6B65]">
            Recibido (citas + anticipos): {formatCurrency(kpis.receivedRevenue)} · Falta:{' '}
            {formatCurrency(kpis.pendingBalance)}
          </p>
        </div>

        <div className="rounded-3xl border border-[#E8DDD3] bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase text-[#9E8F88]">
              Citas / Clientas
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F3ECE4] text-[#7A6B65]">
              <Users className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#2C221E]">
            {kpis.totalAppts}{' '}
            <span className="text-sm font-medium text-[#9E8F88]">
              ({kpis.uniqueClients} {kpis.uniqueClients === 1 ? 'clienta' : 'clientas'})
            </span>
          </p>
          <p className="mt-1 text-[11px] text-[#7A6B65]">
            Recurrencia general: {kpis.retentionRate}%
          </p>
        </div>

        <div className="rounded-3xl border border-[#E8DDD3] bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase text-[#9E8F88]">
              Horas Trabajadas
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EAF1E9] text-[#5C7A58]">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#2C221E]">
            {kpis.totalHours.toFixed(1)}h
          </p>
          <p className="mt-1 text-[11px] text-[#7A6B65]">
            Promedio por cita: {kpis.avgDurationMin > 0 ? formatDuration(kpis.avgDurationMin) : '—'}
          </p>
        </div>
      </div>

      {/* Automated BI Insights Banner */}
      {insights.length > 0 && (
        <div className="rounded-3xl border border-[#E8DDD3] bg-gradient-to-br from-[#F7EAEB]/80 via-white to-[#F5EFE6]/70 p-4 sm:p-5">
          <div className="mb-2.5 flex items-center gap-2">
            <Lightbulb className="h-4 w-4 text-[#C9A46B]" />
            <h3 className="text-xs font-bold tracking-wider text-[#2C221E] uppercase">
              Insights para CORA — Nailsoffice
            </h3>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {insights.map((text, idx) => (
              <div
                key={idx}
                className="flex items-start gap-2 rounded-2xl bg-white/80 px-3.5 py-2.5 text-xs text-[#4A3D37] shadow-2xs"
              >
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C88A8E]" />
                <span>{text}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Charts Row */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Daily Revenue Bar Chart */}
        <div className="rounded-3xl border border-[#E8DDD3] bg-white p-5 shadow-2xs">
          <h3 className="font-editorial text-xl font-semibold text-[#2C221E]">
            Ingresos por Día
          </h3>
          <p className="mb-4 text-xs text-[#9E8F88]">
            Evolución de ganancias en el periodo seleccionado
          </p>
          {dailyRevenueData.length === 0 ? (
            <div className="flex h-52 items-center justify-center text-xs text-[#9E8F88]">
              Sin citas registradas en este periodo.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyRevenueData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFE7DF" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#7A6B65', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#7A6B65', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `$${v}`}
                  />
                  <Tooltip
                    formatter={(value) => [formatCurrency(Number(value)), 'Ingresos']}
                    contentStyle={{
                      borderRadius: '14px',
                      border: '1px solid #E8DDD3',
                      backgroundColor: '#FAF6F2',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="ingresos" fill="#C88A8E" radius={[8, 8, 0, 0]} maxBarSize={38} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Demand by Weekday Chart */}
        <div className="rounded-3xl border border-[#E8DDD3] bg-white p-5 shadow-2xs">
          <h3 className="font-editorial text-xl font-semibold text-[#2C221E]">
            Demanda por Día de la Semana
          </h3>
          <p className="mb-4 text-xs text-[#9E8F88]">
            Descubre qué días te solicitan más citas para organizar tu tiempo
          </p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weekdayDemand}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFE7DF" vertical={false} />
                <XAxis
                  dataKey="day"
                  tick={{ fill: '#7A6B65', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#7A6B65', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value) => [`${value} citas`, 'Demanda']}
                  contentStyle={{
                    borderRadius: '14px',
                    border: '1px solid #E8DDD3',
                    backgroundColor: '#FAF6F2',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="citas" radius={[8, 8, 0, 0]} maxBarSize={36}>
                  {weekdayDemand.map((entry, idx) => (
                    <Cell
                      key={entry.day}
                      fill={idx >= 4 ? '#2C221E' : '#C9A46B'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Row: Service Profitability & Top Clients */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Nail Type Breakdown */}
        <div className="rounded-3xl border border-[#E8DDD3] bg-white p-5 shadow-2xs">
          <h3 className="font-editorial text-xl font-semibold text-[#2C221E]">
            Rendimiento por Tipo de Uñas
          </h3>
          <p className="mb-4 text-xs text-[#9E8F88]">
            Ingresos, cantidad de citas y ganancia por hora de cada técnica
          </p>

          {serviceBreakdown.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#9E8F88]">
              Sin datos en este periodo.
            </p>
          ) : (
            <div className="space-y-3">
              {serviceBreakdown.map((item) => {
                const pct =
                  kpis.totalRevenue > 0
                    ? Math.round((item.revenue / kpis.totalRevenue) * 100)
                    : 0;
                const hourly = item.minutes > 0 ? item.revenue / (item.minutes / 60) : 0;

                return (
                  <div key={item.name} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="font-bold text-[#2C221E]">{item.name}</span>
                        <span className="text-[#9E8F88]">
                          ({item.count} {item.count === 1 ? 'cita' : 'citas'})
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-[#2C221E]">
                          {formatCurrency(item.revenue)}
                        </span>
                        <span className="ml-1.5 text-[11px] text-[#9E8F88]">
                          · {formatCurrency(hourly)}/h
                        </span>
                      </div>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[#F3ECE4]">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, backgroundColor: item.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Top Clients */}
        <div className="rounded-3xl border border-[#E8DDD3] bg-white p-5 shadow-2xs">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="font-editorial text-xl font-semibold text-[#2C221E]">
                Clientas Destacadas
              </h3>
              <p className="text-xs text-[#9E8F88]">
                Mayores ingresos en el periodo
              </p>
            </div>
            <Award className="h-5 w-5 text-[#C9A46B]" />
          </div>

          {topClients.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#9E8F88]">
              Sin clientas en este periodo.
            </p>
          ) : (
            <div className="space-y-2.5">
              {topClients.map((entry, idx) => {
                const client = clientMap.get(entry.clientId);
                return (
                  <button
                    key={entry.clientId}
                    type="button"
                    onClick={() => onOpenClientRecord(entry.clientId)}
                    className="flex w-full items-center justify-between rounded-2xl bg-[#FAF6F2] px-3.5 py-2.5 text-left transition hover:bg-[#F3ECE4]"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-xs font-bold text-[#A6656A] shadow-2xs">
                        {idx + 1}
                      </span>
                      <div>
                        <p className="text-xs font-bold text-[#2C221E]">
                          {client?.name ?? 'Clienta'}
                        </p>
                        <p className="text-[11px] text-[#9E8F88]">
                          {entry.visits} {entry.visits === 1 ? 'cita' : 'citas'}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-[#2C221E]">
                      {formatCurrency(entry.spent)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
