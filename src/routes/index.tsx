import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowRight, Info, LogOut, ShieldCheck } from "lucide-react";
import { listPublishedAssessments } from "@/integrations/supabase/assessments.functions";
import { supabase } from "@/integrations/supabase/client";
import { getCurrentParticipantAccess } from "@/integrations/supabase/participant.functions";
import { groupAssessmentsByCategory } from "@/lib/assessments";
import { isParticipantProfileComplete } from "@/lib/participant";
import { CONFIG } from "@/config";

export const Route = createFileRoute("/")({
  ssr: false,
  beforeLoad: async () => {
    const participant = await getCurrentParticipantAccess();
    if (!participant) throw redirect({ to: "/acesso" });
    if (!isParticipantProfileComplete(participant.profile)) {
      throw redirect({ to: "/completar-perfil" });
    }
    return { participant };
  },
  head: () => ({
    meta: [
      { title: "Avaliações | Caio Machado" },
      { name: "description", content: "Escolha uma avaliação para iniciar." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AssessmentCatalog,
});

function AssessmentCatalog() {
  const { participant } = Route.useRouteContext();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [logoutError, setLogoutError] = useState(false);
  const assessments = useQuery({
    queryKey: ["published-assessments"],
    queryFn: listPublishedAssessments,
  });
  const assessmentGroups = assessments.data ? groupAssessmentsByCategory(assessments.data) : [];
  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      setLogoutError(true);
      return;
    }
    queryClient.clear();
    await navigate({ to: "/acesso", replace: true });
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-5 py-8">
      <header className="mb-10 flex items-center justify-between gap-3">
        <div className="rounded-2xl bg-brand-navy px-4 py-2 shadow-soft">
          <img src={CONFIG.logoUrl} alt={CONFIG.clinicName} className="h-12 w-auto" />
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden max-w-40 truncate text-sm text-muted-foreground sm:inline">
            {participant.profile?.full_name}
          </span>
          <button
            type="button"
            onClick={signOut}
            className="flex min-h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm font-semibold hover:bg-muted"
          >
            <LogOut className="size-4" /> Sair
          </button>
        </div>
      </header>
      {logoutError && (
        <p role="alert" className="mb-4 text-center text-sm text-destructive">
          Não foi possível encerrar a sessão. Tente novamente.
        </p>
      )}
      <section className="flex flex-col gap-6">
        <div>
          <h1 className="text-center text-3xl font-extrabold tracking-tight sm:text-4xl">
            Avaliações
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-center text-muted-foreground">
            Selecione um questionário para começar. Cada avaliação apresenta seu próprio resultado.
          </p>
        </div>

        {assessments.isLoading ? (
          <p className="rounded-2xl border border-dashed border-border p-8 text-center text-muted-foreground">
            Carregando avaliações…
          </p>
        ) : assessments.error ? (
          <p
            role="alert"
            className="rounded-2xl border border-destructive/30 bg-destructive/10 p-5 text-center text-destructive"
          >
            Não foi possível carregar as avaliações. Tente novamente mais tarde.
          </p>
        ) : assessments.data?.length ? (
          <div className="flex flex-col gap-8">
            {assessmentGroups.map((group) => (
              <section key={group.category} aria-labelledby={`category-${group.category}`}>
                <div className="mb-3 flex items-baseline justify-between gap-3">
                  <h2
                    id={`category-${group.category}`}
                    className="text-xl font-bold tracking-tight"
                  >
                    {group.category}
                  </h2>
                  <span className="text-sm text-muted-foreground">
                    {group.assessments.length}{" "}
                    {group.assessments.length === 1 ? "avaliação" : "avaliações"}
                  </span>
                </div>
                <div className="grid gap-3">
                  {group.assessments.map((assessment) => (
                    <Link
                      key={assessment.id}
                      to="/avaliacoes/$slug"
                      params={{ slug: assessment.slug }}
                      className="group flex items-center justify-between gap-4 rounded-2xl border border-border bg-card p-5 shadow-soft transition hover:border-primary"
                    >
                      <span>
                        <span className="block text-lg font-bold">{assessment.title}</span>
                        <span className="mt-1 block text-sm text-muted-foreground">
                          {assessment.description || "Questionário de triagem orientativa"}
                        </span>
                        <span className="mt-2 block text-xs text-muted-foreground">
                          {assessment.questions.length} perguntas
                        </span>
                      </span>
                      <ArrowRight className="size-5 shrink-0 text-primary transition group-hover:translate-x-1" />
                    </Link>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <p className="rounded-2xl border border-dashed border-border p-8 text-center text-muted-foreground">
            Nenhuma avaliação disponível no momento.
          </p>
        )}

        <div className="flex gap-3 rounded-2xl bg-secondary p-4 text-sm text-secondary-foreground">
          <Info className="size-5 shrink-0" />
          As avaliações são ferramentas de triagem e não substituem uma avaliação profissional.
        </div>
        <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="size-4 text-primary" />
          Seus dados são tratados com sigilo.
        </p>
      </section>
    </main>
  );
}
