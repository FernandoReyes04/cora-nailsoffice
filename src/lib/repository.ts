import { getSupabaseClient } from './supabase';
import { compressReferenceImage } from './imageUtils';
import type {
  Appointment,
  AppointmentPhoto,
  Client,
  ClientFollowUp,
  NailType,
} from '../types';

const LOCAL_STORAGE_KEY = 'cora_nailsoffice_data_v2';

interface LocalStore {
  nailTypes: NailType[];
  clients: Client[];
  appointments: Appointment[];
  photos: AppointmentPhoto[];
  followUps: ClientFollowUp[];
}

export interface AllStudioData {
  nailTypes: NailType[];
  clients: Client[];
  appointments: Appointment[];
  photos: AppointmentPhoto[];
  followUps: ClientFollowUp[];
  mode: 'supabase' | 'local';
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function createSeedData(): LocalStore {
  const iso = new Date().toISOString();

  const nailTypes: NailType[] = [
    {
      id: 'nt-acrilico',
      name: 'Acrílico',
      defaultDurationMin: 150,
      defaultPrice: 550,
      color: '#C88A8E',
      isActive: true,
      createdAt: iso,
    },
    {
      id: 'nt-softgel',
      name: 'Softgel',
      defaultDurationMin: 150,
      defaultPrice: 500,
      color: '#B5896B',
      isActive: true,
      createdAt: iso,
    },
    {
      id: 'nt-gelish',
      name: 'Gelish',
      defaultDurationMin: 90,
      defaultPrice: 320,
      color: '#7E967B',
      isActive: true,
      createdAt: iso,
    },
    {
      id: 'nt-manicura',
      name: 'Manicura',
      defaultDurationMin: 60,
      defaultPrice: 250,
      color: '#C9A46B',
      isActive: true,
      createdAt: iso,
    },
  ];

  return { nailTypes, clients: [], appointments: [], photos: [], followUps: [] };
}

function readLocalStore(): LocalStore {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      const seeded = createSeedData();
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw) as Partial<LocalStore>;
    return {
      nailTypes: parsed.nailTypes ?? [],
      clients: parsed.clients ?? [],
      appointments: (parsed.appointments ?? []).map((a) => ({
        ...a,
        depositPaid: Boolean(a.depositPaid),
        depositAmount: Number(a.depositAmount ?? 0),
      })),
      photos: parsed.photos ?? [],
      followUps: parsed.followUps ?? [],
    };
  } catch {
    return createSeedData();
  }
}

function writeLocalStore(store: LocalStore): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(store));
  } catch {
    throw new Error(
      'El almacenamiento local del navegador está lleno (posiblemente por muchas fotos). Elimina alguna foto antigua para continuar.'
    );
  }
}

// ============================================================
// Mappers between Supabase snake_case rows and app camelCase
// ============================================================

