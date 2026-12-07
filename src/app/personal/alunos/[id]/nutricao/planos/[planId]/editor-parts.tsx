"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, Clock, Copy, ImagePlus, Loader2, Pencil, Plus, Send, Trash2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { compressImage } from "@/lib/image-compress";
import { WEEKDAYS } from "@/lib/attendance";
import {
  categoryLabel,
  FOOD_CATEGORIES,
  fmtG,
  fmtTime,
  itemAmount,
  macrosFor,
  MEAL_IMAGES_BUCKET,
  MEAL_TYPES,
  mealImagePrefix,
  mealTypeLabel,
  sumMacros,
  type FoodRow,
  type Meal,
  type MealPlanStatus,
} from "@/lib/nutrition";
import { btnGhostCls, btnPrimaryCls, btnSecondaryCls, cardCls, displayNumberCls, errorCls, inputCls, labelCls, segBtnCls, segGroupCls } from "@/lib/ui";
import { useToast } from "@/components/ui/toast";
import {
  addItem,
  addMeal,
  copyDay,
  deleteItem,
  deleteMeal,
  deleteMealPlan,
  removeMealImage,
  saveMealImage,
  setPlanStatus,
  updateMeal,
  updatePlanInfo,
  type PlanState,
} from "../actions";

function ErrorLine({ error }: { error?: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className={errorCls}>
      {error}
    </p>
  );
}

