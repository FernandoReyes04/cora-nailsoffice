import React, { useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { getSupabaseClient } from '../lib/supabase';
import { confirmProfileOnboarding } from '../lib/repository';
import type { UserProfile } from '../types';

type AuthScreen = 'login' | 'register' | 'verify' | 'forgot' | 'reset_password';

interface AuthGateProps {
  /** If user is already authenticated & verified but hasn't confirmed onboarding data yet */
  pendingOnboardingUser?: User | null;
  pendingProfile?: UserProfile | null;
  isRevoked?: boolean;
  isPasswordRecovery?: boolean;
  onOnboardingComplete?: (profile: UserProfile) => void;
  onPasswordUpdated?: () => void;
  onSignOut?: () => Promise<void>;
}

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 30;

function getPasswordChecks(pwd: string) {
  return {
    length: pwd.length >= 8,
    upper: /[A-Z]/.test(pwd),
    lower: /[a-z]/.test(pwd),
    number: /[0-9]/.test(pwd),
    symbol: /[^A-Za-z0-9]/.test(pwd),
  };
}

export const AuthGate: React.FC<AuthGateProps> = ({
  pendingOnboardingUser,
  pendingProfile,
  isRevoked = false,
  isPasswordRecovery = false,
  onOnboardingComplete,
  onPasswordUpdated,
  onSignOut,
}) => {
  const initialInviteFromUrl = useMemo(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (params.get('invite') ?? '').trim().toUpperCase();
    } catch {
      return '';
    }
  }, []);

  const [screen, setScreen] = useState<AuthScreen>(
    isPasswordRecovery
      ? 'reset_password'
      : initialInviteFromUrl
        ? 'register'
        : 'login'
  );

  // Form fields
  const [inviteCode, setInviteCode] = useState(initialInviteFromUrl);
  const [fromInviteLink] = useState(Boolean(initialInviteFromUrl));
  const [fullName, setFullName] = useState(pendingProfile?.fullName ?? '');
  const [phone, setPhone] = useState(pendingProfile?.phone ?? '');
  const [email, setEmail] = useState(pendingOnboardingUser?.email ?? '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [confirmDataChecked, setConfirmDataChecked] = useState(true);

  // Status & security controls
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number>(0);
  const [lockoutRemaining, setLockoutRemaining] = useState(0);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (isPasswordRecovery) setScreen('reset_password');
  }, [isPasswordRecovery]);

  // Clean ?invite= from the browser address bar after capturing it
  useEffect(() => {
    if (initialInviteFromUrl) {
      try {
        const cleanUrl = `${window.location.origin}${window.location.pathname}`;
        window.history.replaceState({}, document.title, cleanUrl);
      } catch {
        // ignore
      }
    }
  }, [initialInviteFromUrl]);

  useEffect(() => {
    if (pendingProfile) {
      setFullName(pendingProfile.fullName || '');
      setPhone(pendingProfile.phone || '');
    }
  }, [pendingProfile]);

  // Countdown for brute-force lockout & resend cooldown
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      if (lockoutUntil > now) {
        setLockoutRemaining(Math.ceil((lockoutUntil - now) / 1000));
      } else if (lockoutRemaining > 0) {
        setLockoutRemaining(0);
        setFailedAttempts(0);
      }
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutUntil, lockoutRemaining]);

  const pwdChecks = useMemo(() => getPasswordChecks(password), [password]);
  const isStrongPassword =
    pwdChecks.length &&
    pwdChecks.upper &&
    pwdChecks.lower &&
    pwdChecks.number &&
    pwdChecks.symbol;

  const getRedirectUrl = () =>
    `${window.location.origin}${window.location.pathname}`;

  const resetMessages = () => {
    setErrorMsg(null);
    setInfoMsg(null);
  };

  // ---- Handlers ----

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    if (lockoutRemaining > 0) {
      setErrorMsg(
        `Demasiados intentos fallidos. Espera ${lockoutRemaining}s antes de intentar de nuevo.`
      );
      return;
    }

    setLoading(true);
    try {
      const sb = getSupabaseClient();
      const { error } = await sb.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        const msg = error.message.toLowerCase();
        if (msg.includes('email not confirmed')) {
          setScreen('verify');
          setInfoMsg(
            'Tu correo aún no ha sido verificado. Revisa tu bandeja de entrada o reenvía el enlace.'
          );
          return;
        }
        const nextFailed = failedAttempts + 1;
        setFailedAttempts(nextFailed);
        if (nextFailed >= MAX_FAILED_ATTEMPTS) {
          setLockoutUntil(Date.now() + LOCKOUT_SECONDS * 1000);
          setLockoutRemaining(LOCKOUT_SECONDS);
          setErrorMsg(
            `Acceso bloqueado temporalmente (${LOCKOUT_SECONDS}s) por múltiples intentos fallidos.`
          );
        } else {
          setErrorMsg('Correo o contraseña incorrectos.');
        }
      } else {
        setFailedAttempts(0);
      }
    } catch {
      setErrorMsg('Error de conexión al intentar iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    const cleanCode = inviteCode.trim().toUpperCase();
    if (!cleanCode) {
      setErrorMsg(
        'Necesitas un código de invitación del local para crear una cuenta.'
      );
      return;
    }
    if (!fullName.trim()) {
      setErrorMsg('Ingresa tu nombre completo.');
      return;
    }
    if (!isStrongPassword) {
      setErrorMsg(
        'La contraseña debe cumplir todos los requisitos de seguridad.'
      );
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Las contraseñas no coinciden.');
      return;
    }

    setLoading(true);
    try {
      const sb = getSupabaseClient();
      const cleanEmail = email.trim().toLowerCase();
      const { data, error } = await sb.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: getRedirectUrl(),
          data: {
            full_name: fullName.trim(),
            invite_code: cleanCode,
          },
        },
      });

      if (error) {
        const lower = error.message.toLowerCase();
        if (lower.includes('already registered')) {
          setErrorMsg('Este correo ya está registrado. Intenta iniciar sesión.');
        } else if (
          lower.includes('database error saving new user') ||
          lower.includes('código de invitación') ||
          lower.includes('check_violation')
        ) {
          setErrorMsg(
            'Código de invitación inválido, expirado o ya utilizado. Solicita un código nuevo a la administradora de CORA — Nailsoffice.'
          );
        } else {
          setErrorMsg(error.message);
        }
        return;
      }

      // If Supabase requires email confirmation, session is null until verified
      if (!data.session) {
        setResendCooldown(60);
        setScreen('verify');
      }
    } catch {
      setErrorMsg('No se pudo crear la cuenta. Intenta de nuevo.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyAndContinue = async (silent = false) => {
    if (!email.trim() || !password) {
      if (!silent) {
        resetMessages();
        setScreen('login');
      }
      return;
    }
    if (!silent) {
      resetMessages();
      setLoading(true);
    }
    try {
      const sb = getSupabaseClient();
      const { error } = await sb.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error && !silent) {
        if (error.message.toLowerCase().includes('email not confirmed')) {
          setInfoMsg(
            'Aún no detectamos la confirmación. Abre el enlace en tu correo y vuelve a tocar este botón.'
          );
        } else {
          setScreen('login');
        }
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // Auto-check email verification as soon as the user switches back to Safari from their Mail app
  useEffect(() => {
    if (screen !== 'verify' || !email.trim() || !password) return;
    const onReturn = () => {
      if (document.visibilityState === 'visible') {
        handleVerifyAndContinue(true);
      }
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
    };
  }, [screen, email, password]);

  const handleResendVerification = async () => {
    if (resendCooldown > 0 || !email.trim()) return;
    resetMessages();
    setLoading(true);
    try {
      const sb = getSupabaseClient();
      const { error } = await sb.auth.resend({
        type: 'signup',
        email: email.trim().toLowerCase(),
        options: { emailRedirectTo: getRedirectUrl() },
      });
      if (error) {
        setErrorMsg(error.message);
      } else {
        setResendCooldown(60);
        setInfoMsg('Correo de verificación reenviado. Revisa tu bandeja y Spam.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!email.trim()) {
      setErrorMsg('Ingresa tu correo electrónico.');
      return;
    }
    setLoading(true);
    try {
      const sb = getSupabaseClient();
      const { error } = await sb.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        { redirectTo: getRedirectUrl() }
      );
      if (error) {
        setErrorMsg(error.message);
      } else {
        setInfoMsg(
          'Si el correo existe en el sistema, recibirás un enlace para restablecer tu contraseña.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!isStrongPassword) {
      setErrorMsg('La nueva contraseña debe cumplir todos los requisitos.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Las contraseñas no coinciden.');
      return;
    }
    setLoading(true);
    try {
      const sb = getSupabaseClient();
      const { error } = await sb.auth.updateUser({ password });
      if (error) {
        setErrorMsg(error.message);
      } else {
        setInfoMsg('Contraseña actualizada correctamente.');
        onPasswordUpdated?.();
      }
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!fullName.trim()) {
      setErrorMsg('Confirma tu nombre completo para continuar.');
      return;
    }
    if (!confirmDataChecked) {
      setErrorMsg('Debes confirmar tus datos para acceder a la plataforma.');
      return;
    }
    setLoading(true);
    try {
      const updated = await confirmProfileOnboarding({
        fullName: fullName.trim(),
        studioName: 'CORA — Nailsoffice',
        phone: phone.trim(),
      });
      onOnboardingComplete?.(updated);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudieron confirmar tus datos.'
      );
    } finally {
      setLoading(false);
    }
  };

  // ==================== PANEL 0: ACCESO REVOCADO ====================
  if (isRevoked) {
    return (
      <AuthShell
        subtitle="Acceso restringido"
        title="Cuenta desactivada"
        badgeText="Acceso revocado"
      >
        <div className="glass-tahoe-card space-y-3 rounded-3xl p-5 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#FDF1F1] text-[#A65359]">
            <Lock className="h-6 w-6" />
          </div>
          <p className="text-xs leading-relaxed text-[#5E4F49]">
            Tu acceso al estudio <strong>CORA — Nailsoffice</strong> fue desactivado por la administradora.
          </p>
          <p className="text-[11px] text-[#7A6B65]">
            Si crees que es un error, comunícate con la dueña del estudio para reactivar tu cuenta.
          </p>
        </div>
        {onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            className="glass-tahoe-primary mt-4 flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-xs font-semibold text-white"
          >
            <LogOut className="h-4 w-4" />
            Cerrar sesión
          </button>
        )}
      </AuthShell>
    );
  }

  // ==================== PANEL 4: CONFIRMAR DATOS (POST-LOGIN) ====================
  if (pendingOnboardingUser && !isPasswordRecovery) {
    return (
      <AuthShell
        subtitle="Verificación completada"
        title="Confirma tus datos"
        badgeText="Acceso Protegido"
      >
        <div className="mb-4 flex items-center gap-2.5 rounded-2xl border border-[#CBE0C8] bg-[#EAF1E9]/85 px-3.5 py-2.5 text-xs text-[#4F6B4C]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <div className="min-w-0">
            <p className="font-bold">Correo verificado</p>
            <p className="truncate text-[11px] opacity-90">
              {pendingOnboardingUser.email}
            </p>
          </div>
        </div>

        {errorMsg && <ErrorBanner message={errorMsg} />}

        <form onSubmit={handleConfirmOnboarding} className="space-y-3.5">
          <div className="glass-tahoe-card space-y-3 rounded-3xl p-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#7A6B65]">
                Tu nombre completo *
              </label>
              <div className="relative">
                <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C88A8E]" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ej. Cora Martínez"
                  className="w-full rounded-2xl border border-white/80 bg-white/80 py-2.5 pl-10 pr-3.5 text-sm text-[#2C221E] focus:border-[#C88A8E] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#7A6B65]">
                Tu teléfono / WhatsApp *
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C88A8E]" />
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="55 1234 5678"
                  className="w-full rounded-2xl border border-white/80 bg-white/80 py-2.5 pl-10 pr-3.5 text-sm text-[#2C221E] focus:border-[#C88A8E] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 pt-1 text-xs text-[#5E4F49] select-none">
              <input
                type="checkbox"
                checked={confirmDataChecked}
                onChange={(e) => setConfirmDataChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#2C221E]"
              />
              <span>
                Confirmo que mis datos son correctos para acceder a mi agenda privada.
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="glass-tahoe-primary flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-xs font-semibold text-white transition active:scale-[0.98] disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            {loading ? 'Confirmando...' : 'Confirmar y entrar a la plataforma'}
          </button>

          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              className="glass-tahoe-pill flex w-full items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-semibold text-[#7A6B65]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Usar otra cuenta
            </button>
          )}
        </form>
      </AuthShell>
    );
  }

  // ==================== PANEL 3: VERIFICACIÓN DE CORREO ====================
  if (screen === 'verify') {
    return (
      <AuthShell
        subtitle="Verificación obligatoria"
        title="Revisa tu correo"
        badgeText="Paso 2 de 2"
      >
        <div className="glass-tahoe-card space-y-3 rounded-3xl p-5 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#FADDE0] to-[#F4DEC8] text-[#A6656A] shadow-xs">
            <Mail className="h-6 w-6" />
          </div>
          <p className="text-xs leading-relaxed text-[#5E4F49]">
            Enviamos un enlace de verificación a:
          </p>
          <p className="truncate rounded-xl bg-white/80 px-3 py-2 text-xs font-bold text-[#2C221E]">
            {email || 'tu correo electrónico'}
          </p>
          <div className="space-y-1.5 rounded-2xl bg-[#FAF6F2]/90 p-3 text-left text-[11px] leading-relaxed text-[#6B5B55]">
            <p>
              <strong>1.</strong> Abre el correo (revisa también <em>Spam</em>) y toca el enlace de confirmación.
            </p>
            <p>
              <strong>2.</strong> Si el enlace te redirige aquí, entrarás automáticamente. Si abriste el enlace desde otra app, <strong>solo regresa a esta pestaña</strong> y te daremos acceso al instante.
            </p>
          </div>
        </div>

        {errorMsg && <ErrorBanner message={errorMsg} />}
        {infoMsg && <InfoBanner message={infoMsg} />}

        <div className="mt-4 space-y-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={() => handleVerifyAndContinue(false)}
            className="glass-tahoe-primary flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-xs font-semibold text-white transition active:scale-[0.98] disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            {loading
              ? 'Verificando confirmación...'
              : 'Ya confirmé mi correo · Entrar ahora'}
          </button>

          <button
            type="button"
            disabled={loading || resendCooldown > 0}
            onClick={handleResendVerification}
            className="glass-tahoe-pill flex w-full items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-semibold text-[#5E4F49] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {resendCooldown > 0
              ? `Reenviar en ${resendCooldown}s`
              : 'Reenviar correo de verificación'}
          </button>

          <button
            type="button"
            onClick={() => {
              resetMessages();
              setScreen('login');
            }}
            className="w-full py-1.5 text-center text-[11px] font-semibold text-[#8E7D76] hover:text-[#2C221E]"
          >
            Volver a iniciar sesión con otra cuenta
          </button>
        </div>
      </AuthShell>
    );
  }

  // ==================== PANEL 5: RECUPERAR / NUEVA CONTRASEÑA ====================
  if (screen === 'forgot' || screen === 'reset_password') {
    return (
      <AuthShell
        subtitle="Seguridad de cuenta"
        title={
          screen === 'forgot' ? 'Recuperar acceso' : 'Nueva contraseña'
        }
        badgeText="Acceso Protegido"
      >
        {errorMsg && <ErrorBanner message={errorMsg} />}
        {infoMsg && <InfoBanner message={infoMsg} />}

        {screen === 'forgot' ? (
          <form onSubmit={handleForgotPassword} className="space-y-3.5">
            <div className="glass-tahoe-card space-y-3 rounded-3xl p-4">
              <p className="text-xs text-[#6B5B55]">
                Ingresa el correo con el que te registraste y te enviaremos un enlace seguro para cambiar tu contraseña.
              </p>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C88A8E]" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="correo@ejemplo.com"
                  className="w-full rounded-2xl border border-white/80 bg-white/80 py-2.5 pl-10 pr-3.5 text-sm text-[#2C221E] focus:border-[#C88A8E] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="glass-tahoe-primary flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-xs font-semibold text-white transition disabled:opacity-50"
            >
              <KeyRound className="h-4 w-4" />
              {loading ? 'Enviando...' : 'Enviar enlace de recuperación'}
            </button>

            <button
              type="button"
              onClick={() => {
                resetMessages();
                setScreen('login');
              }}
              className="glass-tahoe-pill flex w-full items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-semibold text-[#5E4F49]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Volver a iniciar sesión
            </button>
          </form>
        ) : (
          <form onSubmit={handleUpdatePassword} className="space-y-3.5">
            <div className="glass-tahoe-card space-y-3 rounded-3xl p-4">
              <PasswordInput
                label="Nueva contraseña"
                value={password}
                onChange={setPassword}
                show={showPassword}
                onToggleShow={() => setShowPassword((v) => !v)}
              />
              <PasswordChecklist checks={pwdChecks} />
              <PasswordInput
                label="Confirmar nueva contraseña"
                value={confirmPassword}
                onChange={setConfirmPassword}
                show={showPassword}
                onToggleShow={() => setShowPassword((v) => !v)}
              />
            </div>

            <button
              type="submit"
              disabled={loading || !isStrongPassword}
              className="glass-tahoe-primary flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-xs font-semibold text-white transition disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              {loading ? 'Guardando...' : 'Guardar nueva contraseña'}
            </button>
          </form>
        )}
      </AuthShell>
    );
  }

  // ==================== PANEL 1 & 2: LOGIN & REGISTRO ====================
  const isRegister = screen === 'register';

  return (
    <AuthShell
      subtitle="Acceso privado al estudio"
      title={isRegister ? 'Crear cuenta' : 'Iniciar sesión'}
      badgeText="Conexión cifrada"
    >
      {/* Segmented Login / Register Switch */}
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-full border border-white/80 bg-white/55 p-1">
        <button
          type="button"
          onClick={() => {
            resetMessages();
            setScreen('login');
          }}
          className={`rounded-full py-2 text-xs font-semibold transition ${
            !isRegister
              ? 'bg-[#2C221E] text-white shadow-xs'
              : 'text-[#7A6B65] hover:text-[#2C221E]'
          }`}
        >
          Iniciar sesión
        </button>
        <button
          type="button"
          onClick={() => {
            resetMessages();
            setScreen('register');
          }}
          className={`rounded-full py-2 text-xs font-semibold transition ${
            isRegister
              ? 'bg-[#2C221E] text-white shadow-xs'
              : 'text-[#7A6B65] hover:text-[#2C221E]'
          }`}
        >
          Crear cuenta
        </button>
      </div>

      {errorMsg && <ErrorBanner message={errorMsg} />}
      {infoMsg && <InfoBanner message={infoMsg} />}

      <form
        onSubmit={isRegister ? handleRegister : handleLogin}
        className="space-y-3.5"
      >
        <div className="glass-tahoe-card space-y-3 rounded-3xl p-4">
          {isRegister && (
            <>
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-[#7A6B65]">
                    Código de invitación del local *
                  </label>
                  {fromInviteLink && inviteCode === initialInviteFromUrl && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF1E9] px-2 py-0.5 text-[10px] font-semibold text-[#4F6B4C]">
                      <CheckCircle2 className="h-3 w-3" />
                      Link aplicado
                    </span>
                  )}
                </div>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C9A46B]" />
                  <input
                    type="text"
                    required
                    autoComplete="off"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                    placeholder="CORA-XXXX-XXXX"
                    className="w-full rounded-2xl border border-white/80 bg-white/80 py-2.5 pl-10 pr-3.5 font-mono text-sm font-semibold tracking-wider text-[#2C221E] uppercase focus:border-[#C88A8E] focus:bg-white focus:outline-none"
                  />
                </div>
                <p className="mt-1 text-[10px] text-[#8E7D76]">
                  Solo personal autorizado del estudio puede registrarse con un código de 1 solo uso.
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#7A6B65]">
                  Nombre completo *
                </label>
                <div className="relative">
                  <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C88A8E]" />
                  <input
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Tu nombre completo"
                    className="w-full rounded-2xl border border-white/80 bg-white/80 py-2.5 pl-10 pr-3.5 text-sm text-[#2C221E] focus:border-[#C88A8E] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#7A6B65]">
              Correo electrónico *
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C88A8E]" />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="correo@ejemplo.com"
                className="w-full rounded-2xl border border-white/80 bg-white/80 py-2.5 pl-10 pr-3.5 text-sm text-[#2C221E] focus:border-[#C88A8E] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <PasswordInput
            label="Contraseña *"
            value={password}
            onChange={setPassword}
            show={showPassword}
            onToggleShow={() => setShowPassword((v) => !v)}
            autoComplete={isRegister ? 'new-password' : 'current-password'}
          />

          {isRegister && (
            <>
              <PasswordChecklist checks={pwdChecks} />
              <PasswordInput
                label="Confirmar contraseña *"
                value={confirmPassword}
                onChange={setConfirmPassword}
                show={showPassword}
                onToggleShow={() => setShowPassword((v) => !v)}
                autoComplete="new-password"
              />
            </>
          )}
        </div>

        {!isRegister && (
          <div className="flex justify-end px-1">
            <button
              type="button"
              onClick={() => {
                resetMessages();
                setScreen('forgot');
              }}
              className="text-xs font-semibold text-[#A6656A] hover:underline"
            >
              ¿Olvidaste tu contraseña?
            </button>
          </div>
        )}

        <button
          type="submit"
          disabled={loading || lockoutRemaining > 0}
          className="glass-tahoe-primary flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-xs font-semibold text-white transition active:scale-[0.98] disabled:opacity-50"
        >
          <Lock className="h-4 w-4" />
          {loading
            ? isRegister
              ? 'Creando cuenta...'
              : 'Verificando acceso...'
            : lockoutRemaining > 0
              ? `Bloqueado (${lockoutRemaining}s)`
              : isRegister
                ? 'Crear cuenta y verificar correo'
                : 'Acceder a la plataforma'}
        </button>
      </form>
    </AuthShell>
  );
};

