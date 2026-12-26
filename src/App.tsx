import React, { useCallback, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { format } from 'date-fns';
import {
  BarChart3,
  CalendarDays,
  LogOut,
  Plus,
  Settings,
  Sparkles,
  Users,
} from 'lucide-react';
import { getSupabaseClient } from './lib/supabase';
import {
  deleteAppointment,
  deleteAppointmentPhoto,
  deleteClient,
  deleteNailType,
  loadAllData,
  loadProfile,
  notifyStudioSync,
  saveAppointment,
  saveClient,
  saveNailType,
  subscribeToStudioChanges,
  uploadAppointmentPhoto,
} from './lib/repository';
import { AgendaView } from './components/AgendaView';
import { AppointmentModal } from './components/AppointmentModal';
import { AuthGate } from './components/AuthGate';
import { ClientsView } from './components/ClientsView';
import { useGlassDialog } from './components/GlassDialogContext';
import { MetricsView } from './components/MetricsView';
import { SettingsView } from './components/SettingsView';
import type {
  AppTab,
  Appointment,
  AppointmentPhoto,
  Client,
  NailType,
  UserProfile,
} from './types';

const NAV_ITEMS: { id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'agenda', label: 'Agenda', icon: CalendarDays },
  { id: 'clients', label: 'Clientas', icon: Users },
  { id: 'metrics', label: 'Métricas', icon: BarChart3 },
  { id: 'settings', label: 'Ajustes', icon: Settings },
];

