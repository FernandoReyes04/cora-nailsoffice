import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Camera,
  Check,
  Clock,
  DollarSign,
  Plus,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  checkAppointmentConflict,
  formatCurrency,
  formatDuration,
  formatTime12h,
  getEndTime,
  getRemainingBalance,
} from '../lib/scheduleUtils';
import { useGlassDialog } from './GlassDialogContext';
import type {
  Appointment,
  AppointmentPhoto,
  AppointmentStatus,
  Client,
  NailType,
} from '../types';

interface AppointmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingAppointment?: Appointment | null;
  initialDate: string;
  initialStartTime?: string;
  initialClientId?: string;
  clients: Client[];
  nailTypes: NailType[];
  appointments: Appointment[];
  photos: AppointmentPhoto[];
  onSaveAppointment: (
    payload: Omit<Appointment, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    pendingFiles: File[],
    newClient?: { name: string; phone: string; instagram: string; notes: string }
  ) => Promise<void>;
  onDeleteAppointment?: (id: string) => Promise<void>;
  onDeletePhoto: (photo: AppointmentPhoto) => Promise<void>;
  onQuickAddNailType: (name: string, durationMin: number, price: number) => Promise<NailType>;
}

const DURATION_PRESETS = [60, 90, 120, 150, 180, 210, 240];

