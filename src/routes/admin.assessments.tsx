import { createFileRoute, useRouteContext } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Plus, Save, Trash2 } from "lucide-react";
import {
  createAssessmentCategory,
  deleteAssessmentCategory,
  listAssessmentCategories,
  listAssessments,
  renameAssessmentCategory,
  saveAssessment,
  updateAssessmentDisplayOrder,
  type AssessmentDraft,
} from "@/integrations/supabase/assessments.functions";
import {
  createDefaultResultPageConfig,
  validateAssessment,
  type Assessment,
  type AssessmentParticipantField,
  type ParticipantFieldType,
  type AssessmentQuestion,
  type ResultPageButton,
  type ResultBand,
} from "@/lib/assessments";

export const Route = createFileRoute("/admin/assessments")({ component: AssessmentManager });
type AssessmentEditorCategory = "general" | "result-page" | "participant" | "questions" | "bands";

const control =
  "h-10 w-full rounded-xl border border-input bg-card px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const textArea =
  "min-h-24 w-full rounded-xl border border-input bg-card px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const previewInput =
  "w-full rounded-xl border border-input bg-background px-4 py-3.5 text-base text-foreground placeholder:text-muted-foreground";

function PreviewDisclosure({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="rounded-2xl border border-primary/30 bg-background md:col-span-2">
      <summary className="cursor-pointer rounded-2xl px-4 py-3 font-semibold text-primary">
        Pré-visualizar {title}
      </summary>
      <div className="border-t border-border p-4">{children}</div>
    </details>
  );
}

function getErrorMessage(error: unknown, fallback = "Não foi possível salvar a avaliação.") {
  return error instanceof Error ? error.message : fallback;
}

function getCategoryErrorMessage(error: unknown) {
  if (error && typeof error === "object" && "code" in error) {
    if (error.code === "23505") return "Já existe uma categoria com esse nome.";
    if (error.code === "23503") {
      return "A categoria está em uso. Reclassifique as avaliações antes de excluí-la.";
    }
    if (error.code === "23514")
      return "Informe um nome de 1 a 80 caracteres, sem espaços externos.";
  }
  return getErrorMessage(error, "Não foi possível salvar a categoria.");
}

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function createId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();

  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

function createQuestion(): AssessmentQuestion {
  const id = createId();
  return {
    id,
    title: "",
    text: "",
    weight: 1,
    options: [
      { label: "Nunca", value: 0 },
      { label: "Raramente", value: 25 },
      { label: "Às vezes", value: 50 },
      { label: "Frequentemente", value: 75 },
      { label: "Muito frequentemente", value: 100 },
    ],
  };
}

function createParticipantField(): AssessmentParticipantField {
  return {
    id: createId(),
    label: "",
    type: "text",
    required: false,
  };
}

function changeParticipantFieldType(
  field: AssessmentParticipantField,
  type: ParticipantFieldType,
): AssessmentParticipantField {
  const updated = { ...field, type };
  if (type === "select") {
    updated.options = field.options?.length ? field.options : ["Sim", "Não"];
    delete updated.min;
    delete updated.max;
  } else {
    delete updated.options;
    if (type === "text") {
      delete updated.min;
      delete updated.max;
    }
  }
  return updated;
}

function changeParticipantFieldBound(
  field: AssessmentParticipantField,
  bound: "min" | "max",
  rawValue: string,
): AssessmentParticipantField {
  const updated = { ...field };
  if (rawValue === "") delete updated[bound];
  else updated[bound] = Number(rawValue);
  return updated;
}

function createDraft(displayOrder: number): AssessmentDraft {
  return {
    category: "",
    display_order: displayOrder,
    slug: "",
    title: "",
    description: "",
    instructions: "",
    status: "draft",
    collect_participant_name: true,
    participant_name_label: "Nome completo",
    participant_name_required: false,
    participant_fields: [],
    questions: [createQuestion()],
    scoring: { method: "weighted_sum", resultPage: createDefaultResultPageConfig() },
    result_bands: [
      { min: 0, max: 33, label: "Faixa inicial", description: "", risk: "baixo" },
      { min: 34, max: 66, label: "Faixa intermediária", description: "", risk: "moderado" },
      { min: 67, max: 100, label: "Faixa superior", description: "", risk: "alto" },
    ],
  };
}

type CategoryMutation =
  | { type: "create"; name: string }
  | { type: "rename"; currentName: string; name: string }
  | { type: "delete"; name: string };