export function App() {
  const { confirm } = useGlassDialog();

  // Authentication & Onboarding state
  const [authLoading, setAuthLoading] = useState(true);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>('agenda');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [nailTypes, setNailTypes] = useState<NailType[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [photos, setPhotos] = useState<AppointmentPhoto[]>([]);

  // Selected client in Expedientes
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);

  // Appointment Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAppt, setEditingAppt] = useState<Appointment | null>(null);
  const [modalDate, setModalDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [modalStartTime, setModalStartTime] = useState('10:00');
  const [modalClientId, setModalClientId] = useState('');

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2800);
  }, []);

  const clearInMemoryState = useCallback(() => {
    setNailTypes([]);
    setClients([]);
    setAppointments([]);
    setPhotos([]);
    setSelectedClientId(null);
    setModalOpen(false);
  }, []);

  const handleSignOut = useCallback(async () => {
    const sb = getSupabaseClient();
    await sb.auth.signOut();
    setAuthUser(null);
    setProfile(null);
    setIsPasswordRecovery(false);
    clearInMemoryState();
  }, [clearInMemoryState]);

  const handleSignOutWithConfirm = useCallback(async () => {
    const ok = await confirm({
      title: 'Cerrar sesión',
      message: '¿Deseas cerrar tu sesión en este dispositivo?',
      confirmLabel: 'Cerrar sesión',
      cancelLabel: 'Cancelar',
      tone: 'primary',
    });
    if (ok) {
      await handleSignOut();
    }
  }, [confirm, handleSignOut]);

  // Listen to Supabase Auth session & email verification state
  useEffect(() => {
    const sb = getSupabaseClient();
    let mounted = true;

    const hydrateSession = async (user: User | null) => {
      if (!mounted) return;
      if (!user || !user.email_confirmed_at) {
        setAuthUser(null);
        setProfile(null);
        clearInMemoryState();
        setAuthLoading(false);
        return;
      }
      setAuthUser(user);
      try {
        const loadedProfile = await loadProfile(user);
        if (mounted) setProfile(loadedProfile);
      } catch {
        if (mounted) setProfile(null);
      } finally {
        if (mounted) setAuthLoading(false);
      }
    };

    sb.auth.getSession().then(({ data }) => {
      hydrateSession(data.session?.user ?? null);
    });

    const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }
      if (event === 'SIGNED_OUT') {
        setIsPasswordRecovery(false);
      }
      // Clean PKCE ?code= or hash tokens from URL after email verification redirect
      if (
        (event === 'SIGNED_IN' || event === 'USER_UPDATED') &&
        (window.location.search.includes('code=') ||
          window.location.hash.includes('access_token='))
      ) {
        try {
          window.history.replaceState(
            {},
            document.title,
            `${window.location.origin}${window.location.pathname}`
          );
        } catch {
          // ignore
        }
      }
      hydrateSession(session?.user ?? null);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [clearInMemoryState]);

  const refreshData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setLoadError(null);
    try {
      const data = await loadAllData();
      setNailTypes(data.nailTypes);
      setClients(data.clients);
      setAppointments(data.appointments);
      setPhotos(data.photos);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'No se pudieron cargar los datos del estudio.'
      );
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const isFullyAuthorized = Boolean(
    authUser &&
      authUser.email_confirmed_at &&
      profile?.isActive &&
      profile?.onboardingCompleted &&
      !isPasswordRecovery
  );

  useEffect(() => {
    if (!isFullyAuthorized) return;
    refreshData(false);
    const unsubscribe = subscribeToStudioChanges(() => {
      refreshData(true);
    });
    return () => {
      unsubscribe();
    };
  }, [isFullyAuthorized, refreshData]);

  // ---- Modal Openers ----

  const openNewAppointment = (date: string, startTime = '10:00', clientId = '') => {
    setEditingAppt(null);
    setModalDate(date);
    setModalStartTime(startTime);
    setModalClientId(clientId);
    setModalOpen(true);
  };

  const openEditAppointment = (appt: Appointment) => {
    setEditingAppt(appt);
    setModalDate(appt.date);
    setModalStartTime(appt.startTime);
    setModalClientId(appt.clientId);
    setModalOpen(true);
  };

  const openClientRecord = (clientId: string) => {
    setSelectedClientId(clientId);
    setActiveTab('clients');
  };

  // ---- Data Mutations ----

  const handleSaveAppointment = async (
    payload: Omit<Appointment, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    pendingFiles: File[],
    newClient?: { name: string; phone: string; instagram: string; notes: string }
  ) => {
    let resolvedClientId = payload.clientId;
    if (newClient) {
      const createdClient = await saveClient(newClient);
      resolvedClientId = createdClient.id;
      setClients((prev) => [...prev, createdClient]);
    }

    const savedAppt = await saveAppointment({
      ...payload,
      clientId: resolvedClientId,
    });

    setAppointments((prev) => {
      const exists = prev.some((a) => a.id === savedAppt.id);
      return exists
        ? prev.map((a) => (a.id === savedAppt.id ? savedAppt : a))
        : [...prev, savedAppt];
    });

    if (pendingFiles.length > 0) {
      const uploaded: AppointmentPhoto[] = [];
      for (const file of pendingFiles) {
        const photo = await uploadAppointmentPhoto(
          file,
          savedAppt.id,
          resolvedClientId
        );
        uploaded.push(photo);
      }
      setPhotos((prev) => [...uploaded, ...prev]);
    }

    notifyStudioSync('appointments');
    showToast(payload.id ? 'Cita actualizada' : 'Cita agendada correctamente');
  };

  const handleDeleteAppointment = async (id: string) => {
    await deleteAppointment(id);
    setAppointments((prev) => prev.filter((a) => a.id !== id));
    setPhotos((prev) => prev.filter((p) => p.appointmentId !== id));
    notifyStudioSync('appointments');
    showToast('Cita eliminada');
  };

  const handleDeletePhoto = async (photo: AppointmentPhoto) => {
    await deleteAppointmentPhoto(photo);
    setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
    notifyStudioSync('photos');
    showToast('Foto eliminada');
  };

  const handleSaveClient = async (
    payload: Omit<Client, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => {
    const saved = await saveClient(payload);
    setClients((prev) => {
      const exists = prev.some((c) => c.id === saved.id);
      return exists ? prev.map((c) => (c.id === saved.id ? saved : c)) : [...prev, saved];
    });
    notifyStudioSync('clients');
    showToast(payload.id ? 'Expediente actualizado' : 'Clienta registrada');
    return saved;
  };

  const handleDeleteClient = async (id: string) => {
    await deleteClient(id);
    setClients((prev) => prev.filter((c) => c.id !== id));
    setAppointments((prev) => prev.filter((a) => a.clientId !== id));
    setPhotos((prev) => prev.filter((p) => p.clientId !== id));
    notifyStudioSync('clients');
    showToast('Expediente eliminado');
  };

  const handleQuickCompleteAppointment = async (appt: Appointment) => {
    const saved = await saveAppointment({
      id: appt.id,
      clientId: appt.clientId,
      nailTypeId: appt.nailTypeId,
      nailTypeName: appt.nailTypeName,
      date: appt.date,
      startTime: appt.startTime,
      durationMin: appt.durationMin,
      price: appt.price,
      depositPaid: appt.depositPaid,
      depositAmount: appt.depositAmount,
      status: 'completed',
      designNotes: appt.designNotes,
    });
    setAppointments((prev) => prev.map((a) => (a.id === saved.id ? saved : a)));
    notifyStudioSync('appointments');
    showToast('Cita marcada como liquidada');
  };

  const handleSaveNailType = async (
    payload: Omit<NailType, 'id' | 'createdAt'> & { id?: string }
  ) => {
    const saved = await saveNailType(payload);
    setNailTypes((prev) => {
      const exists = prev.some((n) => n.id === saved.id);
      return exists ? prev.map((n) => (n.id === saved.id ? saved : n)) : [...prev, saved];
    });
    notifyStudioSync('nail_types');
    showToast(payload.id ? 'Servicio actualizado' : 'Nuevo tipo de uñas agregado');
  };

  const handleQuickAddNailType = async (
    name: string,
    durationMin: number,
    price: number
  ): Promise<NailType> => {
    const palette = ['#C88A8E', '#B5896B', '#7E967B', '#C9A46B', '#8F7A8C'];
    const color = palette[nailTypes.length % palette.length];
    const saved = await saveNailType({
      name,
      defaultDurationMin: durationMin,
      defaultPrice: price,
      color,
      isActive: true,
    });
    setNailTypes((prev) => [...prev, saved]);
    notifyStudioSync('nail_types');
    showToast(`"${saved.name}" agregado al catálogo`);
    return saved;
  };

  const handleDeleteNailType = async (id: string) => {
    await deleteNailType(id);
    setNailTypes((prev) => prev.filter((n) => n.id !== id));
    notifyStudioSync('nail_types');
    showToast('Servicio eliminado');
  };

  // ==================== STRICT SECURITY ACCESS GATE ====================
  if (authLoading) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[#FAF6F2] text-[#2C221E]">
        <img
          src="./icon-192.png"
          alt="CORA Nailsoffice"
          className="mb-3 h-14 w-14 animate-pulse rounded-2xl object-cover shadow-md"
        />
        <p className="font-editorial text-xl text-[#2C221E]">
          Verificando acceso seguro...
        </p>
      </div>
    );
  }

  if (isPasswordRecovery) {
    return (
      <AuthGate
        isPasswordRecovery
        onPasswordUpdated={() => {
          setIsPasswordRecovery(false);
          showToast('Contraseña actualizada');
        }}
      />
    );
  }

  if (!authUser || !authUser.email_confirmed_at) {
    return <AuthGate />;
  }

  if (profile && !profile.isActive) {
    return <AuthGate isRevoked onSignOut={handleSignOut} />;
  }

  if (!profile || !profile.onboardingCompleted) {
    return (
      <AuthGate
        pendingOnboardingUser={authUser}
        pendingProfile={profile}
        onOnboardingComplete={(updated) => {
          setProfile(updated);
          showToast('¡Bienvenida a CORA Nailsoffice!');
        }}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <div className="min-h-dvh bg-[#FAF6F2] text-[#2C221E] md:flex">
      {/* ==================== DESKTOP SIDEBAR ==================== */}
      <aside className="hidden md:flex md:w-64 md:shrink-0 md:flex-col md:border-r md:border-[#E8DDD3] md:bg-white/85 md:backdrop-blur-md md:sticky md:top-0 md:h-dvh">
        <div className="px-6 pt-7 pb-5">
          <div className="flex items-center gap-2.5">
            <img
              src="./icon-192.png"
              alt="CORA Nailsoffice"
              className="h-10 w-10 rounded-2xl object-cover shadow-xs"
            />
            <div>
              <h1 className="font-editorial text-2xl font-bold leading-none tracking-wide text-[#2C221E]">
                CORA
              </h1>
              <p className="mt-0.5 text-[10px] font-semibold tracking-[0.22em] text-[#C88A8E] uppercase">
                Nailsoffice
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openNewAppointment(format(new Date(), 'yyyy-MM-dd'), '10:00')}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2C221E] px-4 py-3 text-xs font-semibold text-white shadow-sm transition hover:bg-[#42342E]"
          >
            <Plus className="h-4 w-4" />
            Nueva cita
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id !== 'clients') setSelectedClientId(null);
                }}
                className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition ${
                  active
                    ? 'bg-[#F7EAEB] text-[#A6656A]'
                    : 'text-[#7A6B65] hover:bg-[#FAF6F2] hover:text-[#2C221E]'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#EFE7DF] p-4 space-y-2">
          <div className="truncate px-1">
            <p className="truncate text-xs font-bold text-[#2C221E]">
              {profile.fullName || 'Mi estudio'}
            </p>
            <p className="truncate text-[10px] text-[#9E8F88]">{profile.email}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOutWithConfirm}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#E8DDD3] bg-[#FAF6F2] px-3.5 py-2 text-xs font-semibold text-[#7A6B65] transition hover:bg-[#FDF1F1] hover:text-[#A65353]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* ==================== MAIN CONTENT AREA ==================== */}
      <div className="flex min-h-dvh flex-1 flex-col">
        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#E8DDD3] bg-[#FAF6F2]/90 px-4 py-3 pt-safe backdrop-blur-md md:hidden">
          <div className="flex items-center gap-2.5">
            <img
              src="./icon-192.png"
              alt="CORA Nailsoffice"
              className="h-9 w-9 rounded-xl object-cover shadow-xs"
            />
            <div>
              <h1 className="font-editorial text-xl font-bold leading-none tracking-wide text-[#2C221E]">
                CORA
              </h1>
              <p className="text-[9px] font-semibold tracking-[0.22em] text-[#C88A8E] uppercase">
                Nailsoffice
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                openNewAppointment(format(new Date(), 'yyyy-MM-dd'), '10:00')
              }
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2C221E] text-white shadow-xs"
              aria-label="Nueva cita"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-24 md:px-8 md:py-7 md:pb-10">
          {loadError && (
            <div className="mb-4 rounded-2xl border border-[#D98282] bg-[#FDF1F1] p-4 text-xs text-[#8F3A3A]">
              <p className="font-bold">Problema de conexión</p>
              <p className="mt-1">{loadError}</p>
            </div>
          )}

          {loading ? (
            <div className="flex flex-col items-center justify-center py-24 text-center">
              <Sparkles className="mb-3 h-7 w-7 animate-pulse text-[#C88A8E]" />
              <p className="font-editorial text-xl text-[#2C221E]">
                Preparando tu agenda...
              </p>
            </div>
          ) : (
            <>
              {activeTab === 'agenda' && (
                <AgendaView
                  appointments={appointments}
                  clients={clients}
                  nailTypes={nailTypes}
                  photos={photos}
                  onNewAppointment={(date, startTime) =>
                    openNewAppointment(date, startTime)
                  }
                  onEditAppointment={openEditAppointment}
                  onDeleteAppointment={handleDeleteAppointment}
                  onCompleteAppointment={handleQuickCompleteAppointment}
                  onOpenClientRecord={openClientRecord}
                />
              )}

              {activeTab === 'clients' && (
                <ClientsView
                  clients={clients}
                  appointments={appointments}
                  photos={photos}
                  selectedClientId={selectedClientId}
                  onSelectClient={setSelectedClientId}
                  onSaveClient={handleSaveClient}
                  onDeleteClient={handleDeleteClient}
                  onDeletePhoto={handleDeletePhoto}
                  onNewAppointmentForClient={(cid) =>
                    openNewAppointment(format(new Date(), 'yyyy-MM-dd'), '10:00', cid)
                  }
                  onEditAppointment={openEditAppointment}
                />
              )}

              {activeTab === 'metrics' && (
                <MetricsView
                  appointments={appointments}
                  clients={clients}
                  nailTypes={nailTypes}
                  onOpenClientRecord={openClientRecord}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  nailTypes={nailTypes}
                  profile={profile}
                  onSaveNailType={handleSaveNailType}
                  onDeleteNailType={handleDeleteNailType}
                  onSignOut={handleSignOutWithConfirm}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* ==================== MOBILE BOTTOM TAB BAR ==================== */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E8DDD3] bg-white/95 px-2 pt-1.5 pb-safe backdrop-blur-md md:hidden">
        <div className="mx-auto grid max-w-md grid-cols-4 gap-1 pb-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id !== 'clients') setSelectedClientId(null);
                }}
                className={`flex flex-col items-center rounded-2xl py-1.5 transition ${
                  active ? 'text-[#A6656A]' : 'text-[#9E8F88]'
                }`}
              >
                <div
                  className={`flex h-8 w-12 items-center justify-center rounded-full transition ${
                    active ? 'bg-[#F7EAEB]' : ''
                  }`}
                >
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <span className="mt-0.5 text-[10px] font-semibold">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* ==================== APPOINTMENT MODAL ==================== */}
      {modalOpen && (
        <AppointmentModal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          editingAppointment={editingAppt}
          initialDate={modalDate}
          initialStartTime={modalStartTime}
          initialClientId={modalClientId}
          clients={clients}
          nailTypes={nailTypes}
          appointments={appointments}
          photos={photos}
          onSaveAppointment={handleSaveAppointment}
          onDeleteAppointment={handleDeleteAppointment}
          onDeletePhoto={handleDeletePhoto}
          onQuickAddNailType={handleQuickAddNailType}
        />
      )}

      {/* ==================== TOAST NOTIFICATION ==================== */}
      {toast && (
        <div className="glass-tahoe-toast fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full px-5 py-2.5 text-xs font-semibold text-[#2C221E] md:bottom-6">
          <span className="inline-flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#C88A8E]" />
            {toast}
          </span>
        </div>
      )}
    </div>
  );
}

export default App;
