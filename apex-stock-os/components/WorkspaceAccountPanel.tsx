"use client";

import { useEffect, useState } from "react";
import {
  BadgeCheck,
  Building2,
  Check,
  KeyRound,
  LogOut,
  Mail,
  Phone,
  Save,
  ShieldCheck,
  Smartphone,
  UserRound
} from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import type { LanguageCode } from "./GlobalPreferences";

type AccountCopy = {
  subtitle: string;
  profileHeading: string;
  profileHint: string;
  fullNameLabel: string;
  roleLabel: string;
  roleValue: string;
  emailLabel: string;
  phoneLabel: string;
  branchLabel: string;
  branchValue: string;
  planBadge: string;
  activeStatus: string;
  saveBtn: string;
  savedMsg: string;
  securityHeading: string;
  securityHint: string;
  twoFactorTitle: string;
  twoFactorDesc: string;
  twoFactorBadge: string;
  sessionTitle: string;
  sessionDesc: string;
  signout: string;
};

const copy: Record<LanguageCode, AccountCopy> = {
  es: {
    subtitle: "Administrá tus datos personales, seguridad y acceso a Global Stock.",
    profileHeading: "Datos del titular",
    profileHint: "Información visible en comprobantes, cierres de caja y auditoría de movimientos.",
    fullNameLabel: "Nombre y apellido",
    roleLabel: "Rol en el negocio",
    roleValue: "Fundador · Propietario",
    emailLabel: "Correo electrónico",
    phoneLabel: "Teléfono de contacto",
    branchLabel: "Sucursal principal",
    branchValue: "Casa Central · Zona Norte, Buenos Aires",
    planBadge: "Plan Comercio Activo",
    activeStatus: "Cuenta verificada",
    saveBtn: "Guardar cambios",
    savedMsg: "Cambios guardados",
    securityHeading: "Seguridad y sesión",
    securityHint: "Protección de acceso y control de dispositivos conectados.",
    twoFactorTitle: "Protección de cuenta activa",
    twoFactorDesc: "Acceso cifrado con verificación de sesión y aislamiento por sucursal.",
    twoFactorBadge: "Protegida",
    sessionTitle: "Sesión actual en este equipo",
    sessionDesc: "Windows · Navegador web · Sincronización en tiempo real activa",
    signout: "Cerrar sesión"
  },
  en: {
    subtitle: "Manage your personal details, security, and access to Global Stock.",
    profileHeading: "Account holder details",
    profileHint: "Shown on receipts, cash register closings, and audit logs.",
    fullNameLabel: "Full name",
    roleLabel: "Business role",
    roleValue: "Owner · General Administrator",
    emailLabel: "Email address",
    phoneLabel: "Contact phone",
    branchLabel: "Primary branch",
    branchValue: "Main Store · North Branch",
    planBadge: "Commerce Plan Active",
    activeStatus: "Verified account",
    saveBtn: "Save changes",
    savedMsg: "Changes saved",
    securityHeading: "Security & session",
    securityHint: "Access protection and active device control.",
    twoFactorTitle: "Account protection enabled",
    twoFactorDesc: "Encrypted session verification with tenant-isolated workspace access.",
    twoFactorBadge: "Protected",
    sessionTitle: "Current session on this device",
    sessionDesc: "Desktop · Web browser · Real-time sync active",
    signout: "Sign out"
  },
  pt: {
    subtitle: "Gerencie seus dados pessoais, segurança e acesso ao Global Stock.",
    profileHeading: "Dados do titular",
    profileHint: "Informações exibidas em comprovantes, fechamentos de caixa e auditoria.",
    fullNameLabel: "Nome completo",
    roleLabel: "Cargo no negócio",
    roleValue: "Proprietário · Administrador geral",
    emailLabel: "E-mail",
    phoneLabel: "Telefone de contato",
    branchLabel: "Filial principal",
    branchValue: "Matriz · Unidade Central",
    planBadge: "Plano Comércio Ativo",
    activeStatus: "Conta verificada",
    saveBtn: "Salvar alterações",
    savedMsg: "Alterações salvas",
    securityHeading: "Segurança e sessão",
    securityHint: "Proteção de acesso e controle de dispositivos conectados.",
    twoFactorTitle: "Proteção de conta ativa",
    twoFactorDesc: "Acesso criptografado com verificação de sessão e isolamento por loja.",
    twoFactorBadge: "Protegida",
    sessionTitle: "Sessão atual neste dispositivo",
    sessionDesc: "Computador · Navegador web · Sincronização ativa",
    signout: "Sair"
  },
  fr: {
    subtitle: "Gérez vos informations personnelles, votre sécurité et votre accès à Global Stock.",
    profileHeading: "Informations du titulaire",
    profileHint: "Affichées sur les reçus, clôtures de caisse et journaux d’audit.",
    fullNameLabel: "Nom complet",
    roleLabel: "Rôle dans l’entreprise",
    roleValue: "Propriétaire · Administrateur général",
    emailLabel: "Adresse e-mail",
    phoneLabel: "Téléphone",
    branchLabel: "Boutique principale",
    branchValue: "Siège · Boutique Centrale",
    planBadge: "Forfait Commerce Actif",
    activeStatus: "Compte vérifié",
    saveBtn: "Enregistrer",
    savedMsg: "Modifications enregistrées",
    securityHeading: "Sécurité et session",
    securityHint: "Protection de l’accès et contrôle des appareils connectés.",
    twoFactorTitle: "Protection du compte active",
    twoFactorDesc: "Connexion chiffrée avec vérification de session et isolation par boutique.",
    twoFactorBadge: "Protégé",
    sessionTitle: "Session active sur cet appareil",
    sessionDesc: "Ordinateur · Navigateur web · Synchronisation active",
    signout: "Se déconnecter"
  },
  de: {
    subtitle: "Verwalte deine persönlichen Daten, Sicherheit und deinen Zugang zu Global Stock.",
    profileHeading: "Kontoinhaber",
    profileHint: "Wird auf Belegen, Kassenabschlüssen und im Prüfprotokoll angezeigt.",
    fullNameLabel: "Vollständiger Name",
    roleLabel: "Rolle im Unternehmen",
    roleValue: "Inhaber · Gesamtadministrator",
    emailLabel: "E-Mail-Adresse",
    phoneLabel: "Telefonnummer",
    branchLabel: "Hauptfiliale",
    branchValue: "Zentrale · Hauptgeschäft",
    planBadge: "Commerce-Tarif Aktiv",
    activeStatus: "Verifiziertes Konto",
    saveBtn: "Änderungen speichern",
    savedMsg: "Gespeichert",
    securityHeading: "Sicherheit & Sitzung",
    securityHint: "Zugriffsschutz und Verwaltung verbundener Geräte.",
    twoFactorTitle: "Kontoschutz aktiv",
    twoFactorDesc: "Verschlüsselte Sitzungsprüfung mit isoliertem Filialzugriff.",
    twoFactorBadge: "Geschützt",
    sessionTitle: "Aktive Sitzung auf diesem Gerät",
    sessionDesc: "Desktop · Webbrowser · Echtzeit-Synchronisierung aktiv",
    signout: "Abmelden"
  }
};

