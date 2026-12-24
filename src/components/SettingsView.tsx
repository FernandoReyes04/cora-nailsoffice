import React, { useRef, useState } from 'react';
import {
  BellRing,
  Download,
  Edit3,
  HardDrive,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  clearAllLocalData,
  exportLocalDataJson,
  importLocalDataJson,
} from '../lib/repository';
import { isNativeIOS, sendTestLocalNotification } from '../lib/iosNotifications';
import { formatCurrency, formatDuration } from '../lib/scheduleUtils';
import { useGlassDialog } from './GlassDialogContext';
import type { NailType } from '../types';

interface SettingsViewProps {
  nailTypes: NailType[];
  onSaveNailType: (
    payload: Omit<NailType, 'id' | 'createdAt'> & { id?: string }
  ) => Promise<void>;
  onDeleteNailType: (id: string) => Promise<void>;
  onReloadAll: () => Promise<void>;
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
  onSaveNailType,
  onDeleteNailType,
  onReloadAll,
}) => {
  const { confirm, alert } = useGlassDialog();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [durationMin, setDurationMin] = useState(150);
  const [price, setPrice] = useState('500');
  const [color, setColor] = useState(EDITORIAL_SWATCHES[0]);
  const [savingService, setSavingService] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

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
        'Se vaciarán todas las clientas, citas y fotos sincronizadas para iniciar desde cero. Tu catálogo de tipos de uñas se conservará.',
      confirmLabel: 'Sí, vaciar todo',
      cancelLabel: 'Cancelar',
      tone: 'danger',
    });
    if (!ok) return;
    await clearAllLocalData();
    await onReloadAll();
  };

  const handleExport = async () => {
    const json = await exportLocalDataJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cora-nailsoffice-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleTestNotification = async () => {
    const ok = await sendTestLocalNotification();
    await alert({
      title: ok ? 'Notificación programada' : 'Permiso requerido',
      message: ok
        ? 'En 3 segundos recibirás una notificación de prueba en tu iPhone.'
        : 'Activa las notificaciones para CORA Nailsoffice en Configuración de tu iPhone.',
    });
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importLocalDataJson(text);
      await onReloadAll();
    } catch (err) {
      await alert({
        title: 'Archivo no válido',
        message:
          err instanceof Error ? err.message : 'No se pudo importar el respaldo.',
      });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold tracking-[0.18em] text-[#C88A8E] uppercase">
          Configuración del Estudio
        </p>
        <h2 className="font-editorial text-2xl font-semibold text-[#2C221E]">
          Catálogo de Servicios y Datos Locales
        </h2>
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

      {/* iOS Native Notifications Section (shown on iPhone app) */}
      {isNativeIOS() && (
        <div className="rounded-3xl border border-[#E8DDD3] bg-white p-5 shadow-2xs space-y-3">
          <div className="flex items-center gap-2.5">
            <BellRing className="h-5 w-5 text-[#C88A8E]" />
            <div>
              <h3 className="font-editorial text-xl font-semibold text-[#2C221E]">
                Notificaciones en iPhone
              </h3>
              <p className="text-xs text-[#9E8F88]">
                Recibes recordatorios automáticos 1 hora y 30 min antes de cada cita.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleTestNotification}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2C221E] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#42342E]"
          >
            <BellRing className="h-3.5 w-3.5" />
            Probar notificación (3s)
          </button>
        </div>
      )}

      {/* Data Backup & Reset */}
      <div className="rounded-3xl border border-[#E8DDD3] bg-white p-5 shadow-2xs space-y-4">
        <div className="flex items-center gap-2.5">
          <HardDrive className="h-5 w-5 text-[#C88A8E]" />
          <div>
            <h3 className="font-editorial text-xl font-semibold text-[#2C221E]">
              Respaldo de Datos
            </h3>
            <p className="text-xs text-[#9E8F88]">
              Tus datos están sincronizados en tiempo real entre Web y iPhone. Aquí puedes exportar un respaldo o vaciar los registros.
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
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8DDD3] bg-[#FAF6F2] px-4 py-2.5 text-xs font-semibold text-[#2C221E] transition hover:bg-[#F3ECE4]"
          >
            <Upload className="h-3.5 w-3.5" />
            Importar respaldo
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json"
            onChange={handleImport}
            className="hidden"
          />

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
