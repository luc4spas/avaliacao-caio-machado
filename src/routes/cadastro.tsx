import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { CONFIG } from "@/config";
import {
  formatBrazilianWhatsApp,
  isValidBrazilianWhatsApp,
  isValidParticipantEmail,
  PARTICIPANT_PRIVACY_CONSENT_VERSION,
} from "@/lib/participant";
import { getPostLoginDestination } from "@/integrations/supabase/participant.functions";

export const Route = createFileRoute("/cadastro")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (data.session) {
      const destination = await getPostLoginDestination();
      throw redirect({ to: destination });
    }
  },
  head: () => ({
    meta: [
      { title: "Criar conta | Caio Machado" },
      { name: "description", content: "Crie sua conta para acessar as avaliações." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ParticipantRegistration,
});

const input =
  "w-full rounded-xl border border-input bg-background px-4 py-3.5 text-base placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring";
const button =
  "flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-4 py-3 font-bold text-primary-foreground hover:brightness-110 disabled:opacity-60";

function ParticipantRegistration() {
  const navigate = useNavigate();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [password, setPassword] = useState("");
  const [consent, setConsent] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  const [whatsappTouched, setWhatsappTouched] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);

  const signUpWithEmail = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEmailTouched(true);
    setWhatsappTouched(true);
    if (!isValidParticipantEmail(email) || !isValidBrazilianWhatsApp(whatsapp)) return;
    setBusy(true);
    setMessage(null);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: {
          full_name: fullName.trim(),
          whatsapp: whatsapp.trim(),
          registration_consent: consent,
          registration_consent_version: PARTICIPANT_PRIVACY_CONSENT_VERSION,
        },
      },
    });
    setBusy(false);
    if (error) {
      setMessage("Não foi possível criar a conta. Verifique os dados ou tente novamente.");
      return;
    }
    if (data.session) {
      await navigate({ to: "/completar-perfil", replace: true });
      return;
    }
    setConfirmationSent(true);
  };

  const signUpWithGoogle = async () => {
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) {
      setBusy(false);
      setMessage("Não foi possível iniciar o acesso com Google. Tente novamente.");
    }
  };

  return (
    <main className="grid min-h-dvh place-items-center px-5 py-8">
      <section className="w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-soft sm:p-8">
        <div className="mb-5 flex justify-center">
          <div className="rounded-2xl bg-brand-navy px-4 py-2">
            <img src={CONFIG.logoUrl} alt={CONFIG.clinicName} className="h-11 w-auto" />
          </div>
        </div>
        {confirmationSent ? (
          <div className="space-y-4 text-center">
            <h1 className="text-2xl font-bold">Confirme seu e-mail</h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Enviamos um link de confirmação para <strong>{email}</strong>. Confirme o endereço
              para liberar o acesso às avaliações.
            </p>
            <Link
              to="/acesso"
              className="inline-flex min-h-11 items-center text-sm font-semibold text-primary"
            >
              Ir para o login
            </Link>
          </div>
        ) : (
          <>
            <h1 className="text-center text-2xl font-bold">Criar conta de participante</h1>
            <p className="mb-5 mt-2 text-center text-sm text-muted-foreground">
              Use sua conta para acessar as avaliações e acompanhar suas respostas.
            </p>
            <button
              type="button"
              className={`${button} w-full border border-border bg-background text-foreground`}
              onClick={signUpWithGoogle}
              disabled={busy}
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <span aria-hidden="true" className="font-extrabold text-primary">
                  G
                </span>
              )}
              Continuar com Google
            </button>
            <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" /> ou com e-mail{" "}
              <span className="h-px flex-1 bg-border" />
            </div>
            <form onSubmit={signUpWithEmail} className="flex flex-col gap-3">
              <label className="sr-only" htmlFor="participant-name">
                Nome completo
              </label>
              <input
                id="participant-name"
                className={input}
                autoComplete="name"
                placeholder="Nome completo"
                maxLength={120}
                required
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
              />
              <label className="sr-only" htmlFor="participant-email">
                E-mail
              </label>
              <input
                id="participant-email"
                className={input}
                type="email"
                autoComplete="email"
                placeholder="E-mail"
                aria-invalid={emailTouched && !isValidParticipantEmail(email)}
                aria-describedby={
                  emailTouched && !isValidParticipantEmail(email)
                    ? "participant-email-error"
                    : undefined
                }
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                onBlur={() => setEmailTouched(true)}
                onInvalid={() => setEmailTouched(true)}
              />
              {emailTouched && !isValidParticipantEmail(email) && (
                <p id="participant-email-error" className="-mt-2 text-sm text-destructive">
                  Informe um e-mail válido.
                </p>
              )}
              <label className="sr-only" htmlFor="participant-whatsapp">
                WhatsApp
              </label>
              <input
                id="participant-whatsapp"
                className={input}
                type="tel"
                autoComplete="tel"
                placeholder="WhatsApp com DDD"
                inputMode="tel"
                maxLength={15}
                aria-invalid={whatsappTouched && !isValidBrazilianWhatsApp(whatsapp)}
                aria-describedby={
                  whatsappTouched && !isValidBrazilianWhatsApp(whatsapp)
                    ? "participant-whatsapp-error"
                    : undefined
                }
                required
                value={whatsapp}
                onChange={(event) => setWhatsapp(formatBrazilianWhatsApp(event.target.value))}
                onBlur={() => setWhatsappTouched(true)}
                onInvalid={() => setWhatsappTouched(true)}
              />
              {whatsappTouched && !isValidBrazilianWhatsApp(whatsapp) && (
                <p id="participant-whatsapp-error" className="-mt-2 text-sm text-destructive">
                  Informe um WhatsApp com DDD válido.
                </p>
              )}
              <label className="sr-only" htmlFor="participant-password">
                Senha
              </label>
              <div className="relative">
                <input
                  id="participant-password"
                  className={`${input} pr-12`}
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Senha (mínimo 8 caracteres)"
                  minLength={8}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <button
                  type="button"
                  className="absolute top-1/2 right-2 grid size-10 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              <label className="flex cursor-pointer gap-3 py-1 text-sm text-muted-foreground">
                <input
                  type="checkbox"
                  required
                  className="mt-0.5 size-5 shrink-0 accent-primary"
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                />
                <span>
                  Concordo com o tratamento dos meus dados de contato para criar a conta e acessar
                  os questionários.
                </span>
              </label>
              {message && (
                <p role="alert" className="text-sm text-destructive">
                  {message}
                </p>
              )}
              <button type="submit" className={button} disabled={busy}>
                {busy && <Loader2 className="size-4 animate-spin" />} Criar conta
              </button>
            </form>
            <p className="mt-5 text-center text-sm text-muted-foreground">
              Já tem conta?{" "}
              <Link to="/acesso" className="font-semibold text-primary hover:underline">
                Entrar
              </Link>
            </p>
          </>
        )}
      </section>
    </main>
  );
}
