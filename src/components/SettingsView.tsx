import React, { useState } from 'react';
import {
  Download,
  Edit3,
  HardDrive,
  LogOut,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { clearAllStudioData, exportStudioDataJson } from '../lib/repository';
import { formatCurrency, formatDuration } from '../lib/scheduleUtils';
import { useGlassDialog } from './GlassDialogContext';
import type { NailType, UserProfile } from '../types';

interface SettingsViewProps {
  nailTypes: NailType[];
  profile: UserProfile;
  onSaveNailType: (
    payload: Omit<NailType, 'id' | 'createdAt'> & { id?: string }
  ) => Promise<void>;
  onDeleteNailType: (id: string) => Promise<void>;
  onReloadAll: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

const EDITORIAL_SWATCHES = [
  '#C88A8E', // Dusty Rose
  '#B5896B', // Warm Caramel
  '#7E967B', // Sage
  '#C9A46B', // Champagne Gold
  '#8F7A8C', // Mauve Plum
  '#6E8A9B', // Slate Blue
  '#A6656A', // Deep Rose
  '#5E4F49', // Espresso Taupe
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  nailTypes,
  profile,
  onSaveNailType,
  onDeleteNailType,
  onReloadAll,
  onSignOut,
}) => {
  const { confirm } = useGlassDialog();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [durationMin, setDurationMin] = useState(150);
  const [price, setPrice] = useState('500');
  const [color, setColor] = useState(EDITORIAL_SWATCHES[0]);
  const [savingService, setSavingService] = useState(false);

  const startEdit = (nt: NailType) => {
    setEditingId(nt.id);
    setName(nt.name);
    setDurationMin(nt.defaultDurationMin);
    setPrice(String(nt.defaultPrice));
    setColor(nt.color);
  };

  const resetServiceForm = () => {
    setEditingId(null);
    setName('');
    setDurationMin(150);
    setPrice('500');
    setColor(EDITORIAL_SWATCHES[0]);
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSavingService(true);
    try {
      await onSaveNailType({
        id: editingId ?? undefined,
        name: name.trim(),
        defaultDurationMin: durationMin,
        defaultPrice: Number(price) || 0,
        color,
        isActive: true,
      });
      resetServiceForm();
    } finally {
      setSavingService(false);
    }
  };

  const handleClearAll = async () => {
    const ok = await confirm({
      title: 'Empezar en blanco',
      message:
        'Se vaciarán todas las clientas, citas y fotos de tu cuenta para iniciar desde cero. Tu catálogo de tipos de uñas se conservará.',
      confirmLabel: 'Sí, vaciar todo',
      cancelLabel: 'Cancelar',
      tone: 'danger',
    });
    if (!ok) return;
    await clearAllStudioData();
    await onReloadAll();
  };

  const handleExport = async () => {
    const json = await exportStudioDataJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cora-nailsoffice-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold tracking-[0.18em] text-[#C88A8E] uppercase">
          Configuración del Estudio
        </p>
        <h2 className="font-editorial text-2xl font-semibold text-[#2C221E]">
          Servicios, Cuenta y Seguridad
        </h2>
      </div>

      {/* Verified Account & Security Card */}
      <div className="rounded-3xl border border-[#E8DDD3] bg-white p-5 shadow-2xs">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EAF1E9] text-[#4F6B4C]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-sm font-bold text-[#2C221E]">
                  {profile.fullName || 'Cuenta verificada'}
                </p>
                <span className="rounded-full bg-[#EAF1E9] px-2 py-0.5 text-[10px] font-semibold text-[#4F6B4C]">
                  Verificada
                </span>
              </div>
              <p className="truncate text-xs text-[#7A6B65]">{profile.email}</p>
              <p className="mt-0.5 text-[11px] text-[#9E8F88]">
                {profile.studioName} {profile.phone ? `· ${profile.phone}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E8C8CB] bg-[#FDF1F1] px-4 py-2.5 text-xs font-semibold text-[#8F3A3A] transition hover:bg-[#F9E3E3]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Cerrar sesión
          </button>
        </div>
      </div>

      {/* Customizable Nail Types Catalog */}
      <div className="rounded-3xl border border-[#E8DDD3] bg-white p-5 shadow-2xs space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-[#C88A8E]" />
          <div>
            <h3 className="font-editorial text-xl font-semibold text-[#2C221E]">
              Tipos de Uñas / Servicios
            </h3>
            <p className="text-xs text-[#9E8F88]">
              Crea, edita o elimina los servicios que realizas, su duración aproximada y precio sugerido.
            </p>
          </div>
        </div>

        {/* Add / Edit Form */}
        <form
          onSubmit={handleSaveService}
          className="rounded-2xl border border-[#E8DDD3] bg-[#FAF6F2] p-4 space-y-3"
        >
          <p className="text-xs font-bold text-[#2C221E]">
            {editingId ? 'Editando servicio' : 'Agregar nuevo tipo de uñas'}
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              placeholder="Ej. Polygel, Press-on, Retoque..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-xl border border-[#E8DDD3] bg-white px-3.5 py-2.5 text-sm focus:border-[#C88A8E] focus:outline-none"
            />
            <select
              value={durationMin}
              onChange={(e) => setDurationMin(Number(e.target.value))}
              className="rounded-xl border border-[#E8DDD3] bg-white px-3.5 py-2.5 text-sm focus:border-[#C88A8E] focus:outline-none"
            >
              {[45, 60, 90, 120, 150, 180, 210, 240].map((m) => (
                <option key={m} value={m}>
                  Duración: {formatDuration(m)}
                </option>
              ))}
            </select>
            <input
              type="number"
              min="0"
              step="10"
              placeholder="Precio base (MXN)"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="rounded-xl border border-[#E8DDD3] bg-white px-3.5 py-2.5 text-sm focus:border-[#C88A8E] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#7A6B65]">Color en agenda:</span>
              <div className="flex gap-1.5">
                {EDITORIAL_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setColor(swatch)}
                    style={{ backgroundColor: swatch }}
                    className={`h-6 w-6 rounded-full transition ${
                      color === swatch
                        ? 'ring-2 ring-[#2C221E] ring-offset-2'
                        : 'opacity-80 hover:opacity-100'
                    }`}
                    aria-label={`Color ${swatch}`}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {editingId && (
                <button
                  type="button"
                  onClick={resetServiceForm}
                  className="rounded-xl px-3 py-2 text-xs font-semibold text-[#7A6B65] hover:bg-[#E8DDD3]"
                >
                  Cancelar
                </button>
              )}
              <button
                type="submit"
                disabled={savingService}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2C221E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#42342E] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {editingId ? 'Actualizar' : 'Agregar servicio'}
              </button>
            </div>
          </div>
        </form>

        {/* List of Nail Types */}
        <div className="grid gap-2.5 sm:grid-cols-2">
          {nailTypes.map((nt) => (
            <div
              key={nt.id}
              className="flex items-center justify-between rounded-2xl border border-[#E8DDD3] bg-white px-4 py-3"
            >
              <div className="flex items-center gap-3">
                <span
                  className="h-4 w-4 shrink-0 rounded-full"
                  style={{ backgroundColor: nt.color }}
                />
                <div>
                  <p className="text-sm font-bold text-[#2C221E]">{nt.name}</p>
                  <p className="text-xs text-[#9E8F88]">
                    {formatDuration(nt.defaultDurationMin)} ·{' '}
                    {formatCurrency(nt.defaultPrice)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => startEdit(nt)}
                  className="rounded-lg p-2 text-[#7A6B65] transition hover:bg-[#F3ECE4] hover:text-[#2C221E]"
                  aria-label="Editar servicio"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await confirm({
                      title: 'Eliminar servicio',
                      message: `¿Seguro que deseas eliminar "${nt.name}" de tu catálogo de tipos de uñas?`,
                      confirmLabel: 'Eliminar',
                      cancelLabel: 'Cancelar',
                      tone: 'danger',
                    });
                    if (ok) {
                      await onDeleteNailType(nt.id);
                    }
                  }}
                  className="rounded-lg p-2 text-[#A65353] transition hover:bg-[#FDF1F1]"
                  aria-label="Eliminar servicio"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Data Backup & Reset */}
      <div className="rounded-3xl border border-[#E8DDD3] bg-white p-5 shadow-2xs space-y-4">
        <div className="flex items-center gap-2.5">
          <HardDrive className="h-5 w-5 text-[#C88A8E]" />
          <div>
            <h3 className="font-editorial text-xl font-semibold text-[#2C221E]">
              Respaldo de Datos
            </h3>
            <p className="text-xs text-[#9E8F88]">
              Tu información está protegida con acceso privado por cuenta y sincronizada en tiempo real.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2C221E] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#42342E]"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar respaldo (.json)
          </button>

          <button
            type="button"
            onClick={handleClearAll}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8C8CB] bg-[#FDF1F1] px-4 py-2.5 text-xs font-semibold text-[#8F3A3A] transition hover:bg-[#F9E3E3]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Empezar en blanco
          </button>
        </div>
      </div>
    </div>
  );
};