// ============================================================
// Subcomponents
// ============================================================

const AuthShell: React.FC<{
  subtitle: string;
  title: string;
  badgeText: string;
  children: React.ReactNode;
}> = ({ subtitle, title, badgeText, children }) => (
  <div className="relative flex min-h-dvh w-full items-center justify-center overflow-hidden bg-[#FAF6F2] p-4 pt-safe pb-safe">
    {/* Soft editorial pastel background orbs */}
    <div className="pointer-events-none fixed -top-24 -left-24 h-80 w-80 rounded-full bg-[#E8B8BC]/35 blur-3xl" />
    <div className="pointer-events-none fixed -right-24 -bottom-24 h-96 w-96 rounded-full bg-[#E6CBA4]/30 blur-3xl" />

    <div className="glass-tahoe relative w-full max-w-[420px] overflow-hidden rounded-[34px] p-5 sm:p-7">
      <div className="mb-5 flex flex-col items-center text-center">
        <img
          src="./icon-192.png"
          alt="CORA Nailsoffice"
          className="h-14 w-14 rounded-2xl object-cover shadow-md"
        />
        <span className="mt-3 inline-flex items-center gap-1 rounded-full border border-white/80 bg-white/65 px-2.5 py-0.5 text-[10px] font-semibold text-[#5C7A58]">
          <ShieldCheck className="h-3 w-3" />
          {badgeText}
        </span>
        <p className="mt-2 text-[10px] font-semibold tracking-[0.22em] text-[#B87C81] uppercase">
          {subtitle}
        </p>
        <h1 className="font-editorial text-3xl font-semibold text-[#2C221E]">
          {title}
        </h1>
      </div>

      {children}
    </div>
  </div>
);

