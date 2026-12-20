"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Inter } from "next/font/google";
import { Download, ImagePlus, Loader2, Quote, RotateCcw, Share2, SwitchCamera, X } from "lucide-react";
import { btnPrimaryCls, btnSecondaryCls } from "@/lib/ui";
import type { SessionSummary } from "@/lib/session-summary";
import { PHOTO_PHRASES } from "@/lib/photo-phrases";
import { composePhoto, cropToPhoto, cssFilter, drawPhrase, drawSummary, FILTERS, loadPhotoAssets, PHOTO_H, PHOTO_W, type PhotoAssets } from "@/lib/workout-photo";

// Fonte da arte da foto; só esta tela usa, por isso não é pré-carregada.
const inter = Inter({ subsets: ["latin"], weight: ["500", "600", "700"], preload: false });

const roundBtnCls =
  "grid size-12 shrink-0 place-items-center rounded-full bg-black/50 text-white transition-[background-color,scale] duration-150 hover:bg-black/70 active:scale-95 disabled:opacity-40";

function cameraError(err: unknown) {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError") return "O acesso à câmera foi bloqueado. Libere a câmera nas configurações do navegador ou escolha uma foto da galeria.";
  if (name === "NotFoundError") return "Nenhuma câmera encontrada neste aparelho. Você pode escolher uma foto da galeria.";
  return "Não foi possível abrir a câmera. Feche outros apps que a estejam usando ou escolha uma foto da galeria.";
}