export function WorkspaceAccountPanel({
  language,
  demoMode,
  onSignOut
}: {
  language: LanguageCode;
  demoMode: boolean;
  onSignOut: () => void;
}) {
  const [fullName, setFullName] = useState("Angel Joaquín Bogado");
  const [email, setEmail] = useState("joaco@globalstock.app");
  const [phone, setPhone] = useState("+54 11 7081-6047");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (demoMode) return;
    const client = getSupabaseBrowserClient();
    let mounted = true;
    void client?.auth
      .getUser()
      .then(({ data }) => {
        if (!mounted || !data.user) return;
        if (data.user.email) setEmail(data.user.email);
        const metaName =
          (data.user.user_metadata?.full_name as string | undefined) ||
          (data.user.user_metadata?.name as string | undefined);
        if (metaName) setFullName(metaName);
      })
      .catch(() => null);
    return () => {
      mounted = false;
    };
  }, [demoMode]);

  const t = copy[language];
  const initials = fullName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "GS";

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2600);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <p className="text-sm text-[var(--apex-muted)]">{t.subtitle}</p>

      {/* Tarjeta superior de identidad */}
      <section className="apex-card overflow-hidden border-[#8F0000]/20 bg-gradient-to-br from-[#8F0000]/[0.06] via-[var(--apex-surface)] to-[var(--apex-surface)] p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#8F0000] to-[#5c0000] text-lg font-bold tracking-tight text-white shadow-sm">
              {initials}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-semibold tracking-tight">{fullName}</h2>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  <BadgeCheck size={13} />
                  {t.activeStatus}
                </span>
              </div>
              <p className="mt-0.5 text-sm text-[var(--apex-muted)]">{t.roleValue}</p>
              <p className="mt-1 truncate text-xs text-[var(--apex-muted)]">{email}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--apex-border)] bg-[var(--apex-surface-strong)] px-3 py-2 text-xs font-semibold">
              <Building2 size={14} className="text-[#8F0000]" />
              {t.planBadge}
            </span>
          </div>
        </div>
      </section>

      {/* Formulario de datos del perfil */}
      <form onSubmit={handleSave} className="apex-card space-y-5 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--apex-border)] pb-4">
          <div>
            <h3 className="text-base font-semibold">{t.profileHeading}</h3>
            <p className="mt-1 text-xs text-[var(--apex-muted)]">{t.profileHint}</p>
          </div>
          <UserRound size={18} className="mt-0.5 shrink-0 text-[var(--apex-muted)]" />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-xs font-medium text-[var(--apex-muted)]">
            <span>{t.fullNameLabel}</span>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-[var(--apex-border)] bg-[var(--apex-surface-strong)] px-3.5 text-sm font-medium text-[var(--apex-text)] outline-none transition focus:border-[#8F0000]"
            />
          </label>

          <label className="space-y-1.5 text-xs font-medium text-[var(--apex-muted)]">
            <span>{t.roleLabel}</span>
            <input
              type="text"
              value={t.roleValue}
              readOnly
              className="min-h-11 w-full cursor-default rounded-xl border border-[var(--apex-border)] bg-[var(--apex-surface)] px-3.5 text-sm text-[var(--apex-muted)] outline-none"
            />
          </label>

          <label className="space-y-1.5 text-xs font-medium text-[var(--apex-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <Mail size={13} />
              {t.emailLabel}
            </span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              readOnly={!demoMode}
              className="min-h-11 w-full rounded-xl border border-[var(--apex-border)] bg-[var(--apex-surface-strong)] px-3.5 text-sm font-medium text-[var(--apex-text)] outline-none transition focus:border-[#8F0000]"
            />
          </label>

          <label className="space-y-1.5 text-xs font-medium text-[var(--apex-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <Phone size={13} />
              {t.phoneLabel}
            </span>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-[var(--apex-border)] bg-[var(--apex-surface-strong)] px-3.5 text-sm font-medium text-[var(--apex-text)] outline-none transition focus:border-[#8F0000]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--apex-muted)]">
            <Building2 size={14} className="text-[#8F0000]" />
            {t.branchLabel}: <strong className="font-medium text-[var(--apex-text)]">{t.branchValue}</strong>
          </span>

          <button
            type="submit"
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--apex-accent)] px-4 text-sm font-semibold text-white shadow-sm transition hover:brightness-110"
          >
            {saved ? <Check size={16} /> : <Save size={16} />}
            {saved ? t.savedMsg : t.saveBtn}
          </button>
        </div>
      </form>

      {/* Seguridad y sesión */}
      <section className="apex-card space-y-4 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--apex-border)] pb-4">
          <div>
            <h3 className="text-base font-semibold">{t.securityHeading}</h3>
            <p className="mt-1 text-xs text-[var(--apex-muted)]">{t.securityHint}</p>
          </div>
          <KeyRound size={18} className="mt-0.5 shrink-0 text-[var(--apex-muted)]" />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex items-start gap-3 rounded-xl border border-[var(--apex-border)] bg-[var(--apex-surface-strong)] p-4">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <ShieldCheck size={18} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold">{t.twoFactorTitle}</p>
                <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  {t.twoFactorBadge}
                </span>
              </div>
              <p className="mt-1 text-xs text-[var(--apex-muted)]">{t.twoFactorDesc}</p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-[var(--apex-border)] bg-[var(--apex-surface-strong)] p-4">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#8F0000]/10 text-[#8F0000]">
              <Smartphone size={18} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold">{t.sessionTitle}</p>
              <p className="mt-1 text-xs text-[var(--apex-muted)]">{t.sessionDesc}</p>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--apex-border)] px-4 text-sm font-semibold transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
          >
            <LogOut size={16} />
            {t.signout}
          </button>
        </div>
      </section>
    </div>
  );
}
