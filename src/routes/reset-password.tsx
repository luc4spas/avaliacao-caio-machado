import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getPostLoginDestination } from "@/integrations/supabase/participant.functions";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Nova senha | Caio Machado" },
      { name: "description", content: "Defina uma nova senha de acesso." },
      { property: "og:title", content: "Nova senha | Caio Machado" },
      { property: "og:description", content: "Defina uma nova senha de acesso." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Reset,
});

function Reset() {
  const nav = useNavigate();
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) {
      setBusy(false);
      return setMsg("Não foi possível salvar. Abra novamente o link do e-mail.");
    }
    try {
      const destination = await getPostLoginDestination();
      await nav({ to: destination, replace: true });
    } catch {
      setBusy(false);
      setMsg("A senha foi salva, mas não foi possível validar o acesso. Entre novamente.");
    }
  };
  return (
    <main className="grid min-h-dvh place-items-center px-5">
      <form
        onSubmit={submit}
        className="flex w-full max-w-sm flex-col gap-3 rounded-3xl border border-border bg-card p-6 shadow-soft"
      >
        <h1 className="text-xl font-bold">Criar nova senha</h1>
        <label htmlFor="np" className="sr-only">
          Nova senha
        </label>
        <input
          id="np"
          type="password"
          minLength={8}
          required
          placeholder="Nova senha (mín. 8 caracteres)"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          className="w-full rounded-xl border border-input bg-background px-4 py-3.5 focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {msg && <p className="text-sm text-destructive">{msg}</p>}
        <button
          disabled={busy}
          className="rounded-full bg-primary py-3.5 font-bold text-primary-foreground disabled:opacity-60"
        >
          {busy ? "Salvando..." : "Salvar senha"}
        </button>
      </form>
    </main>
  );
}