// Roda uma ação com objeto (não formulário), mostrando o erro na tela.
function useRun() {
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const run = (fn: () => Promise<PlanState>, okMsg?: string) => {
    setError(null);
    start(async () => {
      try {
        const res = await fn();
        if (res?.error) setError(res.error);
        else if (okMsg) toast.success(okMsg);
      } catch (err) {
        // redirect() do servidor também chega aqui como "erro" especial: deixa o Next seguir
        if (err && typeof err === "object" && "digest" in err && String((err as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")) throw err;
        console.error(err);
        setError("Falha de conexão. Tente de novo.");
      }
    });
  };
  return { run, busy, error };
}

// ---------------------------------------------------------------- planejamento
export function PlanControls({ planId, title, notes, status }: { planId: string; title: string; notes: string | null; status: MealPlanStatus }) {
  const { run, busy, error } = useRun();
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState<PlanState, FormData>(async (prev, fd) => {
    const res = await updatePlanInfo(prev, fd);
    if (res.ok) setEditing(false);
    return res;
  }, {});

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {status !== "ativo" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (confirm("Publicar para o aluno? Ele recebe um aviso, e o planejamento publicado antes vai para o histórico.")) run(() => setPlanStatus({ plan_id: planId, status: "ativo" }), "Publicado para o aluno");
            }}
            className={`${btnPrimaryCls} !h-11 !w-auto px-5 text-sm`}
          >
            <Send aria-hidden className="size-4" /> {status === "encerrado" ? "Publicar de novo" : "Publicar para o aluno"}
          </button>
        )}
        {status === "ativo" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (confirm("Encerrar? O aluno continua vendo no histórico, mas deixa de ser o planejamento atual.")) run(() => setPlanStatus({ plan_id: planId, status: "encerrado" }), "Planejamento encerrado");
            }}
            className={btnSecondaryCls}
          >
            <Archive aria-hidden className="size-4" /> Encerrar
          </button>
        )}
        <button type="button" onClick={() => setEditing((v) => !v)} aria-expanded={editing} className={btnSecondaryCls}>
          <Pencil aria-hidden className="size-4" /> Nome e observações
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (confirm("Excluir este planejamento com todas as refeições e imagens? Não dá para desfazer.")) run(() => deleteMealPlan({ plan_id: planId }));
          }}
          className={`${btnGhostCls} text-red-600 dark:text-red-400`}
        >
          <Trash2 aria-hidden className="size-4" /> Excluir
        </button>
      </div>
      <ErrorLine error={error} />

      {editing && (
        <form action={action} className={`${cardCls} space-y-3 p-4`} noValidate>
          <input type="hidden" name="plan_id" value={planId} />
          <label className="block space-y-1.5">
            <span className={labelCls}>Nome</span>
            <input name="title" defaultValue={title} maxLength={120} className={inputCls} />
          </label>
          <label className="block space-y-1.5">
            <span className={labelCls}>
              Observações gerais <span className="font-normal text-muted">(o aluno vê no topo)</span>
            </span>
            <textarea name="notes" defaultValue={notes ?? ""} maxLength={2000} rows={3} className={`${inputCls} !h-auto py-2`} placeholder="Ex.: beber água ao longo do dia; trocar alimentos só pelos do mesmo grupo." />
          </label>
          <ErrorLine error={state.error} />
          <div className="flex gap-2">
            <button type="submit" disabled={pending} className={`${btnPrimaryCls} !h-10 !w-auto px-5 text-sm`}>
              {pending ? "Salvando..." : "Salvar"}
            </button>
            <button type="button" onClick={() => setEditing(false)} className={`${btnSecondaryCls} !h-10`}>
              Cancelar
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- campos da refeição
function MealFields({ meal }: { meal?: Meal }) {
  const [type, setType] = useState(meal?.meal_type ?? "cafe_manha");
  const suggested = MEAL_TYPES.find((m) => m.value === type)?.time;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1.5">
        <span className={labelCls}>Tipo</span>
        <select name="meal_type" value={type} onChange={(e) => setType(e.target.value as Meal["meal_type"])} className={inputCls}>
          {MEAL_TYPES.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1.5">
        <span className={labelCls}>
          Horário <span className="font-normal text-muted">(opcional)</span>
        </span>
        <input name="time" type="time" defaultValue={fmtTime(meal?.time_of_day ?? null) ?? (meal ? "" : suggested)} key={meal ? "fixed" : type} className={inputCls} />
      </label>
      <label className="space-y-1.5 sm:col-span-2">
        <span className={labelCls}>
          Nome <span className="font-normal text-muted">(opcional)</span>
        </span>
        <input name="name" defaultValue={meal?.name ?? ""} maxLength={80} placeholder="Ex.: Pré-treino" className={inputCls} />
      </label>
      <label className="space-y-1.5 sm:col-span-2">
        <span className={labelCls}>
          Observações <span className="font-normal text-muted">(opcional)</span>
        </span>
        <textarea name="notes" defaultValue={meal?.notes ?? ""} maxLength={1000} rows={2} className={`${inputCls} !h-auto py-2`} placeholder="Ex.: pode trocar o arroz por batata-doce na mesma quantidade." />
      </label>
    </div>
  );
}

export function AddMealForm({ planId, weekday }: { planId: string; weekday: number }) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const [state, action, pending] = useActionState<PlanState, FormData>(async (prev, fd) => {
    const res = await addMeal(prev, fd);
    if (res.ok) {
      setOpen(false);
      toast.success("Refeição adicionada");
    }
    return res;
  }, {});

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${btnSecondaryCls} w-full border-dashed`}>
        <Plus aria-hidden className="size-4" /> Adicionar refeição em {WEEKDAYS.find((w) => w.value === weekday)?.long.toLowerCase()}
      </button>
    );
  return (
    <form action={action} className={`${cardCls} space-y-4 p-4 sm:p-5`} noValidate>
      <p className="font-semibold">Nova refeição · {WEEKDAYS.find((w) => w.value === weekday)?.long}</p>
      <input type="hidden" name="plan_id" value={planId} />
      <input type="hidden" name="weekday" value={weekday} />
      <MealFields />
      <ErrorLine error={state.error} />
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={`${btnPrimaryCls} !h-10 !w-auto px-5 text-sm`}>
          {pending ? "Salvando..." : "Adicionar"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className={`${btnSecondaryCls} !h-10`}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- uma refeição no editor
export function MealEditor({ meal, foods, studentId, planId }: { meal: Meal; foods: FoodRow[]; studentId: string; planId: string }) {
  const toast = useToast();
  const { run, busy, error } = useRun();
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState<PlanState, FormData>(async (prev, fd) => {
    const res = await updateMeal(prev, fd);
    if (res.ok) {
      setEditing(false);
      toast.success("Refeição salva");
    }
    return res;
  }, {});
  const total = sumMacros(meal.items);

  return (
    <article className={`${cardCls} overflow-hidden`}>
      <MealImage meal={meal} studentId={studentId} planId={planId} />
      <div className="space-y-4 p-4 sm:p-5">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
              <Clock aria-hidden className="size-3.5" />
              {fmtTime(meal.time_of_day) ?? "Sem horário"} · {mealTypeLabel(meal.meal_type)}
            </p>
            <h3 className="mt-0.5 text-lg font-semibold leading-tight">{meal.name || mealTypeLabel(meal.meal_type)}</h3>
          </div>
          <p className="shrink-0 text-right">
            <span className={`text-xl text-brand-ink ${displayNumberCls}`}>{Math.round(total.kcal)}</span>
            <span className="block text-[11px] text-muted">kcal ≈</span>
          </p>
        </header>

        {meal.items.length > 0 && (
          <ul className="divide-y divide-line border-y border-line">
            {meal.items.map((i) => (
              <li key={i.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{i.name}</span>
                  <span className="block text-xs text-muted">
                    {itemAmount(i)}
                    {i.kcal !== null && ` · P ${fmtG(i.protein_g ?? 0)} · C ${fmtG(i.carb_g ?? 0)} · G ${fmtG(i.fat_g ?? 0)}`}
                  </span>
                </span>
                <span className="tabular-nums text-soft">{i.kcal !== null ? `${Math.round(i.kcal)} kcal` : "—"}</span>
                <button type="button" disabled={busy} onClick={() => run(() => deleteItem({ item_id: i.id }))} aria-label={`Remover ${i.name}`} className={`${btnGhostCls} !h-8 !px-2`}>
                  <X aria-hidden className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {meal.notes && !editing && <p className="whitespace-pre-line rounded-lg bg-subtle/60 px-3 py-2 text-sm text-soft">{meal.notes}</p>}

        <AddItemForm mealId={meal.id} foods={foods} />

        <div className="flex flex-wrap gap-1 border-t border-line pt-3">
          <button type="button" onClick={() => setEditing((v) => !v)} aria-expanded={editing} className={`${btnGhostCls} !h-9 text-xs`}>
            <Pencil aria-hidden className="size-3.5" /> Editar refeição
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (confirm("Excluir esta refeição e os alimentos dela?")) run(() => deleteMeal({ meal_id: meal.id }), "Refeição excluída");
            }}
            className={`${btnGhostCls} !h-9 text-xs text-red-600 dark:text-red-400`}
          >
            <Trash2 aria-hidden className="size-3.5" /> Excluir refeição
          </button>
        </div>
        <ErrorLine error={error} />

        {editing && (
          <form action={action} className="space-y-3 rounded-xl border border-line bg-subtle/40 p-3" noValidate>
            <input type="hidden" name="meal_id" value={meal.id} />
            <MealFields meal={meal} />
            <ErrorLine error={state.error} />
            <div className="flex gap-2">
              <button type="submit" disabled={pending} className={`${btnPrimaryCls} !h-10 !w-auto px-5 text-sm`}>
                {pending ? "Salvando..." : "Salvar"}
              </button>
              <button type="button" onClick={() => setEditing(false)} className={`${btnSecondaryCls} !h-10`}>
                Cancelar
              </button>
            </div>
          </form>
        )}
      </div>
    </article>
  );
}

function AddItemForm({ mealId, foods }: { mealId: string; foods: FoodRow[] }) {
  const [mode, setMode] = useState<"food" | "free">(foods.length ? "food" : "free");
  const [foodId, setFoodId] = useState("");
  const [grams, setGrams] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  // adicionou: limpa o formulário para o próximo alimento
  const [state, action, pending] = useActionState<PlanState, FormData>(async (prev, fd) => {
    const res = await addItem(prev, fd);
    if (res.ok) {
      formRef.current?.reset();
      setFoodId("");
      setGrams("");
    }
    return res;
  }, {});

  const food = foods.find((f) => f.id === foodId);
  const g = Number(grams.replace(",", "."));
  const preview = food && g > 0 ? macrosFor(food, g) : null;

  return (
    <form ref={formRef} action={action} className="space-y-3" noValidate>
      <input type="hidden" name="meal_id" value={mealId} />
      <input type="hidden" name="mode" value={mode} />
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-strong">Adicionar alimento</span>
        <div role="group" aria-label="Origem do alimento" className={`${segGroupCls} !p-0.5`}>
          <button type="button" aria-pressed={mode === "food"} onClick={() => setMode("food")} className={`${segBtnCls(mode === "food")} !py-1 !text-xs`}>
            Da tabela
          </button>
          <button type="button" aria-pressed={mode === "free"} onClick={() => setMode("free")} className={`${segBtnCls(mode === "free")} !py-1 !text-xs`}>
            Outro
          </button>
        </div>
      </div>

      {mode === "food" ? (
        foods.length === 0 ? (
          <p className="text-sm text-muted">Sua tabela de alimentos está vazia. Cadastre em Nutrição → Tabela de alimentos, ou use “Outro”.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-[1fr_7rem]">
            <label>
              <span className="sr-only">Alimento</span>
              <select name="food_id" value={foodId} onChange={(e) => setFoodId(e.target.value)} className={`${inputCls} !h-11`}>
                <option value="">Escolha o alimento...</option>
                {FOOD_CATEGORIES.map((c) => {
                  const list = foods.filter((f) => f.category === c.value);
                  if (!list.length) return null;
                  return (
                    <optgroup key={c.value} label={categoryLabel(c.value)}>
                      {list.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
            </label>
            <label className="relative">
              <span className="sr-only">Quantidade em gramas</span>
              <input name="grams" inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} placeholder="Qtd." className={`${inputCls} !h-11 pr-7`} />
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted">g</span>
            </label>
          </div>
        )
      ) : (
        <div className="grid gap-2 sm:grid-cols-[1fr_7rem]">
          <label>
            <span className="sr-only">Nome do alimento</span>
            <input name="name" maxLength={80} placeholder="Nome do alimento" className={`${inputCls} !h-11`} />
          </label>
          <label className="relative">
            <span className="sr-only">Quantidade em gramas (opcional)</span>
            <input name="grams" inputMode="decimal" placeholder="Qtd." className={`${inputCls} !h-11 pr-7`} />
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted">g</span>
          </label>
          <div className="grid grid-cols-4 gap-2 sm:col-span-2">
            {[
              ["kcal", "kcal"],
              ["protein_g", "Prot. g"],
              ["carb_g", "Carb. g"],
              ["fat_g", "Gord. g"],
            ].map(([n, l]) => (
              <label key={n}>
                <span className="sr-only">{l} (opcional)</span>
                <input name={n} inputMode="decimal" placeholder={l} className={`${inputCls} !h-10 text-sm`} />
              </label>
            ))}
          </div>
        </div>
      )}

      {(mode === "free" || foods.length > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Medida caseira (opcional)</span>
            <input name="portion" maxLength={60} placeholder="Medida caseira (opcional), ex.: 2 colheres de sopa" className={`${inputCls} !h-10 text-sm`} />
          </label>
          <button type="submit" disabled={pending} className={`${btnSecondaryCls} !h-10`}>
            <Plus aria-hidden className="size-4" /> {pending ? "..." : "Adicionar"}
          </button>
        </div>
      )}
      {preview && (
        <p className="text-xs text-muted">
          ≈ {Math.round(preview.kcal)} kcal · P {fmtG(preview.protein_g)} · C {fmtG(preview.carb_g)} · G {fmtG(preview.fat_g)}
        </p>
      )}
      <ErrorLine error={state.error} />
    </form>
  );
}

// ---------------------------------------------------------------- imagem
function MealImage({ meal, studentId, planId }: { meal: Meal; studentId: string; planId: string }) {
  const router = useRouter();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    const supabase = createClient();
    let path: string | null = null;
    try {
      let img;
      try {
        img = await compressImage(file, 1280);
      } catch {
        throw new Error("Não foi possível ler essa imagem. Tente um arquivo JPG ou PNG.");
      }
      path = `${mealImagePrefix(studentId, planId, meal.id)}${crypto.randomUUID()}.${img.mime === "image/webp" ? "webp" : "jpg"}`;
      const { error: upErr } = await supabase.storage.from(MEAL_IMAGES_BUCKET).upload(path, img.blob, { contentType: img.mime, upsert: false });
      if (upErr) throw new Error("Não foi possível enviar a imagem: " + upErr.message);
      const res = await saveMealImage({ meal_id: meal.id, path });
      if (res.error) throw new Error(res.error);
      path = null;
      toast.success("Imagem salva");
      router.refresh();
    } catch (err) {
      if (path) await supabase.storage.from(MEAL_IMAGES_BUCKET).remove([path]);
      setError(err instanceof Error && err.message ? err.message : "Falha de conexão ao enviar a imagem.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm("Remover a imagem desta refeição?")) return;
    setBusy(true);
    setError(null);
    try {
      const res = await removeMealImage({ meal_id: meal.id });
      if (res.error) setError(res.error);
      else toast.success("Imagem removida");
    } catch {
      setError("Falha de conexão ao remover a imagem.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {meal.image_url && (
        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={meal.image_url} alt="Imagem da refeição" className="aspect-[16/9] w-full object-cover" />
          <button type="button" disabled={busy} onClick={remove} className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-lg bg-black/60 px-2 py-1 text-xs text-white hover:bg-black/80">
            <Trash2 aria-hidden className="size-3.5" /> Remover
          </button>
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) upload(f);
        }}
      />
      <div className="flex items-center gap-2 px-4 pt-3 sm:px-5">
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className={`${btnGhostCls} !h-8 !px-2 text-xs`}>
          {busy ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : <ImagePlus aria-hidden className="size-3.5" />}
          {meal.image_url ? "Trocar imagem" : "Adicionar imagem (opcional)"}
        </button>
      </div>
      {error && (
        <p role="alert" className={`${errorCls} mx-4 mt-2 sm:mx-5`}>
          {error}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- copiar dia
export function CopyDayForm({ planId, from, daysWithMeals }: { planId: string; from: number; daysWithMeals: number[] }) {
  const { run, busy, error } = useRun();
  const [to, setTo] = useState<number[]>([]);
  const toggle = (d: number) => setTo((v) => (v.includes(d) ? v.filter((x) => x !== d) : [...v, d]));
  const overwrite = to.filter((d) => daysWithMeals.includes(d));

  return (
    <div className={`${cardCls} space-y-3 p-4`}>
      <p className="flex items-center gap-2 text-sm font-semibold">
        <Copy aria-hidden className="size-4" /> Copiar as refeições de {WEEKDAYS.find((w) => w.value === from)?.long.toLowerCase()} para:
      </p>
      <div className="flex flex-wrap gap-1.5">
        {WEEKDAYS.filter((w) => w.value !== from).map((w) => (
          <button
            key={w.value}
            type="button"
            aria-pressed={to.includes(w.value)}
            onClick={() => toggle(w.value)}
            className={`h-9 min-w-12 rounded-[10px] border px-2 text-xs font-semibold transition-colors ${
              to.includes(w.value) ? "border-brand bg-brand text-brand-contrast" : "border-line bg-card text-soft hover:border-line-strong"
            }`}
          >
            {w.short}
          </button>
        ))}
        <button type="button" onClick={() => setTo(WEEKDAYS.map((w) => w.value).filter((d) => d !== from))} className={`${btnGhostCls} !h-9 text-xs`}>
          Todos
        </button>
      </div>
      {overwrite.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-300">As refeições que já existem em {overwrite.map((d) => WEEKDAYS.find((w) => w.value === d)?.short).join(", ")} serão substituídas.</p>}
      <ErrorLine error={error} />
      <button
        type="button"
        disabled={busy || to.length === 0}
        onClick={() => run(() => copyDay({ plan_id: planId, from, to }), "Refeições copiadas")}
        className={`${btnSecondaryCls} !h-10`}
      >
        {busy ? "Copiando..." : "Copiar"}
      </button>
    </div>
  );
}
