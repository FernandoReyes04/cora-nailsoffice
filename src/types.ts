export type AppointmentStatus = 'scheduled' | 'confirmed' | 'completed' | 'cancelled';

export interface NailType {
  id: string;
  name: string;
  defaultDurationMin: number;
  defaultPrice: number;
  color: string;
  isActive: boolean;
  createdAt: string;
}

export interface Client {
  id: string;
  name: string;
  phone: string;
  instagram: string;
  notes: string;
  nextFollowUpDate?: string; // YYYY-MM-DD
  createdAt: string;
  updatedAt: string;
}

export type FollowUpType = 'general' | 'retoque' | 'preferencia' | 'alerta';

export interface ClientFollowUp {
  id: string;
  clientId: string;
  date: string; // YYYY-MM-DD
  note: string;
  type: FollowUpType;
  createdAt: string;
}

export interface AppointmentPhoto {
  id: string;
  appointmentId: string;
  clientId: string;
  url: string;
  storagePath?: string | null;
  caption: string;
  createdAt: string;
}

export interface Appointment {
  id: string;
  clientId: string;
  nailTypeId: string | null;
  nailTypeName: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm (24h)
  durationMin: number;
  price: number;
  depositPaid: boolean;
  depositAmount: number;
  status: AppointmentStatus;
  designNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppointmentWithDetails extends Appointment {
  client?: Client;
  nailType?: NailType;
  photos: AppointmentPhoto[];
}

export interface TimeGap {
  startMin: number;
  endMin: number;
  durationMin: number;
}

export interface ConflictResult {
  hasConflict: boolean;
  conflictingAppointment?: Appointment;
  suggestedSlots: { startTime: string; endTime: string }[];
}

export type AppTab = 'agenda' | 'clients' | 'metrics' | 'settings';

export type UserRole = 'admin' | 'staff';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  studioName: string;
  phone: string;
  role: UserRole;
  isActive: boolean;
  onboardingCompleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StudioInvite {
  id: string;
  code: string;
  role: UserRole;
  note: string;
  usedBy: string | null;
  usedEmail: string | null;
  usedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}