const PasswordInput: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  onToggleShow: () => void;
  autoComplete?: string;
}> = ({ label, value, onChange, show, onToggleShow, autoComplete }) => (
  <div>
    <label className="mb-1 block text-xs font-semibold text-[#7A6B65]">
      {label}
    </label>
    <div className="relative">
      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C88A8E]" />
      <input
        type={show ? 'text' : 'password'}
        required
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="••••••••"
        className="w-full rounded-2xl border border-white/80 bg-white/80 py-2.5 pl-10 pr-10 text-sm text-[#2C221E] focus:border-[#C88A8E] focus:bg-white focus:outline-none"
      />
      <button
        type="button"
        onClick={onToggleShow}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9E8F88] hover:text-[#2C221E]"
        aria-label="Mostrar u ocultar contraseña"
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  </div>
);

const PasswordChecklist: React.FC<{
  checks: ReturnType<typeof getPasswordChecks>;
}> = ({ checks }) => {
  const items = [
    { ok: checks.length, text: '8+ caracteres' },
    { ok: checks.upper, text: 'Mayúscula' },
    { ok: checks.lower, text: 'Minúscula' },
    { ok: checks.number, text: 'Número' },
    { ok: checks.symbol, text: 'Símbolo (!@#)' },
  ];
  return (
    <div className="flex flex-wrap gap-1.5 pt-0.5">
      {items.map((item) => (
        <span
          key={item.text}
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
            item.ok
              ? 'bg-[#EAF1E9] text-[#4F6B4C]'
              : 'bg-[#F3ECE4] text-[#9E8F88]'
          }`}
        >
          <Check className="h-2.5 w-2.5" />
          {item.text}
        </span>
      ))}
    </div>
  );
};

const ErrorBanner: React.FC<{ message: string }> = ({ message }) => (
  <div className="mb-3.5 flex items-start gap-2 rounded-2xl border border-[#E6A4A8] bg-[#FDF1F1]/90 px-3.5 py-2.5 text-xs text-[#8F3A3A]">
    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
    <span>{message}</span>
  </div>
);

const InfoBanner: React.FC<{ message: string }> = ({ message }) => (
  <div className="mb-3.5 flex items-start gap-2 rounded-2xl border border-[#CBE0C8] bg-[#EAF1E9]/90 px-3.5 py-2.5 text-xs text-[#4F6B4C]">
    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
    <span>{message}</span>
  </div>
);