function mapNailTypeRow(row: Record<string, unknown>): NailType {
  return {
    id: String(row.id),
    name: String(row.name),
    defaultDurationMin: Number(row.default_duration_min ?? 150),
    defaultPrice: Number(row.default_price ?? 0),
    color: String(row.color ?? '#C88A8E'),
    isActive: Boolean(row.is_active ?? true),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapClientRow(row: Record<string, unknown>): Client {
  return {
    id: String(row.id),
    name: String(row.name),
    phone: String(row.phone ?? ''),
    instagram: String(row.instagram ?? ''),
    notes: String(row.notes ?? ''),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapAppointmentRow(row: Record<string, unknown>): Appointment {
  return {
    id: String(row.id),
    clientId: String(row.client_id),
    nailTypeId: row.nail_type_id ? String(row.nail_type_id) : null,
    nailTypeName: String(row.nail_type_name ?? ''),
    date: String(row.date),
    startTime: String(row.start_time),
    durationMin: Number(row.duration_min ?? 150),
    price: Number(row.price ?? 0),
    depositPaid: Boolean(row.deposit_paid ?? false),
    depositAmount: Number(row.deposit_amount ?? 0),
    status: (row.status as Appointment['status']) ?? 'scheduled',
    designNotes: String(row.design_notes ?? ''),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapPhotoRow(row: Record<string, unknown>): AppointmentPhoto {
  return {
    id: String(row.id),
    appointmentId: String(row.appointment_id),
    clientId: String(row.client_id),
    url: String(row.url),
    storagePath: row.storage_path ? String(row.storage_path) : null,
    caption: String(row.caption ?? ''),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

// ============================================================
// Public Repository API
// ============================================================

export async function testSupabaseConnection(): Promise<{
  ok: boolean;
  message: string;
}> {
  const sb = getSupabaseClient();
  if (!sb) {
    return { ok: false, message: 'No hay credenciales de Supabase configuradas.' };
  }
  const { error } = await sb.from('nail_types').select('id').limit(1);
  if (error) {
    return {
      ok: false,
      message: `Error de conexión: ${error.message}. Verifica que ejecutaste supabase/schema.sql.`,
    };
  }
  return { ok: true, message: 'Conectado correctamente a Supabase.' };
}

export async function loadAllData(): Promise<AllStudioData> {
  const sb = getSupabaseClient();
  if (!sb) {
    const local = readLocalStore();
    return { ...local, mode: 'local' };
  }

  const [ntRes, clRes, apRes, phRes] = await Promise.all([
    sb.from('nail_types').select('*').order('created_at', { ascending: true }),
    sb.from('clients').select('*').order('name', { ascending: true }),
    sb.from('appointments').select('*').order('date', { ascending: true }),
    sb.from('appointment_photos').select('*').order('created_at', { ascending: false }),
  ]);

  if (ntRes.error) throw new Error(ntRes.error.message);
  if (clRes.error) throw new Error(clRes.error.message);
  if (apRes.error) throw new Error(apRes.error.message);
  if (phRes.error) throw new Error(phRes.error.message);

  return {
    nailTypes: (ntRes.data ?? []).map(mapNailTypeRow),
    clients: (clRes.data ?? []).map(mapClientRow),
    appointments: (apRes.data ?? []).map(mapAppointmentRow),
    photos: (phRes.data ?? []).map(mapPhotoRow),
    followUps: readLocalStore().followUps,
    mode: 'supabase',
  };
}

// ---- Nail Types ----

export async function saveNailType(
  input: Omit<NailType, 'id' | 'createdAt'> & { id?: string }
): Promise<NailType> {
  const sb = getSupabaseClient();
  if (sb) {
    const payload = {
      name: input.name.trim(),
      default_duration_min: input.defaultDurationMin,
      default_price: input.defaultPrice,
      color: input.color,
      is_active: input.isActive,
    };
    const query = input.id
      ? sb.from('nail_types').update(payload).eq('id', input.id).select().single()
      : sb.from('nail_types').insert(payload).select().single();
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return mapNailTypeRow(data);
  }

  const store = readLocalStore();
  if (input.id) {
    const idx = store.nailTypes.findIndex((n) => n.id === input.id);
    if (idx !== -1) {
      store.nailTypes[idx] = { ...store.nailTypes[idx], ...input, name: input.name.trim() };
      writeLocalStore(store);
      return store.nailTypes[idx];
    }
  }
  const created: NailType = {
    id: generateId(),
    name: input.name.trim(),
    defaultDurationMin: input.defaultDurationMin,
    defaultPrice: input.defaultPrice,
    color: input.color,
    isActive: input.isActive,
    createdAt: new Date().toISOString(),
  };
  store.nailTypes.push(created);
  writeLocalStore(store);
  return created;
}

export async function deleteNailType(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from('nail_types').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const store = readLocalStore();
  store.nailTypes = store.nailTypes.filter((n) => n.id !== id);
  writeLocalStore(store);
}

// ---- Clients ----

export async function saveClient(
  input: Omit<Client, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<Client> {
  const sb = getSupabaseClient();
  const now = new Date().toISOString();

  if (sb) {
    const payload = {
      name: input.name.trim(),
      phone: input.phone.trim(),
      instagram: input.instagram.trim(),
      notes: input.notes.trim(),
      updated_at: now,
    };
    const query = input.id
      ? sb.from('clients').update(payload).eq('id', input.id).select().single()
      : sb.from('clients').insert(payload).select().single();
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return mapClientRow(data);
  }

  const store = readLocalStore();
  if (input.id) {
    const idx = store.clients.findIndex((c) => c.id === input.id);
    if (idx !== -1) {
      store.clients[idx] = {
        ...store.clients[idx],
        name: input.name.trim(),
        phone: input.phone.trim(),
        instagram: input.instagram.trim(),
        notes: input.notes.trim(),
        nextFollowUpDate: input.nextFollowUpDate ?? store.clients[idx].nextFollowUpDate,
        updatedAt: now,
      };
      writeLocalStore(store);
      return store.clients[idx];
    }
  }
  const created: Client = {
    id: generateId(),
    name: input.name.trim(),
    phone: input.phone.trim(),
    instagram: input.instagram.trim(),
    notes: input.notes.trim(),
    nextFollowUpDate: input.nextFollowUpDate ?? '',
    createdAt: now,
    updatedAt: now,
  };
  store.clients.push(created);
  writeLocalStore(store);
  return created;
}

export async function deleteClient(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from('clients').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const store = readLocalStore();
  store.clients = store.clients.filter((c) => c.id !== id);
  store.appointments = store.appointments.filter((a) => a.clientId !== id);
  store.photos = store.photos.filter((p) => p.clientId !== id);
  store.followUps = store.followUps.filter((f) => f.clientId !== id);
  writeLocalStore(store);
}

// ---- Client Follow-ups (Local Storage) ----

export async function addClientFollowUp(
  input: Omit<ClientFollowUp, 'id' | 'createdAt'>
): Promise<ClientFollowUp> {
  const store = readLocalStore();
  const created: ClientFollowUp = {
    id: generateId(),
    clientId: input.clientId,
    date: input.date,
    note: input.note.trim(),
    type: input.type,
    createdAt: new Date().toISOString(),
  };
  store.followUps.unshift(created);
  writeLocalStore(store);
  return created;
}

export async function updateClientFollowUp(
  id: string,
  updates: Pick<ClientFollowUp, 'note' | 'type' | 'date'>
): Promise<ClientFollowUp> {
  const store = readLocalStore();
  const idx = store.followUps.findIndex((f) => f.id === id);
  if (idx === -1) throw new Error('Nota de seguimiento no encontrada.');
  store.followUps[idx] = {
    ...store.followUps[idx],
    note: updates.note.trim(),
    type: updates.type,
    date: updates.date,
  };
  writeLocalStore(store);
  return store.followUps[idx];
}

export async function deleteClientFollowUp(id: string): Promise<void> {
  const store = readLocalStore();
  store.followUps = store.followUps.filter((f) => f.id !== id);
  writeLocalStore(store);
}

// ---- Appointments ----

export async function saveAppointment(
  input: Omit<Appointment, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<Appointment> {
  const sb = getSupabaseClient();
  const now = new Date().toISOString();

  if (sb) {
    const payload = {
      client_id: input.clientId,
      nail_type_id: input.nailTypeId,
      nail_type_name: input.nailTypeName,
      date: input.date,
      start_time: input.startTime,
      duration_min: input.durationMin,
      price: input.price,
      deposit_paid: input.depositPaid,
      deposit_amount: input.depositPaid ? input.depositAmount : 0,
      status: input.status,
      design_notes: input.designNotes.trim(),
      updated_at: now,
    };
    const query = input.id
      ? sb.from('appointments').update(payload).eq('id', input.id).select().single()
      : sb.from('appointments').insert(payload).select().single();
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return mapAppointmentRow(data);
  }

  const store = readLocalStore();
  if (input.id) {
    const idx = store.appointments.findIndex((a) => a.id === input.id);
    if (idx !== -1) {
      store.appointments[idx] = {
        ...store.appointments[idx],
        ...input,
        designNotes: input.designNotes.trim(),
        updatedAt: now,
      };
      writeLocalStore(store);
      return store.appointments[idx];
    }
  }
  const created: Appointment = {
    id: generateId(),
    ...input,
    designNotes: input.designNotes.trim(),
    createdAt: now,
    updatedAt: now,
  };
  store.appointments.push(created);
  writeLocalStore(store);
  return created;
}

export async function deleteAppointment(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from('appointments').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const store = readLocalStore();
  store.appointments = store.appointments.filter((a) => a.id !== id);
  store.photos = store.photos.filter((p) => p.appointmentId !== id);
  writeLocalStore(store);
}

// ---- Reference Photos ----

export async function uploadAppointmentPhoto(
  file: File,
  appointmentId: string,
  clientId: string,
  caption = ''
): Promise<AppointmentPhoto> {
  const { blob, dataUrl } = await compressReferenceImage(file);
  const sb = getSupabaseClient();

  if (sb) {
    const filePath = `${clientId}/${appointmentId}/${generateId()}.jpg`;
    const { error: uploadError } = await sb.storage
      .from('reference-photos')
      .upload(filePath, blob, { contentType: 'image/jpeg', upsert: false });

    if (uploadError) throw new Error(`Error subiendo foto: ${uploadError.message}`);

    const { data: pub } = sb.storage.from('reference-photos').getPublicUrl(filePath);
    const { data, error: insertError } = await sb
      .from('appointment_photos')
      .insert({
        appointment_id: appointmentId,
        client_id: clientId,
        url: pub.publicUrl,
        storage_path: filePath,
        caption: caption.trim(),
      })
      .select()
      .single();

    if (insertError) throw new Error(insertError.message);
    return mapPhotoRow(data);
  }

  const store = readLocalStore();
  const photo: AppointmentPhoto = {
    id: generateId(),
    appointmentId,
    clientId,
    url: dataUrl,
    storagePath: null,
    caption: caption.trim(),
    createdAt: new Date().toISOString(),
  };
  store.photos.unshift(photo);
  writeLocalStore(store);
  return photo;
}

export async function deleteAppointmentPhoto(photo: AppointmentPhoto): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    if (photo.storagePath) {
      await sb.storage.from('reference-photos').remove([photo.storagePath]);
    }
    const { error } = await sb.from('appointment_photos').delete().eq('id', photo.id);
    if (error) throw new Error(error.message);
    return;
  }

  const store = readLocalStore();
  store.photos = store.photos.filter((p) => p.id !== photo.id);
  writeLocalStore(store);
}

export function resetLocalDemoData(): void {
  const seeded = createSeedData();
  writeLocalStore(seeded);
}

export async function clearAllLocalData(): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    // Deleting all clients cascades to appointments & appointment_photos
    const { error } = await sb
      .from('clients')
      .delete()
      .neq('id', '00000000-0000-0000-0000-000000000000');
    if (error) throw new Error(error.message);
    notifyStudioSync('all');
  }
  const store = readLocalStore();
  writeLocalStore({
    nailTypes: store.nailTypes.length > 0 ? store.nailTypes : createSeedData().nailTypes,
    clients: [],
    appointments: [],
    photos: [],
    followUps: [],
  });
}

export async function exportLocalDataJson(): Promise<string> {
  const data = await loadAllData();
  return JSON.stringify(
    {
      nailTypes: data.nailTypes,
      clients: data.clients,
      appointments: data.appointments,
      photos: data.photos,
    },
    null,
    2
  );
}

export function importLocalDataJson(jsonString: string): void {
  const parsed = JSON.parse(jsonString) as Partial<LocalStore>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('El archivo de respaldo no tiene un formato válido.');
  }
  const current = readLocalStore();
  writeLocalStore({
    nailTypes: Array.isArray(parsed.nailTypes) ? parsed.nailTypes : current.nailTypes,
    clients: Array.isArray(parsed.clients) ? parsed.clients : [],
    appointments: Array.isArray(parsed.appointments) ? parsed.appointments : [],
    photos: Array.isArray(parsed.photos) ? parsed.photos : [],
    followUps: Array.isArray(parsed.followUps) ? parsed.followUps : [],
  });
}

// ---- Realtime Sync (Web <-> iOS) ----

let activeRealtimeChannel: ReturnType<ReturnType<typeof getSupabaseClient>['channel']> | null = null;

export function notifyStudioSync(entity: string): void {
  if (!activeRealtimeChannel) return;
  try {
    activeRealtimeChannel.send({
      type: 'broadcast',
      event: 'studio-sync',
      payload: { entity, ts: Date.now() },
    });
  } catch {
    // non-blocking
  }
}

export function subscribeToStudioChanges(
  onChange: () => void,
  onStatusChange?: (connected: boolean) => void
): () => void {
  const sb = getSupabaseClient();
  let debounceTimer: number | null = null;
  let disposed = false;

  const scheduleRefresh = () => {
    if (disposed) return;
    if (debounceTimer) window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      if (!disposed) onChange();
    }, 80);
  };

  const buildChannel = () => {
    const channel = sb
      .channel('cora-studio-realtime', {
        config: {
          broadcast: { self: false },
        },
      })
      .on('broadcast', { event: 'studio-sync' }, scheduleRefresh)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'appointments' },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'clients' },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'nail_types' },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'appointment_photos' },
        scheduleRefresh
      )
      .subscribe((status) => {
        if (disposed) return;
        const isLive = status === 'SUBSCRIBED';
        onStatusChange?.(isLive);
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          window.setTimeout(() => {
            if (!disposed) {
              sb.removeChannel(channel);
              activeRealtimeChannel = buildChannel();
              scheduleRefresh();
            }
          }, 2000);
        }
      });

    return channel;
  };

  activeRealtimeChannel = buildChannel();

  // Re-sync immediately when iPhone app resumes from background or network reconnects
  const handleResume = () => {
    if (document.visibilityState === 'visible') {
      scheduleRefresh();
    }
  };
  const handleOnline = () => scheduleRefresh();

  document.addEventListener('visibilitychange', handleResume);
  window.addEventListener('focus', handleOnline);
  window.addEventListener('online', handleOnline);

  return () => {
    disposed = true;
    if (debounceTimer) window.clearTimeout(debounceTimer);
    document.removeEventListener('visibilitychange', handleResume);
    window.removeEventListener('focus', handleOnline);
    window.removeEventListener('online', handleOnline);
    if (activeRealtimeChannel) {
      sb.removeChannel(activeRealtimeChannel);
      activeRealtimeChannel = null;
    }
  };
}

// ---- iOS APNs Push Token Registration & Remote Trigger ----

export async function registerDeviceToken(
  token: string,
  deviceName = 'iPhone'
): Promise<void> {
  const sb = getSupabaseClient();
  const now = new Date().toISOString();
  const { error } = await sb.from('device_tokens').upsert(
    {
      token,
      platform: 'ios',
      device_name: deviceName,
      is_active: true,
      updated_at: now,
    },
    { onConflict: 'token' }
  );
  if (error) throw new Error(error.message);
}

export async function triggerRemotePush(
  title: string,
  body: string,
  data?: Record<string, unknown>
): Promise<void> {
  const sb = getSupabaseClient();
  try {
    await sb.functions.invoke('send-ios-push', {
      body: { title, body, data },
    });
  } catch {
    // Non-blocking: push notifications shouldn't interrupt booking flow
  }
}