function AssessmentCategoryManager({
  onClose,
  onCategoryChange,
}: {
  onClose: () => void;
  onCategoryChange?: (operation: CategoryMutation) => void;
}) {
  const queryClient = useQueryClient();
  const categoriesQuery = useQuery({
    queryKey: ["assessment-categories"],
    queryFn: listAssessmentCategories,
  });
  const [newCategory, setNewCategory] = useState("");
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [feedback, setFeedback] = useState<{ message: string; isError: boolean } | null>(null);

  const mutation = useMutation({
    mutationFn: async (operation: CategoryMutation) => {
      if (operation.type === "create") return createAssessmentCategory(operation.name);
      if (operation.type === "rename") {
        return renameAssessmentCategory(operation.currentName, operation.name);
      }
      return deleteAssessmentCategory(operation.name);
    },
    onSuccess: async (_data, operation) => {
      const message =
        operation.type === "create"
          ? "Categoria cadastrada."
          : operation.type === "rename"
            ? "Categoria atualizada."
            : "Categoria excluída.";
      setFeedback({ message, isError: false });
      setNewCategory("");
      setEditingCategory(null);
      setEditingName("");
      onCategoryChange?.(operation);
      await queryClient.invalidateQueries({ queryKey: ["assessment-categories"] });
      await queryClient.invalidateQueries({ queryKey: ["assessments"] });
      await queryClient.invalidateQueries({ queryKey: ["published-assessments"] });
    },
    onError: (error) => setFeedback({ message: getCategoryErrorMessage(error), isError: true }),
  });

  return (
    <section
      aria-labelledby="assessment-category-manager-title"
      className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="assessment-category-manager-title" className="text-lg font-bold">
            Categorias do catálogo
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Cadastre os nomes aqui; depois, cada avaliação deve selecionar uma categoria existente.
            Categorias em uso não podem ser excluídas.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-10 rounded-xl border border-border px-3 text-sm font-semibold hover:bg-muted"
        >
          Fechar
        </button>
      </header>

      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          const name = newCategory.trim();
          if (name) mutation.mutate({ type: "create", name });
        }}
      >
        <label className="sr-only" htmlFor="new-assessment-category">
          Nome da nova categoria
        </label>
        <input
          id="new-assessment-category"
          className={control}
          maxLength={80}
          required
          placeholder="Ex.: Desenvolvimento infantil"
          value={newCategory}
          onChange={(event) => setNewCategory(event.target.value)}
        />
        <button
          type="submit"
          disabled={mutation.isPending || !newCategory.trim()}
          className="min-h-10 shrink-0 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-50"
        >
          Cadastrar categoria
        </button>
      </form>

      {feedback && (
        <p
          role={feedback.isError ? "alert" : "status"}
          className={
            feedback.isError
              ? "rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
              : "rounded-xl border border-border bg-muted p-3 text-sm"
          }
        >
          {feedback.message}
        </p>
      )}

      {categoriesQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">Carregando categorias…</p>
      ) : categoriesQuery.error ? (
        <p role="alert" className="text-sm text-destructive">
          {getErrorMessage(categoriesQuery.error, "Não foi possível carregar as categorias.")}
        </p>
      ) : categoriesQuery.data?.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {categoriesQuery.data.map((category) => (
            <li key={category} className="flex flex-wrap items-center justify-between gap-3 p-3">
              {editingCategory === category ? (
                <form
                  className="flex min-w-0 flex-1 flex-wrap gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const name = editingName.trim();
                    if (name) mutation.mutate({ type: "rename", currentName: category, name });
                  }}
                >
                  <label className="sr-only" htmlFor={`rename-category-${category}`}>
                    Renomear {category}
                  </label>
                  <input
                    id={`rename-category-${category}`}
                    className={control}
                    maxLength={80}
                    required
                    value={editingName}
                    onChange={(event) => setEditingName(event.target.value)}
                  />
                  <button
                    type="submit"
                    disabled={mutation.isPending || !editingName.trim()}
                    className="min-h-10 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                  >
                    Salvar
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingCategory(null)}
                    className="min-h-10 rounded-xl border border-border px-3 text-sm font-semibold"
                  >
                    Cancelar
                  </button>
                </form>
              ) : (
                <>
                  <span className="font-medium">{category}</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCategory(category);
                        setEditingName(category);
                        setFeedback(null);
                      }}
                      className="min-h-9 rounded-lg border border-border px-3 text-sm font-semibold hover:bg-muted"
                    >
                      Renomear
                    </button>
                    <button
                      type="button"
                      disabled={mutation.isPending}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Excluir a categoria "${category}"? Categorias usadas por avaliações não podem ser excluídas.`,
                          )
                        ) {
                          mutation.mutate({ type: "delete", name: category });
                        }
                      }}
                      className="min-h-9 rounded-lg border border-border px-3 text-sm font-semibold text-destructive hover:bg-destructive/10 disabled:opacity-50"
                    >
                      Excluir
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Nenhuma categoria cadastrada.</p>
      )}
    </section>
  );
}

function AssessmentManager() {
  const { role } = useRouteContext({ from: "/admin" });
  const queryClient = useQueryClient();
  const assessmentsQuery = useQuery({
    queryKey: ["assessments"],
    queryFn: listAssessments,
    enabled: role === "admin" && typeof window !== "undefined",
  });
  const categoriesQuery = useQuery({
    queryKey: ["assessment-categories"],
    queryFn: listAssessmentCategories,
    enabled: role === "admin" && typeof window !== "undefined",
  });
  const [selected, setSelected] = useState<Assessment | null>(null);
  const [draft, setDraft] = useState<AssessmentDraft | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [slugEdited, setSlugEdited] = useState(false);
  const [editorCategory, setEditorCategory] = useState<AssessmentEditorCategory>("general");
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [previewQuestionIndex, setPreviewQuestionIndex] = useState(0);
  const [previewBandIndex, setPreviewBandIndex] = useState(0);

  const save = useMutation({
    mutationFn: async () => {
      if (!draft) throw new Error("Nenhuma avaliação selecionada.");
      const error = validateAssessment(draft);
      if (error) throw new Error(error);
      await saveAssessment(draft, selected ?? undefined);
    },
    onSuccess: async () => {
      setFeedback("Avaliação salva.");
      setDraft(null);
      setSelected(null);
      await queryClient.invalidateQueries({ queryKey: ["assessments"] });
      await queryClient.invalidateQueries({ queryKey: ["published-assessments"] });
    },
    onError: (error) => setFeedback(getErrorMessage(error)),
  });

  const reorder = useMutation({
    mutationFn: async ({ id, offset }: { id: string; offset: -1 | 1 }) => {
      const assessments = assessmentsQuery.data ?? [];
      const index = assessments.findIndex((assessment) => assessment.id === id);
      const target = index + offset;
      if (index < 0 || target < 0 || target >= assessments.length) {
        throw new Error("Não foi possível mover a avaliação para essa posição.");
      }
      const current = assessments[index]!;
      const adjacent = assessments[target]!;
      await updateAssessmentDisplayOrder([
        { id: current.id, display_order: adjacent.display_order },
        { id: adjacent.id, display_order: current.display_order },
      ]);
    },
    onSuccess: async () => {
      setFeedback("Ordem atualizada.");
      await queryClient.invalidateQueries({ queryKey: ["assessments"] });
      await queryClient.invalidateQueries({ queryKey: ["published-assessments"] });
    },
    onError: async (error) => {
      setFeedback(getErrorMessage(error, "Não foi possível atualizar a ordem das avaliações."));
      await queryClient.invalidateQueries({ queryKey: ["assessments"] });
      await queryClient.invalidateQueries({ queryKey: ["published-assessments"] });
    },
  });

  const startNew = () => {
    setSelected(null);
    const lastOrder = Math.max(
      0,
      ...(assessmentsQuery.data ?? []).map((assessment) => assessment.display_order),
    );
    setDraft(createDraft(lastOrder + 1000));
    setFeedback(null);
    setSlugEdited(false);
    setEditorCategory("general");
    setCategoryManagerOpen(false);
    setPreviewQuestionIndex(0);
    setPreviewBandIndex(0);
  };

  const edit = (assessment: Assessment) => {
    setSelected(assessment);
    setDraft({
      category: assessment.category,
      display_order: assessment.display_order,
      slug: assessment.slug,
      title: assessment.title,
      description: assessment.description,
      instructions: assessment.instructions,
      status: assessment.status as AssessmentDraft["status"],
      collect_participant_name: assessment.collect_participant_name,
      participant_name_label: assessment.participant_name_label,
      participant_name_required: assessment.participant_name_required,
      participant_fields: assessment.participant_fields.map((field) => ({
        ...field,
        ...(field.options ? { options: [...field.options] } : {}),
      })),
      questions: assessment.questions.map((question) => ({
        ...question,
        options: question.options.map((option) => ({ ...option })),
      })),
      scoring: {
        ...assessment.scoring,
        resultPage: {
          ...(assessment.scoring.resultPage ?? createDefaultResultPageConfig()),
          buttons: [
            ...(assessment.scoring.resultPage ?? createDefaultResultPageConfig()).buttons.map(
              (button) => ({ ...button }),
            ),
          ],
        },
      },
      result_bands: assessment.result_bands.map((band) => ({ ...band })),
    });
    setFeedback(null);
    setSlugEdited(true);
    setEditorCategory("general");
    setCategoryManagerOpen(false);
    setPreviewQuestionIndex(0);
    setPreviewBandIndex(0);
  };

  const updateDraft = <K extends keyof AssessmentDraft>(key: K, value: AssessmentDraft[K]) => {
    setDraft((current) => (current ? { ...current, [key]: value } : current));
  };

  const updateResultPageButton = (
    index: number,
    update: (button: ResultPageButton) => ResultPageButton,
  ) => {
    if (!draft) return;
    const resultPage = draft.scoring.resultPage ?? createDefaultResultPageConfig();
    updateDraft("scoring", {
      ...draft.scoring,
      resultPage: {
        ...resultPage,
        buttons: resultPage.buttons.map((button, buttonIndex) =>
          buttonIndex === index ? update(button) : button,
        ),
      },
    });
  };

  const moveResultPageButton = (index: number, offset: -1 | 1) => {
    if (!draft) return;
    const resultPage = draft.scoring.resultPage ?? createDefaultResultPageConfig();
    const target = index + offset;
    if (target < 0 || target >= resultPage.buttons.length) return;
    const buttons = [...resultPage.buttons];
    [buttons[index], buttons[target]] = [buttons[target]!, buttons[index]!];
    updateDraft("scoring", {
      ...draft.scoring,
      resultPage: { ...resultPage, buttons },
    });
  };

  const updateQuestion = (
    questionIndex: number,
    update: (question: AssessmentQuestion) => AssessmentQuestion,
  ) => {
    setDraft((current) =>
      current
        ? {
            ...current,
            questions: current.questions.map((question, index) =>
              index === questionIndex ? update(question) : question,
            ),
          }
        : current,
    );
  };

  const moveQuestion = (index: number, offset: -1 | 1) => {
    setDraft((current) => {
      if (!current) return current;
      const target = index + offset;
      if (target < 0 || target >= current.questions.length) return current;
      const questions = [...current.questions];
      [questions[index], questions[target]] = [questions[target]!, questions[index]!];
      return { ...current, questions };
    });
  };

  const updateParticipantField = (
    fieldIndex: number,
    update: (field: AssessmentParticipantField) => AssessmentParticipantField,
  ) => {
    setDraft((current) =>
      current
        ? {
            ...current,
            participant_fields: current.participant_fields.map((field, index) =>
              index === fieldIndex ? update(field) : field,
            ),
          }
        : current,
    );
  };

  const moveParticipantField = (index: number, offset: -1 | 1) => {
    setDraft((current) => {
      if (!current) return current;
      const target = index + offset;
      if (target < 0 || target >= current.participant_fields.length) return current;
      const participantFields = [...current.participant_fields];
      [participantFields[index], participantFields[target]] = [
        participantFields[target]!,
        participantFields[index]!,
      ];
      return { ...current, participant_fields: participantFields };
    });
  };

  const updateBand = (index: number, field: keyof ResultBand, value: string | number) => {
    setDraft((current) =>
      current
        ? {
            ...current,
            result_bands: current.result_bands.map((band, bandIndex) =>
              bandIndex === index ? { ...band, [field]: value } : band,
            ),
          }
        : current,
    );
  };

  if (role !== "admin") {
    return (
      <div className="rounded-2xl border border-border bg-card p-6">
        <h1 className="text-lg font-bold">Acesso restrito</h1>
        <p className="mt-1 text-muted-foreground">
          Somente administradores podem gerenciar avaliações.
        </p>
      </div>
    );
  }

  if (draft) {
    const resultPage = draft.scoring.resultPage ?? createDefaultResultPageConfig();
    const safePreviewBandIndex = Math.min(
      previewBandIndex,
      Math.max(0, draft.result_bands.length - 1),
    );
    const previewBand = draft.result_bands[safePreviewBandIndex];
    const previewScore = previewBand
      ? Math.min(100, Math.max(0, Math.round((previewBand.min + previewBand.max) / 2)))
      : 50;
    const safePreviewQuestionIndex = Math.min(
      previewQuestionIndex,
      Math.max(0, draft.questions.length - 1),
    );
    const previewQuestion = draft.questions[safePreviewQuestionIndex];
    const previewDomains = [
      ...new Set(
        draft.questions
          .map((question) => question.category?.trim())
          .filter((category): category is string => Boolean(category)),
      ),
    ];
    return (
      <div className="flex flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setSelected(null);
                setFeedback(null);
              }}
              className="mb-2 flex min-h-9 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-4" /> Voltar às avaliações
            </button>
            <h1 className="text-2xl font-extrabold tracking-tight">
              {selected ? "Editar avaliação" : "Nova avaliação"}
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCategoryManagerOpen((open) => !open)}
              className="min-h-11 rounded-xl border border-border px-4 text-sm font-semibold hover:bg-muted"
            >
              {categoryManagerOpen ? "Ocultar categorias" : "Gerenciar categorias"}
            </button>
            <button
              type="button"
              disabled={save.isPending}
              onClick={() => {
                setFeedback(null);
                save.mutate();
              }}
              className="flex h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-60"
            >
              <Save className="size-4" />
              {save.isPending ? "Salvando…" : "Salvar avaliação"}
            </button>
          </div>
        </header>

        {categoryManagerOpen && (
          <AssessmentCategoryManager
            onClose={() => setCategoryManagerOpen(false)}
            onCategoryChange={(operation) => {
              if (operation.type === "rename") {
                setDraft((current) =>
                  current?.category === operation.currentName
                    ? { ...current, category: operation.name }
                    : current,
                );
              }
              if (operation.type === "delete") {
                setDraft((current) =>
                  current?.category === operation.name ? { ...current, category: "" } : current,
                );
              }
            }}
          />
        )}

        {feedback && (
          <p
            role="alert"
            className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
          >
            {feedback}
          </p>
        )}

        <nav aria-label="Categorias de edição" className="flex flex-wrap gap-2">
          {(
            [
              ["general", "Geral"],
              ["participant", "Dados do participante"],
              ["questions", "Perguntas e respostas"],
              ["bands", "Faixas de resultado"],
              ["result-page", "Página de resultado"],
            ] as const
          ).map(([category, label]) => (
            <button
              key={category}
              type="button"
              aria-current={editorCategory === category ? "page" : undefined}
              onClick={() => setEditorCategory(category)}
              className={`min-h-10 rounded-xl border px-3 text-sm font-semibold ${
                editorCategory === category
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card hover:bg-muted"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <section
          className={`${editorCategory === "general" ? "grid" : "hidden"} gap-4 rounded-2xl border border-border bg-card p-5 md:grid-cols-2`}
        >
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Título
            <input
              className={control}
              maxLength={120}
              value={draft.title}
              onChange={(event) => {
                const title = event.target.value;
                updateDraft("title", title);
                if (!slugEdited) updateDraft("slug", slugify(title));
              }}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Endereço (slug)
            <input
              className={control}
              value={draft.slug}
              onChange={(event) => {
                setSlugEdited(true);
                updateDraft("slug", slugify(event.target.value));
              }}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Categoria no catálogo
            <select
              className={control}
              required
              value={draft.category}
              onChange={(event) => updateDraft("category", event.target.value)}
            >
              <option value="">Selecione uma categoria cadastrada</option>
              {(categoriesQuery.data ?? []).map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium md:col-span-2">
            Resumo
            <textarea
              className={textArea}
              value={draft.description}
              onChange={(event) => updateDraft("description", event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium md:col-span-2">
            Instruções
            <textarea
              className={textArea}
              value={draft.instructions}
              onChange={(event) => updateDraft("instructions", event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Publicação
            <select
              className={control}
              value={draft.status}
              onChange={(event) =>
                updateDraft("status", event.target.value as AssessmentDraft["status"])
              }
            >
              <option value="draft">Rascunho</option>
              <option value="published">Publicado</option>
              <option value="inactive">Inativo</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Fórmula de pontuação
            <select
              className={control}
              value={draft.scoring.method}
              onChange={(event) =>
                updateDraft("scoring", {
                  ...draft.scoring,
                  method: event.target.value as AssessmentDraft["scoring"]["method"],
                })
              }
            >
              <option value="sum">Soma normalizada</option>
              <option value="weighted_sum">Soma ponderada normalizada</option>
              <option value="average">Média normalizada</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Rótulo do índice
            <input
              className={control}
              maxLength={120}
              value={draft.scoring.resultLabel ?? ""}
              onChange={(event) =>
                updateDraft("scoring", { ...draft.scoring, resultLabel: event.target.value })
              }
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Casas decimais
            <select
              className={control}
              value={draft.scoring.decimalPlaces ?? 0}
              onChange={(event) => {
                const decimalPlaces = Number(event.target.value);
                if (decimalPlaces === 0 || decimalPlaces === 2) {
                  updateDraft("scoring", {
                    ...draft.scoring,
                    decimalPlaces,
                  });
                }
              }}
            >
              <option value={0}>0</option>
              <option value={2}>2</option>
            </select>
          </label>
          <PreviewDisclosure title="cartão no catálogo e introdução">
            <div className="mx-auto max-w-xl rounded-2xl border border-border bg-card p-5 shadow-soft">
              <span className="inline-flex rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-secondary-foreground">
                {draft.category || "Categoria não selecionada"}
              </span>
              <h3 className="mt-3 text-xl font-bold">{draft.title || "Título da avaliação"}</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                {draft.description || "O resumo da avaliação aparecerá aqui."}
              </p>
              <p className="mt-3 text-xs text-muted-foreground">
                {draft.questions.length} perguntas
              </p>
              <div className="mt-5 rounded-xl bg-muted/50 p-4">
                <p className="text-sm font-semibold">Antes de começar</p>
                <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">
                  {draft.instructions || "As instruções da avaliação aparecerão aqui."}
                </p>
              </div>
              <button
                type="button"
                disabled
                className="mt-4 w-full rounded-full bg-primary py-3 font-bold text-primary-foreground opacity-90"
              >
                Iniciar avaliação
              </button>
            </div>
          </PreviewDisclosure>
        </section>

        <section
          className={`${editorCategory === "result-page" ? "flex" : "hidden"} flex-col gap-4 rounded-2xl border border-border bg-card p-5`}
        >
          <h2 className="text-lg font-bold">Página de resultado</h2>
          <p className="text-sm text-muted-foreground">
            Personalize o conteúdo exibido após o envio e organize os botões ou links de ação.
          </p>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Título da página final
            <input
              className={control}
              maxLength={120}
              value={resultPage.title}
              onChange={(event) =>
                updateDraft("scoring", {
                  ...draft.scoring,
                  resultPage: { ...resultPage, title: event.target.value },
                })
              }
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Texto complementar
            <textarea
              className={textArea}
              maxLength={2000}
              value={resultPage.introduction}
              onChange={(event) =>
                updateDraft("scoring", {
                  ...draft.scoring,
                  resultPage: { ...resultPage, introduction: event.target.value },
                })
              }
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Aviso ou orientação final
            <textarea
              className={textArea}
              maxLength={2000}
              value={resultPage.disclaimer}
              onChange={(event) =>
                updateDraft("scoring", {
                  ...draft.scoring,
                  resultPage: { ...resultPage, disclaimer: event.target.value },
                })
              }
            />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold">Botões e links</h3>
              <p className="text-sm text-muted-foreground">
                A ordem aqui será a ordem exibida na página de resultado.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                updateDraft("scoring", {
                  ...draft.scoring,
                  resultPage: {
                    ...resultPage,
                    buttons: [
                      ...resultPage.buttons,
                      {
                        id: createId(),
                        type: "link",
                        label: "Ver produto",
                        url: "",
                      },
                    ],
                  },
                })
              }
              className="flex h-10 items-center gap-2 rounded-xl border border-border px-3 text-sm font-semibold hover:bg-muted"
            >
              <Plus className="size-4" /> Adicionar link
            </button>
          </div>
          {resultPage.buttons.map((button, index) => (
            <article
              key={button.id}
              className="grid gap-3 rounded-xl border border-border p-4 md:grid-cols-[minmax(0,1fr)_180px_auto]"
            >
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Texto do botão
                <input
                  className={control}
                  maxLength={80}
                  value={button.label}
                  onChange={(event) =>
                    updateResultPageButton(index, (current) => ({
                      ...current,
                      label: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Ação
                <select
                  className={control}
                  value={button.type}
                  onChange={(event) =>
                    updateResultPageButton(index, (current) => ({
                      ...current,
                      type: event.target.value as ResultPageButton["type"],
                    }))
                  }
                >
                  <option value="whatsapp">Conversar no WhatsApp</option>
                  <option value="pdf">Baixar PDF</option>
                  <option value="restart">Refazer avaliação</option>
                  <option value="link">Abrir link externo</option>
                </select>
              </label>
              <div className="flex items-end justify-end gap-1">
                <button
                  type="button"
                  aria-label={`Mover botão ${index + 1} para cima`}
                  disabled={index === 0}
                  onClick={() => moveResultPageButton(index, -1)}
                  className="grid size-10 place-items-center rounded-lg hover:bg-muted disabled:opacity-40"
                >
                  <ArrowUp className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Mover botão ${index + 1} para baixo`}
                  disabled={index === resultPage.buttons.length - 1}
                  onClick={() => moveResultPageButton(index, 1)}
                  className="grid size-10 place-items-center rounded-lg hover:bg-muted disabled:opacity-40"
                >
                  <ArrowDown className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Remover botão ${index + 1}`}
                  onClick={() =>
                    updateDraft("scoring", {
                      ...draft.scoring,
                      resultPage: {
                        ...resultPage,
                        buttons: resultPage.buttons.filter((item) => item.id !== button.id),
                      },
                    })
                  }
                  className="grid size-10 place-items-center rounded-lg text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
              {button.type === "link" && (
                <label className="flex flex-col gap-1.5 text-sm font-medium md:col-span-3">
                  Endereço do link (http:// ou https://)
                  <input
                    className={control}
                    type="url"
                    maxLength={2048}
                    value={button.url ?? ""}
                    onChange={(event) =>
                      updateResultPageButton(index, (current) => ({
                        ...current,
                        url: event.target.value,
                      }))
                    }
                  />
                </label>
              )}
            </article>
          ))}
          <PreviewDisclosure title="página final">
            <div className="mx-auto flex max-w-xl flex-col gap-5 rounded-3xl border border-border bg-card p-5 shadow-soft sm:p-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Simulação ilustrativa
                </p>
                {draft.result_bands.length > 0 && (
                  <label className="mt-2 flex flex-col gap-1.5 text-sm font-medium">
                    Faixa simulada
                    <select
                      className={control}
                      value={safePreviewBandIndex}
                      onChange={(event) => setPreviewBandIndex(Number(event.target.value))}
                    >
                      {draft.result_bands.map((band, index) => (
                        <option key={`preview-band-${index}`} value={index}>
                          {band.label || `Faixa ${index + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <div>
                <h3 className="text-2xl font-bold">{resultPage.title || "Seu resultado"}</h3>
                {resultPage.introduction && (
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                    {resultPage.introduction}
                  </p>
                )}
              </div>
              <div className="rounded-3xl border border-border bg-background p-5">
                <div className="flex items-end gap-2">
                  <span className="text-5xl font-extrabold text-primary">{previewScore}</span>
                  <span className="pb-1 text-sm text-muted-foreground">
                    / 100 · {draft.scoring.resultLabel?.trim() || "pontuação geral"}
                  </span>
                </div>
                <div className="mt-4 h-2.5 rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${previewScore}%` }}
                  />
                </div>
                <h4 className="mt-5 text-xl font-bold">{previewBand?.label || "Nome da faixa"}</h4>
                <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">
                  {previewBand?.description || "A descrição da faixa aparecerá aqui."}
                </p>
              </div>
              {previewDomains.length > 0 && (
                <div className="rounded-3xl border border-border bg-background p-5">
                  <h4 className="font-bold">Escores por domínio</h4>
                  <div className="mt-3 flex flex-col gap-3">
                    {previewDomains.map((domain) => (
                      <div key={domain}>
                        <div className="flex justify-between gap-3 text-sm">
                          <span>{domain}</span>
                          <span>{previewScore}/100</span>
                        </div>
                        <div className="mt-1 h-2 rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${previewScore}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {resultPage.disclaimer && (
                <p className="whitespace-pre-line text-sm text-muted-foreground">
                  {resultPage.disclaimer}
                </p>
              )}
              {resultPage.buttons.map((button) => (
                <div
                  key={button.id}
                  className={`rounded-full border px-5 py-3 text-center text-sm font-bold ${
                    button.type === "whatsapp"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background"
                  }`}
                >
                  {button.label || "Texto do botão"}
                  {button.type === "link" && button.url && (
                    <span className="mt-1 block truncate text-xs font-normal opacity-75">
                      {button.url}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </PreviewDisclosure>
        </section>

        <section
          className={`${editorCategory === "participant" ? "flex" : "hidden"} flex-col gap-4 rounded-2xl border border-border bg-card p-5`}
        >
          <div>
            <h2 className="text-lg font-bold">Dados do participante</h2>
            <p className="text-sm text-muted-foreground">
              Configure os dados da pessoa avaliada solicitados antes do questionário. O contato de
              quem responde já vem do cadastro.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={draft.collect_participant_name}
                onChange={(event) => updateDraft("collect_participant_name", event.target.checked)}
                className="size-4 accent-primary"
              />
              Solicitar novamente o nome da pessoa avaliada
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Rótulo do nome
              <input
                className={control}
                maxLength={120}
                value={draft.participant_name_label}
                disabled={!draft.collect_participant_name}
                onChange={(event) => updateDraft("participant_name_label", event.target.value)}
              />
            </label>
            <label className="flex cursor-pointer items-center gap-2 self-end pb-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={draft.participant_name_required}
                disabled={!draft.collect_participant_name}
                onChange={(event) => updateDraft("participant_name_required", event.target.checked)}
                className="size-4 accent-primary"
              />
              Solicitar o nome obrigatoriamente
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold">Campos adicionais</h3>
              <p className="text-sm text-muted-foreground">
                Exemplo: idade da criança, série escolar ou parentesco do responsável.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                updateDraft("participant_fields", [
                  ...draft.participant_fields,
                  createParticipantField(),
                ])
              }
              className="flex h-10 items-center gap-2 rounded-xl border border-border px-3 text-sm font-semibold hover:bg-muted"
            >
              <Plus className="size-4" /> Adicionar campo
            </button>
          </div>

          {draft.participant_fields.map((field, index) => (
            <article
              key={field.id}
              className="flex flex-col gap-3 rounded-xl border border-border p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-semibold">Campo {index + 1}</h4>
                <div className="flex gap-1">
                  <button
                    type="button"
                    aria-label={`Mover campo ${index + 1} para cima`}
                    disabled={index === 0}
                    onClick={() => moveParticipantField(index, -1)}
                    className="grid size-9 place-items-center rounded-lg hover:bg-muted disabled:opacity-40"
                  >
                    <ArrowUp className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Mover campo ${index + 1} para baixo`}
                    disabled={index === draft.participant_fields.length - 1}
                    onClick={() => moveParticipantField(index, 1)}
                    className="grid size-9 place-items-center rounded-lg hover:bg-muted disabled:opacity-40"
                  >
                    <ArrowDown className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remover campo ${index + 1}`}
                    onClick={() =>
                      updateDraft(
                        "participant_fields",
                        draft.participant_fields.filter((item) => item.id !== field.id),
                      )
                    }
                    className="grid size-9 place-items-center rounded-lg text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <label className="flex flex-col gap-1.5 text-sm font-medium md:col-span-2">
                  Rótulo
                  <input
                    className={control}
                    value={field.label}
                    onChange={(event) =>
                      updateParticipantField(index, (current) => ({
                        ...current,
                        label: event.target.value,
                      }))
                    }
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-medium">
                  Tipo
                  <select
                    className={control}
                    value={field.type}
                    onChange={(event) => {
                      const type = event.target.value as ParticipantFieldType;
                      updateParticipantField(index, (current) =>
                        changeParticipantFieldType(current, type),
                      );
                    }}
                  >
                    <option value="text">Texto</option>
                    <option value="number">Número</option>
                    <option value="select">Seleção</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-medium md:col-span-2">
                  Texto de ajuda (opcional)
                  <input
                    className={control}
                    value={field.placeholder ?? ""}
                    onChange={(event) =>
                      updateParticipantField(index, (current) => ({
                        ...current,
                        placeholder: event.target.value,
                      }))
                    }
                  />
                </label>
                <label className="flex cursor-pointer items-center gap-2 self-end pb-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={field.required}
                    onChange={(event) =>
                      updateParticipantField(index, (current) => ({
                        ...current,
                        required: event.target.checked,
                      }))
                    }
                    className="size-4 accent-primary"
                  />
                  Obrigatório
                </label>
                {field.type === "number" && (
                  <>
                    <label className="flex flex-col gap-1.5 text-sm font-medium">
                      Mínimo (opcional)
                      <input
                        className={control}
                        type="number"
                        value={field.min ?? ""}
                        onChange={(event) =>
                          updateParticipantField(index, (current) =>
                            changeParticipantFieldBound(current, "min", event.target.value),
                          )
                        }
                      />
                    </label>
                    <label className="flex flex-col gap-1.5 text-sm font-medium">
                      Máximo (opcional)
                      <input
                        className={control}
                        type="number"
                        value={field.max ?? ""}
                        onChange={(event) =>
                          updateParticipantField(index, (current) =>
                            changeParticipantFieldBound(current, "max", event.target.value),
                          )
                        }
                      />
                    </label>
                  </>
                )}
                {field.type === "select" && (
                  <label className="flex flex-col gap-1.5 text-sm font-medium md:col-span-3">
                    Opções (uma por linha)
                    <textarea
                      className={textArea}
                      value={field.options?.join("\n") ?? ""}
                      onChange={(event) =>
                        updateParticipantField(index, (current) => ({
                          ...current,
                          options: event.target.value
                            .split("\n")
                            .map((option) => option.trim())
                            .filter(Boolean),
                        }))
                      }
                    />
                  </label>
                )}
              </div>
            </article>
          ))}
          <PreviewDisclosure title="dados do participante">
            <form className="mx-auto flex max-w-xl flex-col gap-3 rounded-3xl border border-border bg-background p-5 shadow-soft">
              <p className="text-sm font-semibold">Dados da pessoa avaliada</p>
              {draft.collect_participant_name ? (
                <label className="flex flex-col gap-1.5 text-sm font-medium">
                  {draft.participant_name_label || "Nome completo"}
                  {draft.participant_name_required && (
                    <span className="text-xs text-muted-foreground">Obrigatório</span>
                  )}
                  <input
                    disabled
                    className={previewInput}
                    placeholder={draft.participant_name_label || "Nome completo"}
                  />
                </label>
              ) : (
                <p className="rounded-xl bg-secondary p-3 text-sm text-secondary-foreground">
                  Será utilizado o nome informado no cadastro do participante.
                </p>
              )}
              {draft.participant_fields.map((field, index) => (
                <label key={field.id} className="flex flex-col gap-1.5 text-sm font-medium">
                  {field.label || `Campo adicional ${index + 1}`}
                  {field.type === "select" ? (
                    <select disabled className={previewInput} defaultValue="">
                      <option value="">Selecione…</option>
                      {(field.options ?? []).map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      disabled
                      type={field.type}
                      className={previewInput}
                      placeholder={field.placeholder}
                    />
                  )}
                  {field.required && (
                    <span className="text-xs text-muted-foreground">Obrigatório</span>
                  )}
                </label>
              ))}
              <div className="grid gap-3 sm:grid-cols-2">
                <input disabled type="email" className={previewInput} placeholder="E-mail" />
                <input disabled type="tel" className={previewInput} placeholder="WhatsApp" />
              </div>
              <label className="flex gap-3 py-2 text-sm text-muted-foreground">
                <input disabled type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary" />
                <span>
                  Concordo em compartilhar as informações e respostas fornecidas com a equipe
                  clínica para fins de triagem.
                </span>
              </label>
              <button
                type="button"
                disabled
                className="rounded-full bg-primary py-3 font-bold text-primary-foreground opacity-90"
              >
                Iniciar avaliação
              </button>
            </form>
          </PreviewDisclosure>
        </section>

        <section className={`${editorCategory === "questions" ? "flex" : "hidden"} flex-col gap-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold">Perguntas e respostas</h2>
              <p className="text-sm text-muted-foreground">
                Os valores das opções devem ficar entre 0 e 100. O resultado final é normalizado.
              </p>
            </div>
            <button
              type="button"
              onClick={() => updateDraft("questions", [...draft.questions, createQuestion()])}
              className="flex h-10 items-center gap-2 rounded-xl border border-border px-3 text-sm font-semibold hover:bg-muted"
            >
              <Plus className="size-4" /> Adicionar pergunta
            </button>
          </div>

          {draft.questions.map((question, index) => (
            <article
              key={question.id}
              className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold">Pergunta {index + 1}</h3>
                <div className="flex gap-1">
                  <button
                    type="button"
                    aria-label={`Mover pergunta ${index + 1} para cima`}
                    disabled={index === 0}
                    onClick={() => moveQuestion(index, -1)}
                    className="grid size-9 place-items-center rounded-lg hover:bg-muted disabled:opacity-40"
                  >
                    <ArrowUp className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Mover pergunta ${index + 1} para baixo`}
                    disabled={index === draft.questions.length - 1}
                    onClick={() => moveQuestion(index, 1)}
                    className="grid size-9 place-items-center rounded-lg hover:bg-muted disabled:opacity-40"
                  >
                    <ArrowDown className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remover pergunta ${index + 1}`}
                    disabled={draft.questions.length === 1}
                    onClick={() =>
                      updateDraft(
                        "questions",
                        draft.questions.filter((item) => item.id !== question.id),
                      )
                    }
                    className="grid size-9 place-items-center rounded-lg text-destructive hover:bg-destructive/10 disabled:opacity-40"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
              <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_160px]">
                <label className="flex flex-col gap-1.5 text-sm font-medium">
                  Título curto
                  <input
                    className={control}
                    value={question.title}
                    onChange={(event) =>
                      updateQuestion(index, (item) => ({ ...item, title: event.target.value }))
                    }
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-medium">
                  Domínio da pontuação (opcional)
                  <input
                    className={control}
                    value={question.category ?? ""}
                    onChange={(event) =>
                      updateQuestion(index, (item) => ({
                        ...item,
                        category: event.target.value,
                      }))
                    }
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-medium">
                  Peso
                  <input
                    className={control}
                    type="number"
                    min="0.1"
                    step="0.1"
                    value={question.weight}
                    onChange={(event) =>
                      updateQuestion(index, (item) => ({
                        ...item,
                        weight: Number(event.target.value),
                      }))
                    }
                  />
                </label>
              </div>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Enunciado
                <textarea
                  className={textArea}
                  value={question.text}
                  onChange={(event) =>
                    updateQuestion(index, (item) => ({ ...item, text: event.target.value }))
                  }
                />
              </label>
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold">Opções e valores</h4>
                  <button
                    type="button"
                    onClick={() =>
                      updateQuestion(index, (item) => ({
                        ...item,
                        options: [...item.options, { label: "", value: 0 }],
                      }))
                    }
                    className="text-sm font-semibold text-primary"
                  >
                    Adicionar opção
                  </button>
                </div>
                {question.options.map((option, optionIndex) => (
                  <div
                    key={`${question.id}-${optionIndex}`}
                    className="grid grid-cols-[minmax(0,1fr)_100px_40px] gap-2"
                  >
                    <input
                      aria-label={`Opção ${optionIndex + 1} da pergunta ${index + 1}`}
                      className={control}
                      value={option.label}
                      onChange={(event) =>
                        updateQuestion(index, (item) => ({
                          ...item,
                          options: item.options.map((current, currentIndex) =>
                            currentIndex === optionIndex
                              ? { ...current, label: event.target.value }
                              : current,
                          ),
                        }))
                      }
                    />
                    <input
                      aria-label={`Pontuação da opção ${optionIndex + 1} da pergunta ${index + 1}`}
                      className={control}
                      type="number"
                      min="0"
                      max="100"
                      step="1"
                      value={option.value}
                      onChange={(event) =>
                        updateQuestion(index, (item) => ({
                          ...item,
                          options: item.options.map((current, currentIndex) =>
                            currentIndex === optionIndex
                              ? { ...current, value: Number(event.target.value) }
                              : current,
                          ),
                        }))
                      }
                    />
                    <button
                      type="button"
                      aria-label={`Remover opção ${optionIndex + 1} da pergunta ${index + 1}`}
                      disabled={question.options.length <= 2}
                      onClick={() =>
                        updateQuestion(index, (item) => ({
                          ...item,
                          options: item.options.filter(
                            (_, currentIndex) => currentIndex !== optionIndex,
                          ),
                        }))
                      }
                      className="grid size-10 place-items-center rounded-lg text-destructive hover:bg-destructive/10 disabled:opacity-40"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                ))}
              </div>
            </article>
          ))}
          <PreviewDisclosure title="pergunta para o respondente">
            {previewQuestion ? (
              <div className="mx-auto flex max-w-xl flex-col gap-5 rounded-3xl border border-border bg-background p-5 shadow-soft">
                <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
                  <span>
                    Pergunta {safePreviewQuestionIndex + 1} de {draft.questions.length}
                  </span>
                  {previewQuestion.category && (
                    <span className="rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-secondary-foreground">
                      {previewQuestion.category}
                    </span>
                  )}
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{
                      width: `${((safePreviewQuestionIndex + 1) / draft.questions.length) * 100}%`,
                    }}
                  />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-primary">
                    {previewQuestion.title || "Título da pergunta"}
                  </p>
                  <h3 className="mt-2 text-xl font-bold leading-snug">
                    {previewQuestion.text || "O enunciado da pergunta aparecerá aqui."}
                  </h3>
                </div>
                <div className="flex flex-col gap-3">
                  {previewQuestion.options.map((option, index) => (
                    <div
                      key={`${previewQuestion.id}-preview-${index}`}
                      className="flex items-center gap-4 rounded-2xl border border-border bg-card p-4 text-left font-semibold shadow-soft"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-sm text-muted-foreground">
                        {index + 1}
                      </span>
                      {option.label || "Texto da opção"}
                    </div>
                  ))}
                </div>
                <div className="flex justify-between gap-3">
                  <button
                    type="button"
                    disabled={safePreviewQuestionIndex === 0}
                    onClick={() => setPreviewQuestionIndex(safePreviewQuestionIndex - 1)}
                    className="min-h-10 rounded-xl border border-border px-4 text-sm font-semibold disabled:opacity-40"
                  >
                    Pergunta anterior
                  </button>
                  <button
                    type="button"
                    disabled={safePreviewQuestionIndex >= draft.questions.length - 1}
                    onClick={() => setPreviewQuestionIndex(safePreviewQuestionIndex + 1)}
                    className="min-h-10 rounded-xl border border-border px-4 text-sm font-semibold disabled:opacity-40"
                  >
                    Próxima pergunta
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Adicione uma pergunta para visualizar.
              </p>
            )}
          </PreviewDisclosure>
        </section>

        <section
          className={`${editorCategory === "bands" ? "flex" : "hidden"} flex-col gap-4 rounded-2xl border border-border bg-card p-5`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold">Faixas de resultado</h2>
              <p className="text-sm text-muted-foreground">
                Configure intervalos contínuos que cubram de 0 a 100.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                updateDraft("result_bands", [
                  ...draft.result_bands,
                  { min: 0, max: 100, label: "", description: "", risk: "baixo" },
                ])
              }
              className="flex h-10 items-center gap-2 rounded-xl border border-border px-3 text-sm font-semibold hover:bg-muted"
            >
              <Plus className="size-4" /> Adicionar faixa
            </button>
          </div>
          {draft.result_bands.map((band, index) => (
            <div
              key={`band-${index}`}
              className="grid gap-3 rounded-xl border border-border p-4 md:grid-cols-[100px_100px_minmax(0,1fr)_150px_40px]"
            >
              <label className="flex flex-col gap-1 text-xs font-semibold">
                Mínimo
                <input
                  className={control}
                  type="number"
                  min="0"
                  max="100"
                  value={band.min}
                  onChange={(event) => updateBand(index, "min", Number(event.target.value))}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold">
                Máximo
                <input
                  className={control}
                  type="number"
                  min="0"
                  max="100"
                  value={band.max}
                  onChange={(event) => updateBand(index, "max", Number(event.target.value))}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold">
                Nome da faixa
                <input
                  className={control}
                  value={band.label}
                  onChange={(event) => updateBand(index, "label", event.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold">
                Categoria
                <select
                  className={control}
                  value={band.risk}
                  onChange={(event) => updateBand(index, "risk", event.target.value)}
                >
                  <option value="baixo">Baixo</option>
                  <option value="moderado">Moderado</option>
                  <option value="alto">Alto</option>
                  <option value="sem_classificacao">Sem classificação automática</option>
                </select>
              </label>
              <button
                type="button"
                aria-label={`Remover faixa ${index + 1}`}
                disabled={draft.result_bands.length <= 1}
                onClick={() =>
                  updateDraft(
                    "result_bands",
                    draft.result_bands.filter((_, bandIndex) => bandIndex !== index),
                  )
                }
                className="mt-4 grid size-10 place-items-center rounded-lg text-destructive hover:bg-destructive/10 disabled:opacity-40"
              >
                <Trash2 className="size-4" />
              </button>
              <label className="flex flex-col gap-1 text-xs font-semibold md:col-span-5">
                Texto do resultado
                <textarea
                  className={textArea}
                  value={band.description}
                  onChange={(event) => updateBand(index, "description", event.target.value)}
                />
              </label>
            </div>
          ))}
          <PreviewDisclosure title="faixas de resultado">
            <div className="mx-auto flex max-w-xl flex-col gap-3">
              {draft.result_bands.map((band, index) => (
                <article
                  key={`preview-band-${index}`}
                  className="rounded-2xl border border-border bg-background p-4"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-bold">{band.label || `Faixa ${index + 1}`}</h3>
                    <span className="text-sm font-semibold text-primary">
                      {band.min}–{band.max} / 100
                    </span>
                  </div>
                  <p className="mt-1 text-xs capitalize text-muted-foreground">
                    {band.risk.replace(/_/g, " ")}
                  </p>
                  <p className="mt-3 whitespace-pre-line text-sm text-muted-foreground">
                    {band.description || "A descrição desta faixa aparecerá aqui."}
                  </p>
                </article>
              ))}
            </div>
          </PreviewDisclosure>
        </section>

        <p className="text-sm text-muted-foreground">
          Confirme com a equipe clínica as opções, pontuações e faixas antes de publicar uma
          avaliação. A pontuação é uma ferramenta de triagem, não um diagnóstico.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Avaliações</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Gerencie questionários, opções de resposta e resultados.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCategoryManagerOpen((open) => !open)}
            className="min-h-11 rounded-xl border border-border px-4 text-sm font-semibold hover:bg-muted"
          >
            {categoryManagerOpen ? "Ocultar categorias" : "Gerenciar categorias"}
          </button>
          <button
            type="button"
            onClick={startNew}
            className="flex h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground"
          >
            <Plus className="size-4" /> Nova avaliação
          </button>
        </div>
      </header>

      {categoryManagerOpen && (
        <AssessmentCategoryManager onClose={() => setCategoryManagerOpen(false)} />
      )}

      {feedback && (
        <p role="status" className="rounded-xl border border-border bg-card p-3 text-sm">
          {feedback}
        </p>
      )}
      {assessmentsQuery.isLoading ? (
        <p className="text-muted-foreground">Carregando avaliações…</p>
      ) : assessmentsQuery.error ? (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
        >
          {getErrorMessage(assessmentsQuery.error)}
        </p>
      ) : assessmentsQuery.data?.length ? (
        <div className="overflow-hidden rounded-2xl border border-border bg-card">
          {assessmentsQuery.data.map((assessment, index) => (
            <article
              key={assessment.id}
              className="flex flex-col gap-3 border-b border-border p-5 last:border-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-bold">{assessment.title}</h2>
                  <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold">
                    {assessment.status === "published"
                      ? "Publicado"
                      : assessment.status === "inactive"
                        ? "Inativo"
                        : "Rascunho"}
                  </span>
                  <span className="text-xs text-muted-foreground">v{assessment.version}</span>
                  <span className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground">
                    {assessment.category.trim() || "Sem categoria"}
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {assessment.description || "Sem resumo"} · {assessment.questions.length} perguntas
                  · /avaliacoes/{assessment.slug}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <span className="px-2 text-xs tabular-nums text-muted-foreground">{index + 1}</span>
                <button
                  type="button"
                  aria-label={`Mover ${assessment.title} para cima`}
                  disabled={index === 0 || reorder.isPending}
                  onClick={() => reorder.mutate({ id: assessment.id, offset: -1 })}
                  className="grid size-10 place-items-center rounded-lg border border-border hover:bg-muted disabled:opacity-40"
                >
                  <ArrowUp className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Mover ${assessment.title} para baixo`}
                  disabled={index === assessmentsQuery.data.length - 1 || reorder.isPending}
                  onClick={() => reorder.mutate({ id: assessment.id, offset: 1 })}
                  className="grid size-10 place-items-center rounded-lg border border-border hover:bg-muted disabled:opacity-40"
                >
                  <ArrowDown className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => edit(assessment)}
                  className="h-10 rounded-xl border border-border px-4 text-sm font-semibold hover:bg-muted"
                >
                  Editar
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-border p-10 text-center text-muted-foreground">
          Nenhuma avaliação cadastrada.
        </p>
      )}
    </div>
  );
}
