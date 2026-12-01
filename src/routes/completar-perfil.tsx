import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { CONFIG } from "@/config";
import {
  completeParticipantProfile,
  getCurrentParticipantAccess,
} from "@/integrations/supabase/participant.functions";
import {
  formatBrazilianWhatsApp,
  isParticipantProfileComplete,
  isValidBrazilianWhatsApp,
} from "@/lib/participant";

export const Route = createFileRoute("/completar-perfil")({
  ssr: false,
  beforeLoad: async () => {
    const participant = await getCurrentParticipantAccess();
    if (!participant) throw redirect({ to: "/acesso" });
    if (isParticipantProfileComplete(participant.profile)) throw redirect({ to: "/" });
    return { participant };
  },
  head: () => ({
    meta: [
      { title: "Completar cadastro | Caio Machado" },
      { name: "description", content: "Complete seus dados para acessar as avaliações." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CompleteParticipantProfile,
});

const input =
  "w-full rounded-xl border border-input bg-background px-4 py-3.5 text-base placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring";

function CompleteParticipantProfile() {
  const { participant } = Route.useRouteContext();
  const navigate = useNavigate();
  const metadataName =
    participant.user.user_metadata["full_name"] ?? participant.user.user_metadata["name"] ?? "";
  const [fullName, setFullName] = useState(
    participant.profile?.full_name || (typeof metadataName === "string" ? metadataName : ""),
  );
  const [whatsapp, setWhatsapp] = useState(participant.profile?.whatsapp ?? "");
  const [whatsappTouched, setWhatsappTouched] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWhatsappTouched(true);
    if (!isValidBrazilianWhatsApp(whatsapp)) return;
    setBusy(true);
    setMessage(null);
    try {
      await completeParticipantProfile({ fullName, whatsapp });
      await navigate({ to: "/", replace: true });
    } catch {
      setMessage("Não foi possível salvar seus dados. Confira as informações e tente novamente.");
      setBusy(false);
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
        <h1 className="text-center text-2xl font-bold">Complete seu cadastro</h1>
        <p className="mb-5 mt-2 text-center text-sm text-muted-foreground">
          Precisamos destes dados para identificar quem responde e retornar o contato quando
          necessário.
        </p>
        <form onSubmit={submit} className="flex flex-col gap-3">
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
            className={`${input} opacity-70`}
            type="email"
            placeholder="E-mail"
            readOnly
            value={participant.profile?.email ?? participant.user.email ?? ""}
          />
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
          <label className="flex cursor-pointer gap-3 py-1 text-sm text-muted-foreground">
            <input
              type="checkbox"
              required
              className="mt-0.5 size-5 shrink-0 accent-primary"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
            />
            <span>
              Concordo com o tratamento dos meus dados de contato para criar a conta e acessar os
              questionários.
            </span>
          </label>
          {message && (
            <p role="alert" className="text-sm text-destructive">
              {message}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary py-3 font-bold text-primary-foreground hover:brightness-110 disabled:opacity-60"
          >
            {busy && <Loader2 className="size-4 animate-spin" />} Salvar e acessar avaliações
          </button>
        </form>
      </section>
    </main>
  );
}
