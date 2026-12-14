import React, { useState } from 'react';
import { Edit3, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { resetLocalDemoData } from '../lib/repository';
import { formatCurrency, formatDuration } from '../lib/scheduleUtils';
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

  const handleResetDemo = async () => {
    if (!window.confirm('¿Restaurar los datos de ejemplo?')) return;
    resetLocalDemoData();
    await onReloadAll();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#C88A8E] uppercase">
            Configuración del Estudio
          </p>
          <h2 className="font-editorial text-2xl font-semibold text-[#2C221E]">
            Catálogo de Tipos de Uñas
          </h2>
        </div>

        <button
          type="button"
          onClick={handleResetDemo}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8DDD3] bg-white px-3.5 py-2 text-xs font-semibold text-[#7A6B65] transition hover:bg-[#F3ECE4]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Restaurar ejemplo
        </button>
      </div>

      {/* Customizable Nail Types Catalog */}
      <div className="rounded-3xl border border-[#E8DDD3] bg-white p-5 shadow-2xs space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-[#C88A8E]" />
          <div>
            <h3 className="font-editorial text-xl font-semibold text-[#2C221E]">
              Servicios que realizas
            </h3>
            <p className="text-xs text-[#9E8F88]">
              Agrega o edita los tipos de uñas, su duración aproximada y precio sugerido.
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
                  onClick={() => {
                    if (window.confirm(`¿Eliminar "${nt.name}" del catálogo?`)) {
                      onDeleteNailType(nt.id);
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
    </div>
  );
};
