import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getPostLoginDestination } from "@/integrations/supabase/participant.functions";

export const Route = createFileRoute("/auth/callback")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Validando acesso | Caio Machado" }, { name: "robots", content: "noindex" }],
  }),
  component: AuthCallback,
});

function AuthCallback() {
  const navigate = useNavigate();
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const finishAuthentication = async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (!data.session) {
          setMessage("Não foi possível validar o link. Entre novamente ou solicite outro e-mail.");
          return;
        }
        const destination = await getPostLoginDestination();
        if (active) await navigate({ to: destination, replace: true });
      } catch {
        if (active) setMessage("Ocorreu um erro ao validar seu acesso. Tente entrar novamente.");
      }
    };
    void finishAuthentication();
    return () => {
      active = false;
    };
  }, [navigate]);

  return (
    <main className="grid min-h-dvh place-items-center px-5">
      <div className="max-w-sm text-center">
        {message ? (
          <>
            <h1 className="text-xl font-bold">Não foi possível concluir o acesso</h1>
            <p role="alert" className="mt-2 text-sm text-muted-foreground">
              {message}
            </p>
            <Link
              to="/acesso"
              className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-primary"
            >
              Voltar ao login
            </Link>
          </>
        ) : (
          <p className="flex items-center justify-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Validando seu acesso…
          </p>
        )}
      </div>
    </main>
  );
}
