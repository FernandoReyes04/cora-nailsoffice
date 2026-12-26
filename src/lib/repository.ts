import type { User } from '@supabase/supabase-js';
import { getSupabaseClient } from './supabase';
import { compressReferenceImage } from './imageUtils';
import type {
  Appointment,
  AppointmentPhoto,
  Client,
  NailType,
  StudioInvite,
  UserProfile,
  UserRole,
} from '../types';

export interface AllStudioData {
  nailTypes: NailType[];
  clients: Client[];
  appointments: Appointment[];
  photos: AppointmentPhoto[];
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let raw = '';
  for (let i = 0; i < bytes.length; i++) {
    raw += chars[bytes[i] % chars.length];
  }
  return `CORA-${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
}

async function requireUserId(): Promise<string> {
  const sb = getSupabaseClient();
  const { data, error } = await sb.auth.getUser();
  if (error || !data.user) {
    throw new Error('Tu sesión ha expirado. Inicia sesión nuevamente.');
  }
  return data.user.id;
}

// ============================================================
// Mappers
// ============================================================

function mapProfileRow(row: Record<string, unknown>): UserProfile {
  return {
    id: String(row.id),
    email: String(row.email ?? ''),
    fullName: String(row.full_name ?? ''),
    studioName: String(row.studio_name ?? 'CORA — Nailsoffice'),
    phone: String(row.phone ?? ''),
    role: row.role === 'admin' ? 'admin' : 'staff',
    isActive: Boolean(row.is_active ?? true),
    onboardingCompleted: Boolean(row.onboarding_completed ?? false),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapInviteRow(row: Record<string, unknown>): StudioInvite {
  return {
    id: String(row.id),
    code: String(row.code),
    role: row.role === 'admin' ? 'admin' : 'staff',
    note: String(row.note ?? ''),
    usedBy: row.used_by ? String(row.used_by) : null,
    usedEmail: row.used_email ? String(row.used_email) : null,
    usedAt: row.used_at ? String(row.used_at) : null,
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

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
    url: String(row.url ?? ''),
    storagePath: row.storage_path ? String(row.storage_path) : null,
    caption: String(row.caption ?? ''),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

// ============================================================
// Profile & Onboarding Confirmation
// ============================================================

export async function loadProfile(user: User): Promise<UserProfile | null> {
  const sb = getSupabaseClient();
  const { data, error } = await sb
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data ? mapProfileRow(data) : null;
}

export async function confirmProfileOnboarding(input: {
  fullName: string;
  studioName: string;
  phone: string;
}): Promise<UserProfile> {
  const userId = await requireUserId();
  const sb = getSupabaseClient();
  const now = new Date().toISOString();

  const { data, error } = await sb
    .from('profiles')
    .update({
      full_name: input.fullName.trim(),
      studio_name: input.studioName.trim() || 'CORA — Nailsoffice',
      phone: input.phone.trim(),
      onboarding_completed: true,
      updated_at: now,
    })
    .eq('id', userId)
    .select()
    .single();

  if (error) throw new Error(error.message);

  // Ensure the shared studio has the 4 default nail types if empty
  await ensureDefaultNailTypes(userId);
  return mapProfileRow(data);
}

export async function ensureDefaultNailTypes(userId: string): Promise<void> {
  const sb = getSupabaseClient();
  const { count, error } = await sb
    .from('nail_types')
    .select('id', { count: 'exact', head: true });

  if (error || (count ?? 0) > 0) return;

  await sb.from('nail_types').insert([
    { user_id: userId, name: 'Acrílico', default_duration_min: 150, default_price: 550, color: '#C88A8E' },
    { user_id: userId, name: 'Softgel', default_duration_min: 150, default_price: 500, color: '#B5896B' },
    { user_id: userId, name: 'Gelish', default_duration_min: 90, default_price: 320, color: '#7E967B' },
    { user_id: userId, name: 'Manicura', default_duration_min: 60, default_price: 250, color: '#C9A46B' },
  ]);
}

// ============================================================
// Admin: Team Members & Single-Use Invitation Codes
// ============================================================

export async function listStudioInvites(): Promise<StudioInvite[]> {
  await requireUserId();
  const sb = getSupabaseClient();
  const { data, error } = await sb
    .from('studio_invites')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapInviteRow);
}

export async function createStudioInvite(
  role: UserRole,
  note: string
): Promise<StudioInvite> {
  const userId = await requireUserId();
  const sb = getSupabaseClient();
  const code = generateInviteCode();
  const { data, error } = await sb
    .from('studio_invites')
    .insert({
      code,
      role,
      note: note.trim(),
      created_by: userId,
    })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return mapInviteRow(data);
}

export async function deleteStudioInvite(id: string): Promise<void> {
  await requireUserId();
  const sb = getSupabaseClient();
  const { error } = await sb.from('studio_invites').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function listTeamMembers(): Promise<UserProfile[]> {
  await requireUserId();
  const sb = getSupabaseClient();
  const { data, error } = await sb
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapProfileRow);
}

export async function setTeamMemberActive(
  memberId: string,
  isActive: boolean
): Promise<UserProfile> {
  await requireUserId();
  const sb = getSupabaseClient();
  const { data, error } = await sb
    .from('profiles')
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq('id', memberId)
    .select()
    .single();
  if (error) throw new Error(error.message);
  return mapProfileRow(data);
}

// ============================================================
// Shared Studio Data API (Active Studio Members Only via RLS)
// ============================================================

export async function loadAllData(): Promise<AllStudioData> {
  await requireUserId();
  const sb = getSupabaseClient();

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

  // Resolve short-lived signed URLs for private Storage photos
  const rawPhotos = (phRes.data ?? []).map(mapPhotoRow);
  const pathsToSign = rawPhotos
    .map((p) => p.storagePath)
    .filter((p): p is string => Boolean(p));

  const signedMap = new Map<string, string>();
  if (pathsToSign.length > 0) {
    const { data: signedList } = await sb.storage
      .from('reference-photos')
      .createSignedUrls(pathsToSign, 3600);
    if (signedList) {
      for (const item of signedList) {
        if (item.path && item.signedUrl) {
          signedMap.set(item.path, item.signedUrl);
        }
      }
    }
  }

  const photos = rawPhotos.map((p) => ({
    ...p,
    url: (p.storagePath && signedMap.get(p.storagePath)) || p.url,
  }));

  return {
    nailTypes: (ntRes.data ?? []).map(mapNailTypeRow),
    clients: (clRes.data ?? []).map(mapClientRow),
    appointments: (apRes.data ?? []).map(mapAppointmentRow),
    photos,
  };
}

// ---- Nail Types ----

export async function saveNailType(
  input: Omit<NailType, 'id' | 'createdAt'> & { id?: string }
): Promise<NailType> {
  const userId = await requireUserId();
  const sb = getSupabaseClient();
  const payload = {
    name: input.name.trim(),
    default_duration_min: input.defaultDurationMin,
    default_price: input.defaultPrice,
    color: input.color,
    is_active: input.isActive,
  };
  const query = input.id
    ? sb.from('nail_types').update(payload).eq('id', input.id).select().single()
    : sb.from('nail_types').insert({ ...payload, user_id: userId }).select().single();
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return mapNailTypeRow(data);
}

export async function deleteNailType(id: string): Promise<void> {
  await requireUserId();
  const sb = getSupabaseClient();
  const { error } = await sb.from('nail_types').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

// ---- Clients ----

export async function saveClient(
  input: Omit<Client, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<Client> {
  const userId = await requireUserId();
  const sb = getSupabaseClient();
  const now = new Date().toISOString();
  const payload = {
    name: input.name.trim(),
    phone: input.phone.trim(),
    instagram: input.instagram.trim(),
    notes: input.notes.trim(),
    updated_at: now,
  };
  const query = input.id
    ? sb.from('clients').update(payload).eq('id', input.id).select().single()
    : sb.from('clients').insert({ ...payload, user_id: userId }).select().single();
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return mapClientRow(data);
}

export async function deleteClient(id: string): Promise<void> {
  await requireUserId();
  const sb = getSupabaseClient();
  const { error } = await sb.from('clients').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

// ---- Appointments ----

export async function saveAppointment(
  input: Omit<Appointment, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<Appointment> {
  const userId = await requireUserId();
  const sb = getSupabaseClient();
  const now = new Date().toISOString();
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
    : sb.from('appointments').insert({ ...payload, user_id: userId }).select().single();
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return mapAppointmentRow(data);
}

export async function deleteAppointment(id: string): Promise<void> {
  await requireUserId();
  const sb = getSupabaseClient();
  const { error } = await sb.from('appointments').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

// ---- Reference Photos (Private Storage + Signed URLs) ----

export async function uploadAppointmentPhoto(
  file: File,
  appointmentId: string,
  clientId: string,
  caption = ''
): Promise<AppointmentPhoto> {
  const userId = await requireUserId();
  const { blob } = await compressReferenceImage(file);
  const sb = getSupabaseClient();

  const filePath = `${userId}/${clientId}/${appointmentId}/${generateId()}.jpg`;
  const { error: uploadError } = await sb.storage
    .from('reference-photos')
    .upload(filePath, blob, { contentType: 'image/jpeg', upsert: false });

  if (uploadError) throw new Error(`Error subiendo foto: ${uploadError.message}`);

  const { data: signed } = await sb.storage
    .from('reference-photos')
    .createSignedUrl(filePath, 3600);

  const { data, error: insertError } = await sb
    .from('appointment_photos')
    .insert({
      user_id: userId,
      appointment_id: appointmentId,
      client_id: clientId,
      url: signed?.signedUrl ?? '',
      storage_path: filePath,
      caption: caption.trim(),
    })
    .select()
    .single();

  if (insertError) throw new Error(insertError.message);
  return {
    ...mapPhotoRow(data),
    url: signed?.signedUrl ?? '',
  };
}

export async function deleteAppointmentPhoto(photo: AppointmentPhoto): Promise<void> {
  await requireUserId();
  const sb = getSupabaseClient();
  if (photo.storagePath) {
    await sb.storage.from('reference-photos').remove([photo.storagePath]);
  }
  const { error } = await sb
    .from('appointment_photos')
    .delete()
    .eq('id', photo.id);
  if (error) throw new Error(error.message);
}

export async function clearAllStudioData(): Promise<void> {
  await requireUserId();
  const sb = getSupabaseClient();
  const { error } = await sb
    .from('clients')
    .delete()
    .neq('id', '00000000-0000-0000-0000-000000000000');
  if (error) throw new Error(error.message);
  notifyStudioSync('all');
}

export async function exportStudioDataJson(): Promise<string> {
  const data = await loadAllData();
  return JSON.stringify(data, null, 2);
}

// ---- Shared Studio Realtime Sync ----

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

export function subscribeToStudioChanges(onChange: () => void): () => void {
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
      .channel('cora-studio-shared-live', {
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

  const handleResume = () => {
    if (document.visibilityState === 'visible') scheduleRefresh();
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
