"use client";

import { useEffect, useRef, useState } from "react";
import { Dumbbell, Play } from "lucide-react";
import ExerciseVideo from "@/components/exercise-video";
import { Modal } from "@/components/ui/modal";
import { videoSource, videoThumb } from "@/lib/video";

const MAX_PLAYING = 6;
const playing = new Set<HTMLVideoElement>();

// Arquivo de vídeo como capa: em loop, sem som, só enquanto está visível na tela.
function LoopingCover({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false); // só baixa quando chega à tela

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const el = ref.current;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (!el || !near || saveData || window.matchMedia("(prefers-reduced-motion: reduce)").matches || playing.size >= MAX_PLAYING) return;
    playing.add(el);
    el.play().catch(() => playing.delete(el));
    return () => {
      playing.delete(el);
      el.pause();
    };
  }, [near]);

  return <video ref={ref} src={near ? src : undefined} muted playsInline loop preload="metadata" aria-hidden className="size-full object-cover" />;
}

// Capa do exercício: vídeo em loop (arquivo), miniatura do YouTube, imagem enviada ou um ícone.
// Com vídeo, tocar na capa chama `onPlay`.
export function ExerciseCover({ name, videoUrl, imageUrl, onPlay }: { name: string; videoUrl: string | null; imageUrl?: string | null; onPlay?: () => void }) {
  const [broken, setBroken] = useState(false);
  const thumb = videoUrl ? videoThumb(videoUrl) : null;
  const box = "relative block size-16 shrink-0 overflow-hidden rounded-xl bg-subtle-strong sm:size-20";

  const art =
    videoUrl && videoSource(videoUrl).kind === "file" ? (
      <LoopingCover src={videoUrl} />
    ) : thumb && !broken ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={thumb.src}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className={`size-full object-cover ${thumb.vertical ? "scale-[1.78]" : ""}`}
      />
    ) : imageUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={imageUrl} alt="" loading="lazy" className="size-full object-cover" />
    ) : (
      <span className="grid size-full place-items-center text-muted">
        <Dumbbell aria-hidden className="size-5" />
      </span>
    );

  if (!videoUrl || !onPlay) return <span className={box}>{art}</span>;
  return (
    <button type="button" onClick={onPlay} aria-label={`Ver o vídeo: ${name}`} className={`${box} group transition-transform active:scale-[0.97]`}>
      {art}
      <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/15 transition-colors group-hover:bg-black/35">
        <Play className="size-5 fill-white text-white drop-shadow" />
      </span>
    </button>
  );
}

export type PlayingVideo = { name: string; url: string; detail?: string };

// Vídeo completo, com som e controles.
export function VideoSheet({ video, onClose }: { video: PlayingVideo | null; onClose: () => void }) {
  return (
    <Modal open={!!video} onClose={onClose} title={video?.name ?? "Vídeo"} wide>
      {video && <ExerciseVideo url={video.url} title={video.name} tall />}
      {video?.detail && <p className="mt-3 text-sm text-muted">{video.detail}</p>}
    </Modal>
  );
}
