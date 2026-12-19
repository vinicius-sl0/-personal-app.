// Vídeo demonstrativo do exercício, já no lugar (sem botão "Assistir"): aparece pronto e só toca
// quando o aluno tocar — nada de reprodução automática, para não gastar a internet do celular.
//   • YouTube → player embutido pelo youtube-nocookie.com (privacidade)
//   • Vimeo   → player embutido com "não rastrear" (dnt=1)
//   • arquivo de vídeo (.mp4, .webm, .mov) → player do próprio navegador
//   • outros sites → não dá para embutir com segurança: link para abrir em nova aba
import { PlayCircle } from "lucide-react";
import { videoSource, videoThumb } from "@/lib/video";

// `tall`: Shorts (vídeo em pé) ganham um quadro em pé, quase da altura da tela. Usado na folha de vídeo.
export default function ExerciseVideo({ url, title, tall = false }: { url: string; title: string; tall?: boolean }) {
  const source = videoSource(url);

  if (source.kind === "iframe") {
    return (
      <div className={`${tall && videoThumb(url)?.vertical ? "mx-auto aspect-[9/16] h-[62dvh] max-w-full" : "aspect-video w-full"} overflow-hidden rounded-2xl border border-line bg-black`}>
        <iframe
          src={source.src}
          title={`Vídeo: ${title}`}
          loading="lazy"
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="size-full"
        />
      </div>
    );
  }

  if (source.kind === "file") {
    return (
      <video
        src={source.src}
        controls
        playsInline
        preload="metadata"
        aria-label={`Vídeo: ${title}`}
        className="aspect-video w-full rounded-2xl border border-line bg-black object-contain"
      />
    );
  }

  return (
    <a
      href={source.src}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-line-strong bg-card px-4 py-3 text-sm font-medium transition hover:border-chrome/70"
    >
      <PlayCircle aria-hidden className="size-5 text-brand-ink" />
      Abrir o vídeo do exercício (abre em outra aba)
    </a>
  );
}
