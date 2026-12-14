import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AlertTriangle, Sparkles, Trash2 } from 'lucide-react';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
}

export interface AlertOptions {
  title: string;
  message: string;
  buttonLabel?: string;
}

interface DialogContextValue {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  alert: (options: AlertOptions) => Promise<void>;
}

const GlassDialogContext = createContext<DialogContextValue | null>(null);

interface ActiveDialog {
  kind: 'confirm' | 'alert';
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  tone: 'danger' | 'primary';
  resolve: (value: boolean) => void;
}

export const GlassDialogProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [dialog, setDialog] = useState<ActiveDialog | null>(null);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      setDialog({
        kind: 'confirm',
        title: options.title,
        message: options.message,
        confirmLabel: options.confirmLabel ?? 'Aceptar',
        cancelLabel: options.cancelLabel ?? 'Cancelar',
        tone: options.tone ?? 'danger',
        resolve,
      });
    });
  }, []);

  const alert = useCallback((options: AlertOptions): Promise<void> => {
    return new Promise((resolve) => {
      setDialog({
        kind: 'alert',
        title: options.title,
        message: options.message,
        confirmLabel: options.buttonLabel ?? 'Entendido',
        cancelLabel: '',
        tone: 'primary',
        resolve: () => resolve(),
      });
    });
  }, []);

  const closeWith = useCallback(
    (result: boolean) => {
      if (!dialog) return;
      dialog.resolve(result);
      setDialog(null);
    },
    [dialog]
  );

  useEffect(() => {
    if (!dialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeWith(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialog, closeWith]);

  return (
    <GlassDialogContext.Provider value={{ confirm, alert }}>
      {children}

      {dialog && (
        <div
          onClick={() => closeWith(false)}
          className="glass-backdrop fixed inset-0 z-[80] flex items-center justify-center p-5 pt-safe pb-safe"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            className="glass-tahoe relative w-full max-w-[360px] overflow-hidden rounded-[32px] p-6 text-center"
          >
            {/* Ambient pastel glass glow orbs */}
            <div className="pointer-events-none absolute -top-12 -left-10 h-32 w-32 rounded-full bg-[#E8B8BC]/40 blur-2xl" />
            <div className="pointer-events-none absolute -right-10 -bottom-12 h-32 w-32 rounded-full bg-[#E6CBA4]/35 blur-2xl" />

            <div className="relative flex flex-col items-center">
              {/* Liquid Glass Icon Medallion */}
              <div
                className={`mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-white/80 shadow-sm ${
                  dialog.tone === 'danger'
                    ? 'bg-gradient-to-br from-[#FADDE0]/90 to-[#F3C5C9]/70 text-[#A65359]'
                    : 'bg-gradient-to-br from-[#FBF0E4]/90 to-[#F4DEC8]/70 text-[#9B7544]'
                }`}
              >
                {dialog.tone === 'danger' ? (
                  dialog.kind === 'confirm' ? (
                    <Trash2 className="h-6 w-6" />
                  ) : (
                    <AlertTriangle className="h-6 w-6" />
                  )
                ) : (
                  <Sparkles className="h-6 w-6" />
                )}
              </div>

              <p className="text-[10px] font-semibold tracking-[0.22em] text-[#B87C81] uppercase">
                CORA — Nailsoffice
              </p>

              <h3 className="mt-1 font-editorial text-2xl font-semibold text-[#2C221E]">
                {dialog.title}
              </h3>

              <p className="mt-2 text-xs leading-relaxed text-[#6B5B55]">
                {dialog.message}
              </p>

              <div
                className={`mt-6 flex w-full gap-2.5 ${
                  dialog.kind === 'alert' ? 'justify-center' : ''
                }`}
              >
                {dialog.kind === 'confirm' && (
                  <button
                    type="button"
                    onClick={() => closeWith(false)}
                    className="glass-tahoe-pill flex-1 rounded-full px-4 py-2.5 text-xs font-semibold text-[#5E4F49] transition active:scale-[0.98]"
                  >
                    {dialog.cancelLabel}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => closeWith(true)}
                  className={`flex-1 rounded-full px-4 py-2.5 text-xs font-semibold text-white transition active:scale-[0.98] ${
                    dialog.tone === 'danger'
                      ? 'glass-tahoe-danger'
                      : 'glass-tahoe-primary'
                  }`}
                >
                  {dialog.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </GlassDialogContext.Provider>
  );
};

export function useGlassDialog(): DialogContextValue {
  const ctx = useContext(GlassDialogContext);
  if (!ctx) {
    throw new Error('useGlassDialog must be used inside GlassDialogProvider');
  }
  return ctx;
}