export const AppointmentModal: React.FC<AppointmentModalProps> = ({
  isOpen,
  onClose,
  editingAppointment,
  initialDate,
  initialStartTime = '10:00',
  initialClientId = '',
  clients,
  nailTypes,
  appointments,
  photos,
  onSaveAppointment,
  onDeleteAppointment,
  onDeletePhoto,
  onQuickAddNailType,
}) => {
  const { confirm } = useGlassDialog();
  const activeNailTypes = useMemo(
    () => nailTypes.filter((n) => n.isActive),
    [nailTypes]
  );

  const defaultNailType = activeNailTypes[0] ?? nailTypes[0];

  const [isNewClient, setIsNewClient] = useState(
    !editingAppointment && !initialClientId && clients.length === 0
  );
  const [clientId, setClientId] = useState(
    editingAppointment?.clientId || initialClientId || clients[0]?.id || ''
  );
  const [clientSearch, setClientSearch] = useState('');
  const [newClientName, setNewClientName] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const [newClientIg, setNewClientIg] = useState('');
  const [newClientNotes, setNewClientNotes] = useState('');

  const [date, setDate] = useState(editingAppointment?.date ?? initialDate);
  const [startTime, setStartTime] = useState(
    editingAppointment?.startTime ?? initialStartTime
  );
  const [durationMin, setDurationMin] = useState(
    editingAppointment?.durationMin ?? defaultNailType?.defaultDurationMin ?? 150
  );
  const [nailTypeId, setNailTypeId] = useState<string>(
    editingAppointment?.nailTypeId ?? defaultNailType?.id ?? ''
  );
  const [nailTypeName, setNailTypeName] = useState<string>(
    editingAppointment?.nailTypeName ?? defaultNailType?.name ?? 'Acrílico'
  );
  const [price, setPrice] = useState<string>(
    String(editingAppointment?.price ?? defaultNailType?.defaultPrice ?? 550)
  );
  const [depositPaid, setDepositPaid] = useState<boolean>(
    editingAppointment?.depositPaid ?? false
  );
  const [depositAmount, setDepositAmount] = useState<string>(
    editingAppointment?.depositPaid ? String(editingAppointment.depositAmount) : '150'
  );
  const [status, setStatus] = useState<AppointmentStatus>(
    editingAppointment?.status ?? 'scheduled'
  );
  const [designNotes, setDesignNotes] = useState(
    editingAppointment?.designNotes ?? ''
  );

  // Quick-add nail type inline
  const [showQuickNailType, setShowQuickNailType] = useState(false);
  const [quickTypeName, setQuickTypeName] = useState('');
  const [quickTypePrice, setQuickTypePrice] = useState('450');

  // Pending new photos to upload
  const [pendingFiles, setPendingFiles] = useState<{ file: File; preview: string }[]>([]);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const formScrollRef = useRef<HTMLFormElement>(null);

  const showFormError = (msg: string) => {
    setErrorMsg(msg);
    formScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const existingPhotos = useMemo(
    () =>
      editingAppointment
        ? photos.filter((p) => p.appointmentId === editingAppointment.id)
        : [],
    [editingAppointment, photos]
  );

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.instagram.toLowerCase().includes(q)
    );
  }, [clients, clientSearch]);

  const conflict = useMemo(() => {
    if (status === 'cancelled') {
      return { hasConflict: false, suggestedSlots: [] };
    }
    return checkAppointmentConflict(
      appointments,
      date,
      startTime,
      durationMin,
      editingAppointment?.id
    );
  }, [appointments, date, startTime, durationMin, editingAppointment?.id, status]);

  const conflictingClientName = useMemo(() => {
    if (!conflict.conflictingAppointment) return '';
    return (
      clients.find((c) => c.id === conflict.conflictingAppointment?.clientId)?.name ??
      'otra clienta'
    );
  }, [conflict, clients]);

  if (!isOpen) return null;

  const endTime = getEndTime(startTime, durationMin);

  const handleSelectNailType = (nt: NailType) => {
    setNailTypeId(nt.id);
    setNailTypeName(nt.name);
    if (!editingAppointment) {
      setDurationMin(nt.defaultDurationMin);
      setPrice(String(nt.defaultPrice));
    }
  };

  const handleCreateQuickNailType = async () => {
    if (!quickTypeName.trim()) return;
    try {
      const created = await onQuickAddNailType(
        quickTypeName.trim(),
        durationMin,
        Number(quickTypePrice) || 0
      );
      setNailTypeId(created.id);
      setNailTypeName(created.name);
      setPrice(String(created.defaultPrice));
      setQuickTypeName('');
      setShowQuickNailType(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo agregar el tipo de uñas.');
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    const mapped = files.map((file) => ({
      file,
      preview: URL.createObjectURL(file),
    }));
    setPendingFiles((prev) => [...prev, ...mapped]);
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (conflict.hasConflict) {
      showFormError('Este horario se empalma con otra cita. Elige un espacio disponible.');
      return;
    }

    const effectiveClientId = clientId || filteredClients[0]?.id || clients[0]?.id || '';

    if (isNewClient) {
      if (!newClientName.trim()) {
        showFormError('Ingresa el nombre de la clienta.');
        return;
      }
    } else if (!effectiveClientId) {
      showFormError('Selecciona una clienta o registra una nueva.');
      return;
    }

    setSaving(true);
    try {
      await onSaveAppointment(
        {
          id: editingAppointment?.id,
          clientId: isNewClient ? '' : effectiveClientId,
          nailTypeId: nailTypeId || null,
          nailTypeName: nailTypeName || 'Personalizado',
          date,
          startTime,
          durationMin,
          price: Number(price) || 0,
          depositPaid,
          depositAmount: depositPaid ? Math.max(0, Number(depositAmount) || 0) : 0,
          status,
          designNotes,
        },
        pendingFiles.map((p) => p.file),
        isNewClient
          ? {
              name: newClientName.trim(),
              phone: newClientPhone.trim(),
              instagram: newClientIg.trim(),
              notes: newClientNotes.trim(),
            }
          : undefined
      );
      onClose();
    } catch (err) {
      showFormError(err instanceof Error ? err.message : 'Error al guardar la cita.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingAppointment || !onDeleteAppointment) return;
    const ok = await confirm({
      title: 'Eliminar cita',
      message: '¿Seguro que quieres eliminar esta cita permanentemente?',
      confirmLabel: 'Sí, eliminar',
      cancelLabel: 'Cancelar',
      tone: 'danger',
    });
    if (!ok) return;
    setSaving(true);
    try {
      await onDeleteAppointment(editingAppointment.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
    <div
      onClick={onClose}
      className="glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 pt-safe pb-safe sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-tahoe relative flex max-h-[86dvh] w-full max-w-xl flex-col overflow-hidden rounded-[30px] sm:max-h-[90dvh] sm:rounded-[34px]"
      >
        {/* Ambient pastel glow inside glass */}
        <div className="pointer-events-none absolute -top-16 -right-12 h-44 w-44 rounded-full bg-[#E8B8BC]/35 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 -left-12 h-44 w-44 rounded-full bg-[#E6CBA4]/30 blur-3xl" />

        {/* Header */}
        <div className="glass-tahoe-header relative z-10 flex items-center justify-between px-5 py-4">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.18em] text-[#B87C81] uppercase">
              CORA — Nailsoffice
            </p>
            <h2 className="font-editorial text-2xl font-semibold text-[#2C221E]">
              {editingAppointment ? 'Editar Cita' : 'Nueva Cita'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="glass-tahoe-pill flex h-9 w-9 items-center justify-center rounded-full text-[#7A6B65] transition hover:text-[#2C221E]"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Form */}
        <form ref={formScrollRef} onSubmit={handleSubmit} className="relative z-10 flex-1 overflow-y-auto overflow-x-hidden px-4 py-3.5 space-y-3.5 sm:px-5 sm:py-4 sm:space-y-4">
          {errorMsg && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-[#E6A4A8] bg-[#FDF1F1]/85 px-4 py-3 text-sm text-[#8F3A3A] backdrop-blur-md">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Client Section */}
          <div className="glass-tahoe-card rounded-3xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold tracking-wider text-[#7A6B65] uppercase">
                Clienta
              </label>
              {!editingAppointment && (
                <button
                  type="button"
                  onClick={() => setIsNewClient((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#F7EAEB] px-3 py-1 text-xs font-semibold text-[#A6656A] transition hover:bg-[#EED9DB]"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {isNewClient ? 'Elegir existente' : 'Nueva clienta'}
                </button>
              )}
            </div>

            {isNewClient ? (
              <div className="space-y-2.5">
                <input
                  type="text"
                  required
                  placeholder="Nombre completo de la clienta *"
                  value={newClientName}
                  onChange={(e) => setNewClientName(e.target.value)}
                  className="w-full rounded-xl border border-[#E8DDD3] bg-[#FAF6F2] px-3.5 py-2.5 text-sm text-[#2C221E] placeholder-[#9E8F88] focus:border-[#C88A8E] focus:bg-white focus:outline-none"
                />
                <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2">
                  <input
                    type="tel"
                    placeholder="WhatsApp / Teléfono"
                    value={newClientPhone}
                    onChange={(e) => setNewClientPhone(e.target.value)}
                    className="w-full min-w-0 rounded-xl border border-[#E8DDD3] bg-[#FAF6F2] px-3.5 py-2.5 text-sm text-[#2C221E] placeholder-[#9E8F88] focus:border-[#C88A8E] focus:bg-white focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Instagram (@usuario)"
                    value={newClientIg}
                    onChange={(e) => setNewClientIg(e.target.value)}
                    className="w-full min-w-0 rounded-xl border border-[#E8DDD3] bg-[#FAF6F2] px-3.5 py-2.5 text-sm text-[#2C221E] placeholder-[#9E8F88] focus:border-[#C88A8E] focus:bg-white focus:outline-none"
                  />
                </div>
                <input
                  type="text"
                  placeholder="Notas del expediente (ej. alergias, forma favorita)"
                  value={newClientNotes}
                  onChange={(e) => setNewClientNotes(e.target.value)}
                  className="w-full rounded-xl border border-[#E8DDD3] bg-[#FAF6F2] px-3.5 py-2.5 text-sm text-[#2C221E] placeholder-[#9E8F88] focus:border-[#C88A8E] focus:bg-white focus:outline-none"
                />
              </div>
            ) : (
              <div className="space-y-2">
                {clients.length > 5 && (
                  <input
                    type="text"
                    placeholder="Buscar clienta por nombre o teléfono..."
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    className="w-full rounded-xl border border-[#E8DDD3] bg-[#FAF6F2] px-3.5 py-2 text-sm text-[#2C221E] placeholder-[#9E8F88] focus:border-[#C88A8E] focus:bg-white focus:outline-none"
                  />
                )}
                <select
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  className="w-full rounded-xl border border-[#E8DDD3] bg-[#FAF6F2] px-3.5 py-2.5 text-sm font-medium text-[#2C221E] focus:border-[#C88A8E] focus:bg-white focus:outline-none"
                >
                  {filteredClients.length === 0 ? (
                    <option value="">Sin coincidencias — crea una nueva clienta</option>
                  ) : (
                    filteredClients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.phone ? `· ${c.phone}` : ''}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}
          </div>

          {/* Date, Time & Duration Block */}
          <div className="glass-tahoe-card rounded-3xl p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold tracking-wider text-[#7A6B65] uppercase">
                Bloque de Cita
              </label>
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#F3ECE4] px-2.5 py-1 text-xs font-semibold text-[#2C221E]">
                <Clock className="h-3.5 w-3.5 shrink-0 text-[#C88A8E]" />
                {formatTime12h(startTime)} – {formatTime12h(endTime)}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <span className="mb-1 block text-xs text-[#7A6B65]">Día</span>
                <div className="relative">
                  <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C88A8E]" />
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="block w-full min-w-0 rounded-xl border border-[#E8DDD3] bg-[#FAF6F2] py-2.5 pl-9 pr-3 text-sm font-medium text-[#2C221E] focus:border-[#C88A8E] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
              <div className="min-w-0">
                <span className="mb-1 block text-xs text-[#7A6B65]">Hora de inicio</span>
                <input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="block w-full min-w-0 rounded-xl border border-[#E8DDD3] bg-[#FAF6F2] px-3.5 py-2.5 text-sm font-medium text-[#2C221E] focus:border-[#C88A8E] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {/* Duration presets */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs text-[#7A6B65]">
                  Duración aproximada ({formatDuration(durationMin)})
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setDurationMin((d) => Math.max(30, d - 15))}
                    className="rounded-lg border border-[#E8DDD3] px-2 py-0.5 text-xs font-semibold text-[#7A6B65] hover:bg-[#F3ECE4]"
                  >
                    -15m
                  </button>
                  <button
                    type="button"
                    onClick={() => setDurationMin((d) => Math.min(480, d + 15))}
                    className="rounded-lg border border-[#E8DDD3] px-2 py-0.5 text-xs font-semibold text-[#7A6B65] hover:bg-[#F3ECE4]"
                  >
                    +15m
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DURATION_PRESETS.map((mins) => {
                  const active = durationMin === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setDurationMin(mins)}
                      className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'bg-[#2C221E] text-white shadow-xs'
                          : 'bg-[#F3ECE4] text-[#7A6B65] hover:bg-[#E8DDD3]'
                      }`}
                    >
                      {formatDuration(mins)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Anti-overlap Conflict Warning */}
            {conflict.hasConflict && conflict.conflictingAppointment && (
              <div className="rounded-2xl border border-[#D98282] bg-[#FDF1F1] p-3.5 space-y-2.5">
                <div className="flex items-start gap-2 text-xs text-[#8F3A3A]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">
                      Horario bloqueado — se empalma con {conflictingClientName}
                    </p>
                    <p className="mt-0.5 opacity-90">
                      Cita ocupada de{' '}
                      {formatTime12h(conflict.conflictingAppointment.startTime)} a{' '}
                      {formatTime12h(
                        getEndTime(
                          conflict.conflictingAppointment.startTime,
                          conflict.conflictingAppointment.durationMin
                        )
                      )}{' '}
                      ({conflict.conflictingAppointment.nailTypeName}).
                    </p>
                  </div>
                </div>
                {conflict.suggestedSlots.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-[11px] font-semibold text-[#7A3535]">
                      Espacios disponibles ese día ({formatDuration(durationMin)}):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {conflict.suggestedSlots.map((slot) => (
                        <button
                          key={slot.startTime}
                          type="button"
                          onClick={() => setStartTime(slot.startTime)}
                          className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#2C221E] shadow-xs ring-1 ring-[#E8C8CB] transition hover:bg-[#F7EAEB]"
                        >
                          {formatTime12h(slot.startTime)} – {formatTime12h(slot.endTime)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Nail Type / Service */}
          <div className="glass-tahoe-card rounded-3xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold tracking-wider text-[#7A6B65] uppercase">
                Tipo de Uñas / Servicio
              </label>
              <button
                type="button"
                onClick={() => setShowQuickNailType((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#A6656A] hover:underline"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar tipo
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {activeNailTypes.map((nt) => {
                const selected = nailTypeId === nt.id || nailTypeName === nt.name;
                return (
                  <button
                    key={nt.id}
                    type="button"
                    onClick={() => handleSelectNailType(nt)}
                    className={`inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-semibold transition ${
                      selected
                        ? 'border-[#2C221E] bg-[#2C221E] text-white shadow-xs'
                        : 'border-[#E8DDD3] bg-[#FAF6F2] text-[#2C221E] hover:border-[#C88A8E]'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: nt.color }}
                    />
                    {nt.name}
                  </button>
                );
              })}
            </div>

            {showQuickNailType && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[#FAF6F2] p-2.5 border border-[#E8DDD3]">
                <input
                  type="text"
                  placeholder="Ej. Polygel, Press-on, Retiro..."
                  value={quickTypeName}
                  onChange={(e) => setQuickTypeName(e.target.value)}
                  className="min-w-[140px] flex-1 rounded-lg border border-[#E8DDD3] bg-white px-3 py-1.5 text-xs focus:border-[#C88A8E] focus:outline-none"
                />
                <input
                  type="number"
                  placeholder="$ Precio"
                  value={quickTypePrice}
                  onChange={(e) => setQuickTypePrice(e.target.value)}
                  className="w-24 rounded-lg border border-[#E8DDD3] bg-white px-2.5 py-1.5 text-xs focus:border-[#C88A8E] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCreateQuickNailType}
                  className="rounded-lg bg-[#C88A8E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#A6656A]"
                >
                  Guardar
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 pt-1 min-[360px]:grid-cols-2">
              <div className="min-w-0">
                <span className="mb-1 block text-xs text-[#7A6B65]">Precio (MXN)</span>
                <div className="relative">
                  <DollarSign className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C9A46B]" />
                  <input
                    type="number"
                    min="0"
                    step="10"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full min-w-0 rounded-xl border border-[#E8DDD3] bg-[#FAF6F2] py-2.5 pl-9 pr-3 text-sm font-semibold text-[#2C221E] focus:border-[#C88A8E] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
              <div className="min-w-0">
                <span className="mb-1 block text-xs text-[#7A6B65]">Estado</span>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as AppointmentStatus)}
                  className="w-full min-w-0 rounded-xl border border-[#E8DDD3] bg-[#FAF6F2] px-3 py-2.5 text-sm font-medium text-[#2C221E] focus:border-[#C88A8E] focus:bg-white focus:outline-none"
                >
                  <option value="scheduled">Agendada</option>
                  <option value="confirmed">Confirmada</option>
                  <option value="completed">Completada (Cobrada)</option>
                  <option value="cancelled">Cancelada</option>
                </select>
              </div>
            </div>

            {/* Anticipo (Deposit) Section */}
            <div className="rounded-2xl border border-[#E8DDD3] bg-[#FAF6F2] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2.5 select-none">
                  <input
                    type="checkbox"
                    checked={depositPaid}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setDepositPaid(checked);
                      if (checked && (!depositAmount || Number(depositAmount) === 0)) {
                        setDepositAmount('150');
                      }
                    }}
                    className="h-4.5 w-4.5 rounded-md border-[#D8C8BA] accent-[#2C221E]"
                  />
                  <div>
                    <span className="text-xs font-bold text-[#2C221E]">
                      Anticipo recibido
                    </span>
                    <p className="text-[11px] text-[#7A6B65]">
                      Marca si la clienta ya dio anticipo para apartar su cita
                    </p>
                  </div>
                </label>
                {depositPaid && (
                  <span className="shrink-0 rounded-full bg-[#EAF1E9] px-2.5 py-0.5 text-[10px] font-bold text-[#4F6B4C]">
                    Apartada
                  </span>
                )}
              </div>

              {depositPaid && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-[130px] flex-1">
                      <DollarSign className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C9A46B]" />
                      <input
                        type="number"
                        min="0"
                        step="10"
                        placeholder="Monto de anticipo"
                        value={depositAmount}
                        onChange={(e) => setDepositAmount(e.target.value)}
                        className="w-full min-w-0 rounded-xl border border-[#E8DDD3] bg-white py-2 pl-9 pr-3 text-sm font-semibold text-[#2C221E] focus:border-[#C88A8E] focus:outline-none"
                      />
                    </div>
                    <div className="flex shrink-0 gap-1">
                      {[100, 150, 200].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setDepositAmount(String(preset))}
                          className={`rounded-lg px-2.5 py-2 text-[11px] font-semibold transition ${
                            Number(depositAmount) === preset
                              ? 'bg-[#2C221E] text-white'
                              : 'bg-white text-[#7A6B65] border border-[#E8DDD3] hover:bg-[#F3ECE4]'
                          }`}
                        >
                          ${preset}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Live Balance Summary */}
              <div className="grid grid-cols-3 gap-2 border-t border-[#E8DDD3] pt-2.5 text-center">
                <div>
                  <p className="text-[10px] text-[#9E8F88]">Total</p>
                  <p className="text-xs font-bold text-[#2C221E]">
                    {formatCurrency(Number(price) || 0)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-[#9E8F88]">Anticipo</p>
                  <p className="text-xs font-bold text-[#4F6B4C]">
                    {formatCurrency(depositPaid ? Number(depositAmount) || 0 : 0)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-[#9E8F88]">Falta liquidar</p>
                  <p className="text-xs font-bold text-[#A6656A]">
                    {status === 'completed'
                      ? '$0 (Liquidada)'
                      : formatCurrency(
                          getRemainingBalance(
                            Number(price) || 0,
                            depositPaid,
                            Number(depositAmount) || 0,
                            status
                          )
                        )}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Design Notes & Reference Photos */}
          <div className="glass-tahoe-card rounded-3xl p-4 space-y-3.5">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[#7A6B65] uppercase">
                <Sparkles className="h-3.5 w-3.5 text-[#C9A46B]" />
                Detalles del diseño / Qué se va a hacer
              </label>
              <textarea
                rows={3}
                placeholder="Ej. Largo #2 punta almendra, base milky pink, efecto aura con francés delgado y cristales en anular..."
                value={designNotes}
                onChange={(e) => setDesignNotes(e.target.value)}
                className="w-full rounded-xl border border-[#E8DDD3] bg-[#FAF6F2] px-3.5 py-2.5 text-sm text-[#2C221E] placeholder-[#9E8F88] focus:border-[#C88A8E] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wider text-[#7A6B65] uppercase">
                  Imágenes de referencia ({existingPhotos.length + pendingFiles.length})
                </span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#F3ECE4] px-3 py-1.5 text-xs font-semibold text-[#2C221E] transition hover:bg-[#E8DDD3]"
                >
                  <Camera className="h-3.5 w-3.5 text-[#C88A8E]" />
                  Subir fotos
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleFilePick}
                  className="hidden"
                />
              </div>

              {existingPhotos.length === 0 && pendingFiles.length === 0 ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center rounded-2xl border border-dashed border-[#D8C8BA] bg-[#FAF6F2] py-5 text-center transition hover:border-[#C88A8E] hover:bg-[#F7EAEB]/40"
                >
                  <Camera className="mb-1.5 h-6 w-6 text-[#C88A8E]" />
                  <span className="text-xs font-medium text-[#7A6B65]">
                    Toca para subir fotos de inspiración o diseños previos
                  </span>
                  <span className="mt-0.5 text-[11px] text-[#9E8F88]">
                    Se guardan automáticamente en el expediente de la clienta
                  </span>
                </button>
              ) : (
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                  {existingPhotos.map((photo) => (
                    <div
                      key={photo.id}
                      className="group relative aspect-square overflow-hidden rounded-xl border border-[#E8DDD3] bg-[#F3ECE4]"
                    >
                      <img
                        src={photo.url}
                        alt="Referencia"
                        onClick={() => setLightboxUrl(photo.url)}
                        className="h-full w-full cursor-pointer object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => onDeletePhoto(photo)}
                        className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#2C221E]/75 text-white transition hover:bg-[#A6656A]"
                        aria-label="Eliminar foto"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {pendingFiles.map((item, idx) => (
                    <div
                      key={item.preview}
                      className="group relative aspect-square overflow-hidden rounded-xl border-2 border-[#C88A8E] bg-[#F3ECE4]"
                    >
                      <img
                        src={item.preview}
                        alt="Nueva referencia"
                        onClick={() => setLightboxUrl(item.preview)}
                        className="h-full w-full cursor-pointer object-cover"
                      />
                      <span className="absolute bottom-1 left-1 rounded-md bg-[#2C221E]/75 px-1.5 py-0.5 text-[10px] font-medium text-white">
                        Nueva
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#2C221E]/75 text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </form>

        {/* Footer Actions */}
        <div className="glass-tahoe-footer relative z-10 flex items-center justify-between gap-2.5 px-4 py-3 sm:px-5 sm:py-3.5">
          {editingAppointment && onDeleteAppointment ? (
            <button
              type="button"
              onClick={handleDelete}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2.5 text-xs font-semibold text-[#A65353] transition hover:bg-[#FDF1F1]/80"
            >
              <Trash2 className="h-4 w-4" />
              Eliminar
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="glass-tahoe-pill rounded-full px-4 py-2.5 text-xs font-semibold text-[#5E4F49] transition active:scale-[0.98]"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={saving || conflict.hasConflict}
              className="glass-tahoe-primary inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold text-white transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Check className="h-4 w-4" />
              {saving
                ? 'Guardando...'
                : editingAppointment
                  ? 'Guardar cambios'
                  : 'Agendar cita'}
            </button>
          </div>
        </div>
      </div>
    </div>

    {/* Photo Lightbox (sibling so closing never closes the AppointmentModal) */}
    {lightboxUrl && (
      <div
        onClick={(e) => {
          e.stopPropagation();
          setLightboxUrl(null);
        }}
        className="glass-backdrop fixed inset-0 z-[70] flex items-center justify-center p-5 pt-safe pb-safe"
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setLightboxUrl(null);
          }}
          className="glass-tahoe-pill fixed right-4 top-4 z-[75] flex h-10 w-10 items-center justify-center rounded-full text-[#2C221E] shadow-lg"
          aria-label="Cerrar imagen"
        >
          <X className="h-5 w-5" />
        </button>
        <img
          src={lightboxUrl}
          alt="Vista ampliada"
          onClick={(e) => e.stopPropagation()}
          className="max-h-[84dvh] max-w-full rounded-3xl border border-white/60 object-contain shadow-2xl"
        />
      </div>
    )}
    </>
  );
};
