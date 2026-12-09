import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/recuperar-senha")({
  head: () => ({
    meta: [{ title: "Recuperar senha | Caio Machado" }, { name: "robots", content: "noindex" }],
  }),
  component: RecoverParticipantPassword,
});

function RecoverParticipantPassword() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setBusy(false);
    if (error) {
      setMessage("Não foi possível solicitar a recuperação agora. Tente novamente mais tarde.");
      return;
    }
    setSent(true);
  };

  return (
    <main className="grid min-h-dvh place-items-center px-5">
      <section className="w-full max-w-sm rounded-3xl border border-border bg-card p-6 shadow-soft">
        <h1 className="text-xl font-bold">Recuperar senha</h1>
        {sent ? (
          <p role="status" className="mt-3 text-sm text-muted-foreground">
            Se houver uma conta associada a esse e-mail, enviaremos um link para redefinir a senha.
          </p>
        ) : (
          <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
            <label htmlFor="recovery-email" className="text-sm text-muted-foreground">
              Informe o e-mail da sua conta.
            </label>
            <input
              id="recovery-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-xl border border-input bg-background px-4 py-3.5 focus:outline-none focus:ring-2 focus:ring-ring"
            />
            {message && (
              <p role="alert" className="text-sm text-destructive">
                {message}
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary py-3 font-bold text-primary-foreground disabled:opacity-60"
            >
              {busy && <Loader2 className="size-4 animate-spin" />} Enviar link de recuperação
            </button>
          </form>
        )}
        <Link
          to="/entrar"
          className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-primary"
        >
          Voltar ao acesso
        </Link>
      </section>
    </main>
  );
}
