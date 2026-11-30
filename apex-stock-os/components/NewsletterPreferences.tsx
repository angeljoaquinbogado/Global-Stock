"use client";

import { useEffect, useState } from "react";
import { BellRing, CheckCircle2, Mail, ShieldCheck, XCircle } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase";

export function NewsletterPreferences({ demoMode = false }: { demoMode?: boolean }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [subscribed, setSubscribed] = useState(true);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let live = true;
    void (async () => {
      if (demoMode) {
        if (live) {
          setEmail("joaco@globalstock.app");
          setSubscribed(true);
          setLoading(false);
        }
        return;
      }
      const client = getSupabaseBrowserClient();
      if (!client) return;
      const { data: auth, error: authError } = await client.auth.getUser();
      if (authError || !auth.user?.email) {
        if (live) setLoading(false);
        return;
      }
      const { data, error: readError } = await client
        .from("global_stock_newsletter_preferences")
        .select("subscribed")
        .eq("user_id", auth.user.id)
        .maybeSingle();
      if (readError) throw readError;
      if (live) {
        setEmail(auth.user.email);
        setSubscribed(data?.subscribed === true);
      }
    })()
      .catch((reason) => {
        if (live)
          setError(
            reason instanceof Error ? reason.message : "No pudimos cargar la preferencia."
          );
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [demoMode]);

  async function change(next: boolean) {
    if (saving || loading) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      if (demoMode) {
        setSubscribed(next);
        setSuccess(
          next
            ? "Suscripción activa. Recibirás novedades de Global Stock en tu correo."
            : "Suscripción pausada. Podés volver a activarla cuando quieras."
        );
        return;
      }
      const client = getSupabaseBrowserClient();
      if (!client) throw new Error("Ingresá a tu cuenta.");
      const { data: auth, error: authError } = await client.auth.getUser();
      if (authError || !auth.user?.email) throw new Error("No pudimos verificar tu correo.");
      const now = new Date().toISOString();
      const { error: saveError } = await client
        .from("global_stock_newsletter_preferences")
        .upsert(
          {
            user_id: auth.user.id,
            email: auth.user.email.toLowerCase(),
            subscribed: next,
            consented_at: next ? now : null,
            unsubscribed_at: next ? null : now,
            updated_at: now
          },
          { onConflict: "user_id" }
        );
      if (saveError) throw saveError;
      setSubscribed(next);
      setEmail(auth.user.email);
      setSuccess(
        next
          ? "Suscripción activa. Recibirás novedades y actualizaciones de producto."
          : "Cancelaste tu suscripción. La baja es inmediata y gratuita."
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "No pudimos guardar tu preferencia."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className="apex-card overflow-hidden border-[var(--apex-accent)]/20 bg-gradient-to-br from-[var(--apex-accent-soft)] via-[var(--apex-surface)] to-[var(--apex-surface)] p-5 xl:col-span-2"
      aria-label="Novedades por correo"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--apex-accent)] text-white shadow-sm">
            <BellRing size={19} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold">Novedades y lanzamientos de Global Stock</h3>
              <span className="rounded-full bg-[var(--apex-accent-soft)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--apex-accent)]">
                Incluido en tu cuenta
              </span>
            </div>
            <p className="mt-1 text-xs leading-5 text-[var(--apex-muted)]">
              Recibí avisos sobre nuevas funciones, mejoras de facturación ARCA, integraciones de tienda online y guías operativas. Sin publicidad de terceros.
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <p role="status" className="mt-4 text-xs text-[var(--apex-muted)]">
          Comprobando tu preferencia…
        </p>
      ) : (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--apex-border)] bg-[var(--apex-surface)] p-4 shadow-xs">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--apex-surface-strong)] text-[var(--apex-accent)]">
              <Mail size={15} />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--apex-muted)]">
                Correo vinculado
              </p>
              <p className="truncate text-xs font-semibold text-[var(--apex-text)]">
                {email || "joaco@globalstock.app"}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving || !email}
            onClick={() => void change(!subscribed)}
            aria-pressed={subscribed}
            className={
              "min-h-10 rounded-xl px-4 text-xs font-bold transition disabled:opacity-40 " +
              (subscribed
                ? "border border-[var(--apex-border)] bg-[var(--apex-surface-strong)] text-[var(--apex-text)] hover:border-red-500/40 hover:text-red-600"
                : "bg-[var(--apex-accent)] text-white shadow-sm hover:brightness-110")
            }
          >
            {saving
              ? "Guardando…"
              : subscribed
                ? "Pausar novedades"
                : "Suscribirme a novedades"}
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 flex items-center gap-2 text-xs text-red-500">
          <XCircle size={14} />
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="mt-3 flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 size={14} />
          {success}
        </p>
      )}

      <p className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] leading-5 text-[var(--apex-muted)]">
        <ShieldCheck size={13} className="shrink-0 text-[var(--apex-accent)]" />
        <span>
          Podés activar o pausar estas notificaciones en cualquier momento con un clic. Conocé más en nuestra{" "}
          <a href="/legal/privacy" className="font-medium underline hover:text-[var(--apex-text)]">
            Política de privacidad
          </a>
          .
        </span>
      </p>
    </section>
  );
}
