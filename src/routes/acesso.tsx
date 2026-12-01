import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getPostLoginDestination } from "@/integrations/supabase/participant.functions";
import { CONFIG } from "@/config";

export const Route = createFileRoute("/acesso")({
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
      setMessage("Não foi possível entrar. Verifique os dados e confirme seu e-mail.");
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
    <main className="grid min-h-dvh place-items-center px-5 py-8">
      <section className="w-full max-w-sm rounded-3xl border border-border bg-card p-6 shadow-soft sm:p-8">
        <div className="mb-5 flex justify-center">
          <div className="rounded-2xl bg-brand-navy px-4 py-2">
            <img src={CONFIG.logoUrl} alt={CONFIG.clinicName} className="h-11 w-auto" />
          </div>
        </div>
        <h1 className="text-center text-2xl font-bold">Acesso às avaliações</h1>
        <p className="mb-5 mt-2 text-center text-sm text-muted-foreground">
          Entre na sua conta de participante para continuar.
        </p>
        <button
          type="button"
          className={`${button} w-full border border-border bg-background text-foreground`}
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
        <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" /> ou com e-mail{" "}
          <span className="h-px flex-1 bg-border" />
        </div>
        <form onSubmit={signInWithEmail} className="flex flex-col gap-3">
          <label className="sr-only" htmlFor="participant-email">
            E-mail
          </label>
          <input
            id="participant-email"
            className={input}
            type="email"
            autoComplete="email"
            placeholder="E-mail"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <label className="sr-only" htmlFor="participant-password">
            Senha
          </label>
          <input
            id="participant-password"
            className={input}
            type="password"
            autoComplete="current-password"
            placeholder="Senha"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {message && (
            <p role="alert" className="text-sm text-destructive">
              {message}
            </p>
          )}
          <button type="submit" className={button} disabled={busy}>
            {busy && <Loader2 className="size-4 animate-spin" />} Entrar
          </button>
        </form>
        <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm">
          <Link
            to="/recuperar-senha"
            className="min-h-11 content-center text-muted-foreground hover:text-foreground"
          >
            Esqueci minha senha
          </Link>
          <Link
            to="/cadastro"
            className="min-h-11 content-center font-semibold text-primary hover:underline"
          >
            Criar conta
          </Link>
        </div>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Acesso da equipe?{" "}
          <Link to="/login" className="underline">
            Entrar no painel
          </Link>
        </p>
      </section>
    </main>
  );
}
