// De onde vem o vídeo de um exercício e como mostrá-lo (player e capa).
export type VideoSource = { kind: "iframe"; src: string } | { kind: "file"; src: string } | { kind: "link"; src: string };

function youtubeId(url: string) {
  return url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/)([\w-]{11})/)?.[1] ?? null;
}

export function videoSource(url: string): VideoSource {
  const yt = youtubeId(url);
  if (yt) return { kind: "iframe", src: `https://www.youtube-nocookie.com/embed/${yt}?rel=0&playsinline=1&modestbranding=1` };
  const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeo) return { kind: "iframe", src: `https://player.vimeo.com/video/${vimeo[1]}?dnt=1&playsinline=1` };
  if (/^https?:\/\/.+\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(url)) return { kind: "file", src: url };
  return { kind: "link", src: url };
}

// Capa pronta do YouTube (~10 KB). Nos Shorts o vídeo em pé fica no meio da imagem, com bordas
// repetidas dos lados: `vertical` avisa a tela para aproximar e esconder essas bordas.
export function videoThumb(url: string): { src: string; vertical: boolean } | null {
  const yt = youtubeId(url);
  return yt ? { src: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`, vertical: /\/shorts\//.test(url) } : null;
}
