import React, { useMemo, useState } from 'react';
import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import {
  ArrowLeft,
  AtSign,
  BellRing,
  CalendarPlus,
  Camera,
  ClipboardList,
  Clock,
  Edit3,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  formatCurrency,
  formatDuration,
  formatTime12h,
  getEndTime,
  getRemainingBalance,
  getStatusBadgeStyle,
  getStatusLabel,
} from '../lib/scheduleUtils';
import type {
  Appointment,
  AppointmentPhoto,
  Client,
  ClientFollowUp,
  FollowUpType,
} from '../types';

interface ClientsViewProps {
  clients: Client[];
  appointments: Appointment[];
  photos: AppointmentPhoto[];
  followUps: ClientFollowUp[];
  selectedClientId: string | null;
  onSelectClient: (clientId: string | null) => void;
  onSaveClient: (
    payload: Omit<Client, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<Client>;
  onDeleteClient: (id: string) => Promise<void>;
  onAddFollowUp: (payload: Omit<ClientFollowUp, 'id' | 'createdAt'>) => Promise<void>;
  onUpdateFollowUp: (
    id: string,
    updates: Pick<ClientFollowUp, 'note' | 'type' | 'date'>
  ) => Promise<void>;
  onDeleteFollowUp: (id: string) => Promise<void>;
  onDeletePhoto: (photo: AppointmentPhoto) => Promise<void>;
  onNewAppointmentForClient: (clientId: string) => void;
  onEditAppointment: (appointment: Appointment) => void;
}

const FOLLOW_UP_LABELS: Record<FollowUpType, { label: string; style: string }> = {
  general: { label: 'Seguimiento', style: 'bg-[#F3ECE4] text-[#5E4F49]' },
  retoque: { label: 'Retoque', style: 'bg-[#F7EAEB] text-[#A6656A]' },
  preferencia: { label: 'Preferencia', style: 'bg-[#EAF1E9] text-[#4F6B4C]' },
  alerta: { label: 'Alerta', style: 'bg-[#FDF1F1] text-[#8F3A3A]' },
};

export const ClientsView: React.FC<ClientsViewProps> = ({
  clients,
  appointments,
  photos,
  followUps,
  selectedClientId,
  onSelectClient,
  onSaveClient,
  onDeleteClient,
  onAddFollowUp,
  onUpdateFollowUp,
  onDeleteFollowUp,
  onDeletePhoto,
  onNewAppointmentForClient,
  onEditAppointment,
}) => {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'followup'>('all');
  const [showClientModal, setShowClientModal] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [instagram, setInstagram] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Follow-up form state
  const [followUpNote, setFollowUpNote] = useState('');
  const [followUpType, setFollowUpType] = useState<FollowUpType>('general');
  const [editingFollowUpId, setEditingFollowUpId] = useState<string | null>(null);
  const [editingFollowUpDate, setEditingFollowUpDate] = useState<string>('');
  const [savingFollowUp, setSavingFollowUp] = useState(false);

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) ?? null,
    [clients, selectedClientId]
  );

  const clientStatsMap = useMemo(() => {
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const map = new Map<
      string,
      {
        visits: number;
        totalSpent: number;
        lastService: string;
        lastVisitDate: string | null;
        photoCount: number;
        needsFollowUp: boolean;
      }
    >();
    for (const c of clients) {
      const dueByDate = Boolean(c.nextFollowUpDate && c.nextFollowUpDate <= todayStr);
      map.set(c.id, {
        visits: 0,
        totalSpent: 0,
        lastService: '',
        lastVisitDate: null,
        photoCount: 0,
        needsFollowUp: dueByDate,
      });
    }
    const sortedAppts = [...appointments].sort((a, b) =>
      `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`)
    );
    for (const a of sortedAppts) {
      const entry = map.get(a.clientId);
      if (!entry) continue;
      if (a.status !== 'cancelled') {
        entry.visits += 1;
        entry.totalSpent += a.price;
        if (!entry.lastService) entry.lastService = a.nailTypeName;
        if (!entry.lastVisitDate && a.date <= todayStr) {
          entry.lastVisitDate = a.date;
          const daysSince = differenceInCalendarDays(new Date(), parseISO(a.date));
          if (daysSince >= 18) entry.needsFollowUp = true;
        }
      }
    }
    for (const p of photos) {
      const entry = map.get(p.clientId);
      if (entry) entry.photoCount += 1;
    }
    return map;
  }, [clients, appointments, photos]);

  const followUpCount = useMemo(
    () =>
      clients.filter((c) => clientStatsMap.get(c.id)?.needsFollowUp).length,
    [clients, clientStatsMap]
  );

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...clients]
      .filter((c) => {
        if (filterMode === 'followup' && !clientStatsMap.get(c.id)?.needsFollowUp) {
          return false;
        }
        return (
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.instagram.toLowerCase().includes(q) ||
          c.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [clients, search, filterMode, clientStatsMap]);

  const openCreateModal = () => {
    setEditingClient(null);
    setName('');
    setPhone('');
    setInstagram('');
    setNotes('');
    setShowClientModal(true);
  };

  const openEditModal = (client: Client) => {
    setEditingClient(client);
    setName(client.name);
    setPhone(client.phone);
    setInstagram(client.instagram);
    setNotes(client.notes);
    setShowClientModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const saved = await onSaveClient({
        id: editingClient?.id,
        name: name.trim(),
        phone: phone.trim(),
        instagram: instagram.trim(),
        notes: notes.trim(),
      });
      setShowClientModal(false);
      onSelectClient(saved.id);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (client: Client) => {
    if (
      !window.confirm(
        `¿Eliminar el expediente de ${client.name} junto con sus citas y fotos?`
      )
    ) {
      return;
    }
    await onDeleteClient(client.id);
    onSelectClient(null);
  };

  const getWhatsAppUrl = (rawPhone: string, prefillText?: string) => {
    const digits = rawPhone.replace(/\D/g, '');
    if (!digits) return null;
    const full = digits.length === 10 ? `52${digits}` : digits;
    const query = prefillText ? `?text=${encodeURIComponent(prefillText)}` : '';
    return `https://wa.me/${full}${query}`;
  };

  const handleUpdateNextFollowUp = async (client: Client, nextDate: string) => {
    await onSaveClient({
      id: client.id,
      name: client.name,
      phone: client.phone,
      instagram: client.instagram,
      notes: client.notes,
      nextFollowUpDate: nextDate,
    });
  };

  const handleAddFollowUpSubmit = async (e: React.FormEvent, client: Client) => {
    e.preventDefault();
    if (!followUpNote.trim()) return;
    setSavingFollowUp(true);
    try {
      if (editingFollowUpId) {
        await onUpdateFollowUp(editingFollowUpId, {
          date: editingFollowUpDate || format(new Date(), 'yyyy-MM-dd'),
          type: followUpType,
          note: followUpNote.trim(),
        });
        setEditingFollowUpId(null);
        setEditingFollowUpDate('');
      } else {
        await onAddFollowUp({
          clientId: client.id,
          date: format(new Date(), 'yyyy-MM-dd'),
          type: followUpType,
          note: followUpNote.trim(),
        });
      }
      setFollowUpNote('');
    } finally {
      setSavingFollowUp(false);
    }
  };

  const startEditFollowUp = (fu: ClientFollowUp) => {
    setEditingFollowUpId(fu.id);
    setEditingFollowUpDate(fu.date);
    setFollowUpType(fu.type);
    setFollowUpNote(fu.note);
  };

  // ==================== CLIENT DETAIL (EXPEDIENTE) ====================
  if (selectedClient) {
    const clientAppts = appointments
      .filter((a) => a.clientId === selectedClient.id)
      .sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`));
    const clientPhotos = photos.filter((p) => p.clientId === selectedClient.id);
    const clientFollowUps = followUps.filter((f) => f.clientId === selectedClient.id);
    const stats = clientStatsMap.get(selectedClient.id) ?? {
      visits: 0,
      totalSpent: 0,
      lastService: '',
      lastVisitDate: null,
      photoCount: 0,
      needsFollowUp: false,
    };
    const waUrl = getWhatsAppUrl(selectedClient.phone);
    const firstName = selectedClient.name.split(' ')[0];
    const waFollowUpUrl = getWhatsAppUrl(
      selectedClient.phone,
      `Hola ${firstName} ✨ Soy de CORA Nailsoffice, paso a saludarte para saber cómo siguen tus uñas y ver si te gustaría apartar tu próximo retoque.`
    );

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => onSelectClient(null)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8DDD3] bg-white px-3.5 py-2 text-xs font-semibold text-[#2C221E] transition hover:bg-[#F3ECE4]"
          >
            <ArrowLeft className="h-4 w-4" />
            Todas las clientas
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openEditModal(selectedClient)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8DDD3] bg-white px-3 py-2 text-xs font-semibold text-[#7A6B65] hover:bg-[#F3ECE4]"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Editar
            </button>
            <button
              type="button"
              onClick={() => handleDelete(selectedClient)}
              className="inline-flex items-center gap-1 rounded-xl border border-[#E8DDD3] bg-white px-3 py-2 text-xs font-semibold text-[#A65353] hover:bg-[#FDF1F1]"
              aria-label="Eliminar clienta"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Client Profile Hero Card */}
        <div className="rounded-3xl border border-[#E8DDD3] bg-white p-5 shadow-xs">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#F7EAEB] font-editorial text-2xl font-bold text-[#A6656A]">
                {selectedClient.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <p className="text-[11px] font-semibold tracking-wider text-[#C88A8E] uppercase">
                  Expediente de Clienta
                </p>
                <h2 className="font-editorial text-2xl font-semibold text-[#2C221E]">
                  {selectedClient.name}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#7A6B65]">
                  {selectedClient.phone && (
                    <span className="inline-flex items-center gap-1">
                      <Phone className="h-3.5 w-3.5 text-[#C88A8E]" />
                      {selectedClient.phone}
                    </span>
                  )}
                  {selectedClient.instagram && (
                    <span className="inline-flex items-center gap-1">
                      <AtSign className="h-3.5 w-3.5 text-[#C88A8E]" />
                      {selectedClient.instagram}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {waUrl && (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBE0C8] bg-[#EAF1E9] px-3.5 py-2.5 text-xs font-semibold text-[#4F6B4C] transition hover:bg-[#DCE9DA]"
                >
                  <MessageCircle className="h-4 w-4" />
                  WhatsApp
                </a>
              )}
              <button
                type="button"
                onClick={() => onNewAppointmentForClient(selectedClient.id)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2C221E] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#42342E]"
              >
                <CalendarPlus className="h-4 w-4" />
                Agendar cita
              </button>
            </div>
          </div>

          {/* Summary KPIs */}
          <div className="mt-5 grid grid-cols-3 gap-2.5 border-t border-[#EFE7DF] pt-4">
            <div className="rounded-2xl bg-[#FAF6F2] p-3 text-center">
              <p className="text-[11px] text-[#9E8F88]">Citas</p>
              <p className="mt-0.5 text-lg font-bold text-[#2C221E]">{stats.visits}</p>
            </div>
            <div className="rounded-2xl bg-[#FAF6F2] p-3 text-center">
              <p className="text-[11px] text-[#9E8F88]">Total acumulado</p>
              <p className="mt-0.5 text-lg font-bold text-[#2C221E]">
                {formatCurrency(stats.totalSpent)}
              </p>
            </div>
            <div className="rounded-2xl bg-[#FAF6F2] p-3 text-center">
              <p className="text-[11px] text-[#9E8F88]">Fotos ref.</p>
              <p className="mt-0.5 text-lg font-bold text-[#2C221E]">
                {clientPhotos.length}
              </p>
            </div>
          </div>

          {/* Permanent Client Notes */}
          <div className="mt-4 rounded-2xl bg-[#FAF6F2] p-3.5">
            <p className="text-[11px] font-semibold tracking-wider text-[#7A6B65] uppercase">
              Notas del expediente (preferencias, forma, alergias)
            </p>
            <p className="mt-1 text-sm text-[#2C221E]">
              {selectedClient.notes || 'Sin notas registradas aún. Toca "Editar" para agregar detalles.'}
            </p>
          </div>
        </div>

        {/* Client Follow-Up & Refill Tracking (Local Storage) */}
        <div className="rounded-3xl border border-[#E8DDD3] bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-[#C88A8E]" />
              <div>
                <h3 className="font-editorial text-xl font-semibold text-[#2C221E]">
                  Seguimiento de Clienta
                </h3>
                <p className="text-xs text-[#9E8F88]">
                  Programa recordatorio de retoque y registra cómo le fue con su último set
                </p>
              </div>
            </div>
            {waFollowUpUrl && (
              <a
                href={waFollowUpUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBE0C8] bg-[#EAF1E9] px-3 py-2 text-xs font-semibold text-[#4F6B4C] transition hover:bg-[#DCE9DA]"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Mensaje de seguimiento
              </a>
            )}
          </div>

          {/* Next Follow-up / Refill Date */}
          <div className="flex flex-col gap-2.5 rounded-2xl border border-[#E8DDD3] bg-[#FAF6F2] p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <BellRing className="h-4 w-4 shrink-0 text-[#C88A8E]" />
              <div>
                <p className="text-xs font-bold text-[#2C221E]">
                  Próximo seguimiento / retoque
                </p>
                <p className="text-[11px] text-[#7A6B65]">
                  {stats.lastVisitDate
                    ? `Última visita: ${format(parseISO(stats.lastVisitDate), "d 'de' MMM", { locale: es })} (hace ${differenceInCalendarDays(new Date(), parseISO(stats.lastVisitDate))} días)`
                    : 'Sin visitas previas registradas'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="date"
                value={selectedClient.nextFollowUpDate ?? ''}
                onChange={(e) =>
                  handleUpdateNextFollowUp(selectedClient, e.target.value)
                }
                className="rounded-xl border border-[#E8DDD3] bg-white px-3 py-1.5 text-xs font-semibold text-[#2C221E] focus:border-[#C88A8E] focus:outline-none"
              />
              {[
                { label: '+15d', days: 15 },
                { label: '+21d', days: 21 },
                { label: '+30d', days: 30 },
              ].map((opt) => (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() =>
                    handleUpdateNextFollowUp(
                      selectedClient,
                      format(addDays(new Date(), opt.days), 'yyyy-MM-dd')
                    )
                  }
                  className="rounded-xl border border-[#E8DDD3] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#7A6B65] transition hover:border-[#C88A8E] hover:text-[#2C221E]"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Add Follow-up Log Entry */}
          <form
            onSubmit={(e) => handleAddFollowUpSubmit(e, selectedClient)}
            className="space-y-2.5"
          >
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(FOLLOW_UP_LABELS) as FollowUpType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFollowUpType(t)}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                    followUpType === t
                      ? 'bg-[#2C221E] text-white'
                      : 'bg-[#F3ECE4] text-[#7A6B65] hover:bg-[#E8DDD3]'
                  }`}
                >
                  {FOLLOW_UP_LABELS[t].label}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Ej. Retención perfecta a las 3 semanas, le gustó base rubber..."
                value={followUpNote}
                onChange={(e) => setFollowUpNote(e.target.value)}
                className="flex-1 rounded-xl border border-[#E8DDD3] bg-[#FAF6F2] px-3.5 py-2.5 text-xs text-[#2C221E] placeholder-[#9E8F88] focus:border-[#C88A8E] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingFollowUp || !followUpNote.trim()}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#2C221E] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#42342E] disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" />
                {editingFollowUpId ? 'Actualizar' : 'Agregar'}
              </button>
              {editingFollowUpId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingFollowUpId(null);
                    setEditingFollowUpDate('');
                    setFollowUpNote('');
                  }}
                  className="rounded-xl border border-[#E8DDD3] px-3 py-2.5 text-xs font-semibold text-[#7A6B65] hover:bg-[#F3ECE4]"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>

          {/* Follow-up Timeline */}
          {clientFollowUps.length === 0 ? (
            <p className="py-2 text-center text-xs text-[#9E8F88]">
              Aún no hay notas en la bitácora de seguimiento.
            </p>
          ) : (
            <div className="space-y-2">
              {clientFollowUps.map((fu) => (
                <div
                  key={fu.id}
                  className="flex items-start justify-between gap-2 rounded-2xl border border-[#EFE7DF] bg-[#FAF6F2]/70 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${FOLLOW_UP_LABELS[fu.type].style}`}
                      >
                        {FOLLOW_UP_LABELS[fu.type].label}
                      </span>
                      <span className="text-[10px] capitalize text-[#9E8F88]">
                        {format(parseISO(fu.date), "d 'de' MMM yyyy", { locale: es })}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#2C221E]">{fu.note}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEditFollowUp(fu)}
                      className="rounded-lg p-1 text-[#9E8F88] transition hover:bg-[#F3ECE4] hover:text-[#2C221E]"
                      aria-label="Editar nota"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteFollowUp(fu.id)}
                      className="rounded-lg p-1 text-[#9E8F88] transition hover:bg-[#FDF1F1] hover:text-[#A65353]"
                      aria-label="Eliminar nota"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Reference Photos Gallery */}
        <div className="rounded-3xl border border-[#E8DDD3] bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-editorial text-xl font-semibold text-[#2C221E]">
              <Camera className="h-4 w-4 text-[#C88A8E]" />
              Galería de Referencias ({clientPhotos.length})
            </h3>
          </div>

          {clientPhotos.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[#DFD2C6] bg-[#FAF6F2] py-6 text-center text-xs text-[#9E8F88]">
              Aún no hay fotos de referencia. Puedes subirlas al crear o editar cualquiera de sus citas.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
              {clientPhotos.map((photo) => (
                <div
                  key={photo.id}
                  className="group relative aspect-square overflow-hidden rounded-2xl border border-[#E8DDD3] bg-[#F3ECE4]"
                >
                  <img
                    src={photo.url}
                    alt="Referencia de uñas"
                    onClick={() => setLightboxUrl(photo.url)}
                    className="h-full w-full cursor-pointer object-cover transition hover:opacity-90"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('¿Eliminar esta foto de referencia?')) {
                        onDeletePhoto(photo);
                      }
                    }}
                    className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#2C221E]/75 text-white transition hover:bg-[#A65353]"
                    aria-label="Eliminar foto"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Appointment History */}
        <div className="rounded-3xl border border-[#E8DDD3] bg-white p-5 shadow-xs">
          <h3 className="mb-3 font-editorial text-xl font-semibold text-[#2C221E]">
            Historial de Citas ({clientAppts.length})
          </h3>

          {clientAppts.length === 0 ? (
            <p className="py-4 text-center text-xs text-[#9E8F88]">
              Esta clienta aún no tiene citas registradas.
            </p>
          ) : (
            <div className="space-y-2.5">
              {clientAppts.map((appt) => {
                const apptPhotos = photos.filter((p) => p.appointmentId === appt.id);
                return (
                  <div
                    key={appt.id}
                    onClick={() => onEditAppointment(appt)}
                    className="cursor-pointer rounded-2xl border border-[#E8DDD3] bg-[#FAF6F2]/70 p-4 transition hover:border-[#C88A8E] hover:bg-white"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold capitalize text-[#2C221E]">
                            {format(parseISO(appt.date), "EEE d 'de' MMM yyyy", {
                              locale: es,
                            })}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getStatusBadgeStyle(
                              appt.status
                            )}`}
                          >
                            {getStatusLabel(appt.status)}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#7A6B65]">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-[#C88A8E]" />
                            {formatTime12h(appt.startTime)} –{' '}
                            {formatTime12h(getEndTime(appt.startTime, appt.durationMin))} (
                            {formatDuration(appt.durationMin)})
                          </span>
                          <span className="inline-flex items-center gap-1 font-semibold text-[#A6656A]">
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
                          <p className="mt-0.5 text-[10px] font-semibold">
                            {appt.status === 'completed' ? (
                              <span className="text-[#4F6B4C]">Liquidada</span>
                            ) : appt.depositPaid && appt.depositAmount > 0 ? (
                              <span className="text-[#4F6B4C]">
                                ✓ Ant. {formatCurrency(appt.depositAmount)} · Falta{' '}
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
                              <span className="text-[#8C6D3F]">
                                Sin anticipo · Falta {formatCurrency(appt.price)}
                              </span>
                            )}
                          </p>
                        )}
                      </div>
                    </div>

                    {appt.designNotes && (
                      <p className="mt-2 text-xs text-[#5E4F49]">{appt.designNotes}</p>
                    )}

                    {apptPhotos.length > 0 && (
                      <div className="mt-2.5 flex gap-2 overflow-x-auto no-scrollbar">
                        {apptPhotos.map((p) => (
                          <img
                            key={p.id}
                            src={p.url}
                            alt="Ref"
                            onClick={(e) => {
                              e.stopPropagation();
                              setLightboxUrl(p.url);
                            }}
                            className="h-14 w-14 shrink-0 rounded-xl border border-[#E8DDD3] object-cover"
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Lightbox */}
        {lightboxUrl && (
          <div
            onClick={() => setLightboxUrl(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          >
            <img
              src={lightboxUrl}
              alt="Referencia ampliada"
              className="max-h-[88dvh] max-w-full rounded-2xl object-contain"
            />
          </div>
        )}

        {/* Edit Client Modal */}
        {showClientModal && (
          <ClientFormModal
            editingClient={editingClient}
            name={name}
            phone={phone}
            instagram={instagram}
            notes={notes}
            saving={saving}
            onChangeName={setName}
            onChangePhone={setPhone}
            onChangeInstagram={setInstagram}
            onChangeNotes={setNotes}
            onClose={() => setShowClientModal(false)}
            onSubmit={handleSave}
          />
        )}
      </div>
    );
  }

  // ==================== CLIENTS DIRECTORY LIST ====================
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#C88A8E] uppercase">
            Expedientes
          </p>
          <h2 className="font-editorial text-2xl font-semibold text-[#2C221E]">
            Tus Clientas ({clients.length})
          </h2>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2C221E] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#42342E]"
        >
          <Plus className="h-4 w-4" />
          Nueva clienta
        </button>
      </div>

      {/* Search & Follow-Up Filter Bar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9E8F88]" />
          <input
            type="text"
            placeholder="Buscar por nombre, teléfono, Instagram o notas..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-2xl border border-[#E8DDD3] bg-white py-3 pl-10 pr-4 text-sm text-[#2C221E] placeholder-[#9E8F88] shadow-2xs focus:border-[#C88A8E] focus:outline-none"
          />
        </div>
        <div className="inline-flex self-start rounded-2xl border border-[#E8DDD3] bg-[#F3ECE4] p-1 sm:self-auto">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              filterMode === 'all'
                ? 'bg-white text-[#2C221E] shadow-2xs'
                : 'text-[#7A6B65] hover:text-[#2C221E]'
            }`}
          >
            Todas ({clients.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('followup')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              filterMode === 'followup'
                ? 'bg-white text-[#A6656A] shadow-2xs'
                : 'text-[#7A6B65] hover:text-[#2C221E]'
            }`}
          >
            <BellRing className="h-3.5 w-3.5" />
            Seguimiento ({followUpCount})
          </button>
        </div>
      </div>

      {filteredClients.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#DFD2C6] bg-white/70 py-12 text-center">
          <User className="mx-auto mb-2 h-8 w-8 text-[#C88A8E]" />
          <p className="text-sm font-semibold text-[#2C221E]">
            No se encontraron clientas
          </p>
          <p className="mt-1 text-xs text-[#9E8F88]">
            Registra tu primera clienta para llevar su expediente y fotos de referencia.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {filteredClients.map((client) => {
            const stats = clientStatsMap.get(client.id);
            return (
              <div
                key={client.id}
                onClick={() => onSelectClient(client.id)}
                className="flex cursor-pointer flex-col justify-between gap-3 rounded-2xl border border-[#E8DDD3] bg-white p-4 text-left shadow-2xs transition hover:border-[#C88A8E] hover:shadow-sm"
              >
                <div className="flex items-start gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#F7EAEB] font-editorial text-xl font-bold text-[#A6656A]">
                    {client.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="truncate text-sm font-bold text-[#2C221E]">
                        {client.name}
                      </h3>
                      <span className="shrink-0 text-xs font-bold text-[#2C221E]">
                        {formatCurrency(stats?.totalSpent ?? 0)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#7A6B65]">
                      <span>
                        {stats?.visits ?? 0}{' '}
                        {(stats?.visits ?? 0) === 1 ? 'cita' : 'citas'}
                      </span>
                      {stats?.lastService && (
                        <>
                          <span>·</span>
                          <span className="font-medium text-[#A6656A]">
                            {stats.lastService}
                          </span>
                        </>
                      )}
                      {(stats?.photoCount ?? 0) > 0 && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-0.5">
                            <Camera className="h-3 w-3" />
                            {stats?.photoCount}
                          </span>
                        </>
                      )}
                    </div>
                    {client.notes && (
                      <p className="mt-1.5 line-clamp-1 text-xs text-[#9E8F88]">
                        {client.notes}
                      </p>
                    )}
                    {(stats?.needsFollowUp || client.nextFollowUpDate) && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {stats?.needsFollowUp ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#F7EAEB] px-2.5 py-0.5 text-[10px] font-semibold text-[#A6656A]">
                            <BellRing className="h-3 w-3" />
                            Seguimiento pendiente
                          </span>
                        ) : client.nextFollowUpDate ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#F3ECE4] px-2.5 py-0.5 text-[10px] font-medium text-[#7A6B65]">
                            Próximo retoque:{' '}
                            {format(parseISO(client.nextFollowUpDate), "d MMM", {
                              locale: es,
                            })}
                          </span>
                        ) : null}
                      </div>
                    )}
                  </div>
                </div>

                {/* Quick CRUD actions on Client Card */}
                <div className="flex items-center justify-end gap-1.5 border-t border-[#EFE7DF] pt-2.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onNewAppointmentForClient(client.id);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#FAF6F2] px-2.5 py-1 text-[11px] font-semibold text-[#2C221E] transition hover:bg-[#F3ECE4]"
                  >
                    <CalendarPlus className="h-3 w-3 text-[#C88A8E]" />
                    Citar
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openEditModal(client);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#FAF6F2] px-2.5 py-1 text-[11px] font-semibold text-[#7A6B65] transition hover:bg-[#F3ECE4] hover:text-[#2C221E]"
                  >
                    <Edit3 className="h-3 w-3" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(client);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl px-2 py-1 text-[11px] font-semibold text-[#A65353] transition hover:bg-[#FDF1F1]"
                    aria-label="Eliminar clienta"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showClientModal && (
        <ClientFormModal
          editingClient={editingClient}
          name={name}
          phone={phone}
          instagram={instagram}
          notes={notes}
          saving={saving}
          onChangeName={setName}
          onChangePhone={setPhone}
          onChangeInstagram={setInstagram}
          onChangeNotes={setNotes}
          onClose={() => setShowClientModal(false)}
          onSubmit={handleSave}
        />
      )}
    </div>
  );
};

interface ClientFormModalProps {
  editingClient: Client | null;
  name: string;
  phone: string;
  instagram: string;
  notes: string;
  saving: boolean;
  onChangeName: (v: string) => void;
  onChangePhone: (v: string) => void;
  onChangeInstagram: (v: string) => void;
  onChangeNotes: (v: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

const ClientFormModal: React.FC<ClientFormModalProps> = ({
  editingClient,
  name,
  phone,
  instagram,
  notes,
  saving,
  onChangeName,
  onChangePhone,
  onChangeInstagram,
  onChangeNotes,
  onClose,
  onSubmit,
}) => (
  <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#2C221E]/45 backdrop-blur-xs sm:items-center sm:p-4">
    <div className="w-full max-w-md overflow-hidden rounded-t-3xl border border-[#E8DDD3] bg-[#FAF6F2] shadow-2xl sm:rounded-3xl">
      <div className="flex items-center justify-between border-b border-[#E8DDD3] bg-white px-5 py-4">
        <h3 className="font-editorial text-2xl font-semibold text-[#2C221E]">
          {editingClient ? 'Editar Expediente' : 'Nueva Clienta'}
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F3ECE4] text-[#7A6B65]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <form onSubmit={onSubmit} className="space-y-3.5 p-5 pb-safe">
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#7A6B65]">
            Nombre completo *
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => onChangeName(e.target.value)}
            placeholder="Ej. Valeria Mendoza"
            className="w-full rounded-xl border border-[#E8DDD3] bg-white px-3.5 py-2.5 text-sm focus:border-[#C88A8E] focus:outline-none"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#7A6B65]">
              WhatsApp / Teléfono
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => onChangePhone(e.target.value)}
              placeholder="55 1234 5678"
              className="w-full rounded-xl border border-[#E8DDD3] bg-white px-3.5 py-2.5 text-sm focus:border-[#C88A8E] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#7A6B65]">
              Instagram
            </label>
            <input
              type="text"
              value={instagram}
              onChange={(e) => onChangeInstagram(e.target.value)}
              placeholder="@usuario"
              className="w-full rounded-xl border border-[#E8DDD3] bg-white px-3.5 py-2.5 text-sm focus:border-[#C88A8E] focus:outline-none"
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#7A6B65]">
            Notas del expediente
          </label>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => onChangeNotes(e.target.value)}
            placeholder="Forma favorita, largo habitual, sensibilidad en cutícula, tonos preferidos..."
            className="w-full rounded-xl border border-[#E8DDD3] bg-white px-3.5 py-2.5 text-sm focus:border-[#C88A8E] focus:outline-none"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2.5 text-xs font-semibold text-[#7A6B65] hover:bg-[#E8DDD3]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-[#2C221E] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#42342E] disabled:opacity-50"
          >
            {saving ? 'Guardando...' : 'Guardar'}
          </button>
        </div>
      </form>
    </div>
  </div>
);