// Câmera em tela cheia (montada só depois do toque). Com `summary`: resumo do treino por cima da foto;
// sem ele: monograma e frase no alto. A foto fica no aparelho, nada é enviado ao servidor.
export function PhotoCamera({ summary, onClose }: { summary?: SessionSummary; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const [phrase, setPhrase] = useState(0);
  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, a: PhotoAssets) => (summary ? drawSummary(ctx, summary, a) : drawPhrase(ctx, PHOTO_PHRASES[phrase], a)),
    [summary, phrase],
  );
  const [assets, setAssets] = useState<PhotoAssets | null>(null);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [attempt, setAttempt] = useState(0); // muda para religar a câmera
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState(FILTERS[0]);
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null); // recorte sem filtro
  // Este componente só existe depois do toque, então já está no navegador.
  const [canShare] = useState(() => !!navigator.canShare?.({ files: [new File([""], "treino.jpg", { type: "image/jpeg" })] }));
  const [result, setResult] = useState<{ file: File; url: string } | null>(null); // imagem final

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    let alive = true;
    loadPhotoAssets(inter.style.fontFamily).then((a) => alive && setAssets(a));
    return () => {
      alive = false;
    };
  }, []);

  // Textos por cima da imagem ao vivo: o mesmo desenho da foto final.
  useEffect(() => {
    const ctx = overlay.current?.getContext("2d");
    if (!ctx || !assets) return;
    ctx.clearRect(0, 0, PHOTO_W, PHOTO_H);
    draw(ctx, assets);
  }, [assets, draw, photo]);

  // Câmera ligada só enquanto a prévia está na tela (desliga ao tirar a foto e ao fechar).
  useEffect(() => {
    if (photo) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    const el = video.current;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("sem suporte");
        const s = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (!el) return;
        el.srcObject = s;
        await el.play();
        if (!cancelled) setReady(true);
      } catch (err) {
        if (!cancelled) setError(cameraError(err));
      }
    })();
    // O celular pode encerrar a câmera quando a pessoa troca de app: religa na volta.
    const onVisible = () => {
      if (document.visibilityState === "visible" && stream?.getTracks().some((t) => t.readyState === "ended")) setAttempt((n) => n + 1);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      stream?.getTracks().forEach((t) => t.stop());
      if (el) el.srcObject = null;
      setReady(false);
      setError(null);
    };
  }, [facing, photo, attempt]);

  // Monta o arquivo final assim que há foto (e de novo a cada filtro), antes do toque em "Compartilhar":
  // o iPhone só abre o compartilhamento se ele vier direto do toque.
  useEffect(() => {
    if (!photo || !assets) return;
    let cancelled = false;
    let url = "";
    composePhoto(photo, filter.ops, (ctx) => draw(ctx, assets))
      .then((file) => {
        if (cancelled) return;
        url = URL.createObjectURL(file);
        setResult({ file, url });
      })
      .catch((err) => {
        console.error("composePhoto falhou:", err);
        if (!cancelled) setError("Não foi possível montar a foto. Tente de novo.");
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
      setResult(null);
    };
  }, [photo, assets, filter, draw]);

  function shoot() {
    const el = video.current;
    if (!el?.videoWidth) return;
    setPhoto(cropToPhoto(el, el.videoWidth, el.videoHeight, facing === "user"));
  }

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => createImageBitmap(file));
      setPhoto(cropToPhoto(bitmap, bitmap.width, bitmap.height, false));
      bitmap.close();
    } catch {
      setError("Não foi possível abrir esta imagem. Escolha outra foto.");
    }
  }

  // Abre a janela de compartilhar do celular (site não consegue abrir o Instagram direto com a foto).
  async function share() {
    if (!result) return;
    try {
      await navigator.share({ files: [result.file] });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return; // a pessoa desistiu
      setError("Não foi possível compartilhar. Use o botão de salvar.");
    }
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-label={summary ? "Foto do treino" : "Foto"}
      className="theme-dark m-0 h-dvh max-h-none w-screen max-w-none bg-black p-0 text-white backdrop:bg-black"
    >
      <div className="flex h-full flex-col pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)]">
        <div className="flex items-center justify-between px-3 py-2">
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Fechar a câmera" className={roundBtnCls}>
            <X aria-hidden className="size-6" />
          </button>
          {!summary && (
            <button
              type="button"
              onClick={() => setPhrase((n) => (n + 1) % PHOTO_PHRASES.length)}
              className="flex h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-semibold text-white transition-[background-color,scale] duration-150 hover:bg-white/20 active:scale-[0.97]"
            >
              <Quote aria-hidden className="size-4" /> Trocar frase
            </button>
          )}
          {photo ? (
            <span aria-hidden className="size-12" />
          ) : (
            <button
              type="button"
              onClick={() => setFacing((f) => (f === "user" ? "environment" : "user"))}
              aria-label={facing === "user" ? "Usar a câmera de trás" : "Usar a câmera da frente"}
              className={roundBtnCls}
            >
              <SwitchCamera aria-hidden className="size-6" />
            </button>
          )}
        </div>

        {/* Moldura 9:16 no maior tamanho que couber */}
        <div className="grid min-h-0 flex-1 place-items-center [container-type:size]">
          <div className="relative aspect-[9/16] w-[min(100cqw,56.25cqh)] overflow-hidden rounded-2xl bg-neutral-900">
            {photo && result ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={result.url} alt={summary ? "Sua foto com o resumo do treino" : `Sua foto com a frase: ${PHOTO_PHRASES[phrase]}`} className="size-full object-cover" />
            ) : (
              <>
                {!photo && (
                  <video
                    ref={video}
                    playsInline
                    muted
                    aria-label="Imagem da câmera"
                    className={`size-full object-cover ${facing === "user" ? "-scale-x-100" : ""} ${ready ? "" : "opacity-0"}`}
                    style={{ filter: cssFilter(filter.ops) }}
                  />
                )}
                <canvas ref={overlay} width={PHOTO_W} height={PHOTO_H} aria-hidden className="pointer-events-none absolute inset-0 size-full" />
                {!error && (photo || !ready) && (
                  <p role="status" className="absolute inset-x-0 top-[38%] flex items-center justify-center gap-2 text-sm">
                    <Loader2 aria-hidden className="size-5 animate-spin" /> {photo ? "Montando a foto…" : "Abrindo a câmera…"}
                  </p>
                )}
              </>
            )}
            {error && (
              <p role="alert" className="absolute inset-x-4 top-[26%] rounded-xl bg-black/80 p-4 text-center text-sm">
                {error}
              </p>
            )}
          </div>
        </div>

        <div role="group" aria-label="Filtros" className="flex justify-center gap-1.5 px-3 py-3">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f)}
              aria-pressed={f.key === filter.key}
              className={`h-11 whitespace-nowrap rounded-full px-3 text-[13px] font-semibold transition-colors duration-150 ${
                f.key === filter.key ? "bg-brand text-brand-contrast" : "bg-white/10 text-white hover:bg-white/20"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {photo ? (
          <div className="mx-auto w-full max-w-lg px-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setPhoto(null);
                }}
                aria-label="Tirar outra foto"
                title="Tirar outra foto"
                className={`${btnSecondaryCls} !h-12 shrink-0`}
              >
                <RotateCcw aria-hidden className="size-5" />
              </button>
              {canShare && (
                <button type="button" onClick={share} disabled={!result} className={`${btnPrimaryCls} min-w-0 flex-1 whitespace-nowrap`}>
                  <Share2 aria-hidden className="size-5" /> Compartilhar
                </button>
              )}
              <a
                href={result?.url}
                download="treino.jpg"
                aria-disabled={!result}
                aria-label="Salvar a foto"
                title="Salvar a foto"
                className={canShare ? `${btnSecondaryCls} !h-12 shrink-0` : `${btnPrimaryCls} flex-1 aria-disabled:opacity-50`}
              >
                <Download aria-hidden className="size-5" /> {!canShare && "Salvar foto"}
              </a>
            </div>
          </div>
        ) : (
          <div className="mx-auto grid w-full max-w-xs grid-cols-3 items-center justify-items-center">
            <button type="button" onClick={() => fileInput.current?.click()} aria-label="Escolher uma foto da galeria" className={roundBtnCls}>
              <ImagePlus aria-hidden className="size-6" />
            </button>
            <button
              type="button"
              onClick={shoot}
              disabled={!ready || !assets}
              aria-label="Tirar a foto"
              className="size-[72px] rounded-full border-4 border-white bg-white bg-clip-content p-1 transition-[scale,opacity] duration-150 active:scale-95 disabled:opacity-40"
            />
          </div>
        )}
        <input ref={fileInput} type="file" accept="image/*" onChange={pick} className="hidden" />
      </div>
    </dialog>
  );
}
