import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ClipboardCheck,
  HeartHandshake,
  Loader2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getPostLoginDestination } from "@/integrations/supabase/participant.functions";
import { CONFIG } from "@/config";

export const Route = createFileRoute("/entrar")({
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
      { title: "Acesso às avaliações | Caio Machado" },
      { name: "description", content: "Entre na sua conta para acessar as avaliações." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ParticipantLogin,
});

const input =
  "w-full rounded-xl border border-input bg-background px-4 py-3.5 text-base placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring";
const button =
  "flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-4 py-3 font-bold text-primary-foreground hover:brightness-110 disabled:opacity-60";

function ParticipantLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const goToAccount = async () => {
    const destination = await getPostLoginDestination();
    await navigate({ to: destination, replace: true });
  };

  const signInWithEmail = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error || !data.session) {
      setBusy(false);
      if (error?.code === "email_not_confirmed") {
        setMessage("Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada.");
      } else if (error?.code === "invalid_credentials") {
        setMessage("E-mail ou senha incorretos. Confira os dados ou crie sua conta.");
      } else {
        setMessage("Não foi possível entrar. Tente novamente.");
      }
      return;
    }
    try {
      await goToAccount();
    } catch {
      setBusy(false);
      setMessage("Não foi possível verificar o acesso da conta. Tente novamente.");
    }
  };

  const signInWithGoogle = async () => {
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
    <main className="grid min-h-dvh place-items-center bg-muted/70 p-3 sm:p-6 lg:p-8">
      <div className="mx-auto grid min-h-[min(760px,calc(100dvh-4rem))] w-full max-w-6xl overflow-hidden rounded-[2rem] border border-border bg-card shadow-soft lg:grid-cols-[minmax(370px,0.88fr)_minmax(0,1.12fr)]">
        <section
          id="participant-login"
          className="order-2 flex flex-col justify-center px-6 py-8 sm:px-10 lg:order-1 lg:px-12"
        >
          <div className="mb-8 flex justify-center">
            <div className="inline-flex rounded-2xl bg-brand-navy px-4 py-2 shadow-soft">
              <img src={CONFIG.logoUrl} alt={CONFIG.clinicName} className="h-11 w-auto" />
            </div>
          </div>
          <div className="mb-6">
            <p className="text-xs font-bold tracking-[0.18em] text-primary uppercase">
              Área do participante
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">Boas-vindas</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Entre para acessar suas avaliações e continuar de onde parou.
            </p>
          </div>

          <button
            type="button"
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-border bg-background px-4 py-3 font-bold text-foreground transition hover:bg-muted disabled:opacity-60"
            onClick={signInWithGoogle}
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

          <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" /> ou entre com e-mail{" "}
            <span className="h-px flex-1 bg-border" />
          </div>

          <form onSubmit={signInWithEmail} className="flex flex-col gap-4">
            <label
              className="flex flex-col gap-1.5 text-sm font-semibold"
              htmlFor="participant-email"
            >
              E-mail
              <input
                id="participant-email"
                className={input}
                type="email"
                autoComplete="email"
                placeholder="voce@exemplo.com"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label
              className="flex flex-col gap-1.5 text-sm font-semibold"
              htmlFor="participant-password"
            >
              Senha
              <input
                id="participant-password"
                className={input}
                type="password"
                autoComplete="current-password"
                placeholder="Sua senha"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <div className="-mt-1 flex justify-end">
              <Link
                to="/recuperar-senha"
                className="min-h-10 content-center text-sm font-medium text-primary hover:underline"
              >
                Esqueceu a senha?
              </Link>
            </div>
            {message && (
              <p role="alert" className="text-sm text-destructive">
                {message}
              </p>
            )}
            <button type="submit" className={button} disabled={busy}>
              {busy && <Loader2 className="size-4 animate-spin" />} Entrar na minha conta
            </button>
          </form>

          <div className="mt-5 flex flex-col gap-2 text-center">
            <p className="text-sm text-muted-foreground">Primeira vez por aqui?</p>
            <Link
              to="/acesso"
              className="flex min-h-12 w-full items-center justify-center rounded-full border border-primary bg-background px-4 py-3 font-bold text-primary transition hover:bg-primary/5"
            >
              Criar minha conta
            </Link>
          </div>
          <p className="mt-7 border-t border-border pt-5 text-center text-xs text-muted-foreground">
            Acesso da equipe?{" "}
            <Link
              to="/login"
              className="font-semibold text-foreground underline-offset-4 hover:underline"
            >
              Entrar no painel
            </Link>
          </p>
        </section>

        <aside className="relative isolate order-1 flex min-h-[400px] flex-col justify-between overflow-hidden bg-brand-navy px-6 py-8 text-white sm:px-8 lg:order-2 lg:min-h-0 lg:px-10 lg:py-12 xl:px-14">
          <div
            aria-hidden="true"
            className="participant-login-gradient absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_85%_15%,oklch(0.56_0.11_185/0.55),transparent_38%),radial-gradient(ellipse_at_15%_90%,oklch(0.42_0.1_225/0.45),transparent_42%),linear-gradient(145deg,oklch(0.22_0.07_250),oklch(0.28_0.09_205))]"
          />
          <div
            aria-hidden="true"
            className="absolute top-[-7rem] right-[-5rem] -z-10 size-[24rem] rounded-full border border-white/10"
          />
          <div
            aria-hidden="true"
            className="absolute top-[-3rem] right-[-1rem] -z-10 size-[16rem] rounded-full border border-white/10"
          />
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold tracking-wide text-white/90">
              <Sparkles className="size-3.5 text-teal-200" />
              CUIDADO QUE COMEÇA COM INFORMAÇÃO
            </div>
            <h2 className="mt-8 max-w-xl text-4xl font-extrabold leading-tight tracking-tight xl:text-5xl">
              Mais clareza para entender o que merece atenção.
            </h2>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-white/75">
              Questionários de rastreio ajudam a organizar percepções e preparar conversas mais
              informadas com profissionais.
            </p>
            <a
              href="#participant-login"
              className="mt-6 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-bold text-brand-navy transition hover:bg-white/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white lg:hidden"
            >
              Começar agora
              <ChevronDown className="size-4" aria-hidden="true" />
            </a>
          </div>

          <div className="relative mt-10 rounded-3xl border border-white/15 bg-white/10 p-5 shadow-2xl backdrop-blur-md xl:p-6">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-white/70">Um espaço para você</p>
                <p className="mt-1 text-lg font-bold">Informação, no seu ritmo</p>
              </div>
              <div className="grid size-12 place-items-center rounded-2xl bg-teal-300/15 text-teal-100">
                <HeartHandshake className="size-6" />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex items-start gap-3 rounded-2xl border border-white/10 bg-brand-navy/35 p-4">
                <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/10 text-teal-100">
                  <ClipboardCheck className="size-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold">Questionários guiados</p>
                  <p className="mt-1 text-xs leading-relaxed text-white/65">
                    Responda com calma e sem complicação.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-2xl border border-white/10 bg-brand-navy/35 p-4">
                <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/10 text-teal-100">
                  <ShieldCheck className="size-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold">Acesso protegido</p>
                  <p className="mt-1 text-xs leading-relaxed text-white/65">
                    Seus dados ficam associados à sua conta.
                  </p>
                </div>
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2 text-xs leading-relaxed text-white/60">
              <Check className="size-4 shrink-0 text-teal-200" />
              Rastreio orientativo: não substitui avaliação profissional.
            </div>
          </div>

          <div className="mt-8 flex items-center justify-between gap-4 text-xs text-white/55">
            <span>{CONFIG.clinicName}</span>
            <span className="inline-flex items-center gap-1">
              Comece com mais informação <ArrowUpRight className="size-3.5" />
            </span>
          </div>
        </aside>
      </div>
    </main>
  );
}
