// FOTO DO ALUNO (resumo do treino ou frase) — desenho da imagem (só no navegador). A foto é montada no aparelho e nunca é enviada
// ao servidor. O mesmo desenho aparece por cima da câmera e na foto final.
import { BRAND } from "@/lib/brand";
import type { SessionSummary } from "@/lib/session-summary";

export const PHOTO_W = 1080; // 9:16, formato de story
export const PHOTO_H = 1920;

// Filtros de cor. O ctx.filter do canvas não existe em Safari antigos, então a foto final é calculada
// ponto a ponto com as mesmas fórmulas dos filtros do CSS, que servem para a prévia ao vivo.
type Op = ["saturate" | "contrast" | "sepia", number];
export const FILTERS: { key: string; label: string; ops: Op[] }[] = [
  { key: "original", label: "Original", ops: [] },
  { key: "forte", label: "Forte", ops: [["contrast", 1.2], ["saturate", 1.25]] },
  { key: "quente", label: "Quente", ops: [["sepia", 0.3], ["saturate", 1.35]] },
  { key: "pb", label: "Preto e branco", ops: [["saturate", 0], ["contrast", 1.2]] },
];
export const cssFilter = (ops: Op[]) => ops.map(([fn, v]) => `${fn}(${v})`).join(" ") || "none";

// Matriz 3×4 (linhas R, G, B; quarta coluna = deslocamento).
function matrixOf([fn, v]: Op): number[] {
  if (fn === "contrast") {
    const o = 127.5 * (1 - v);
    return [v, 0, 0, o, 0, v, 0, o, 0, 0, v, o];
  }
  const [a, b] = fn === "saturate" ? [1 - v, v] : [v, 1 - v];
  const full =
    fn === "saturate" ? [0.213, 0.715, 0.072, 0.213, 0.715, 0.072, 0.213, 0.715, 0.072] : [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131];
  const m = full.map((x, i) => a * x + (i % 4 === 0 ? b : 0));
  return [m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0];
}

function applyFilter(ctx: CanvasRenderingContext2D, ops: Op[]) {
  if (!ops.length) return;
  const img = ctx.getImageData(0, 0, PHOTO_W, PHOTO_H);
  const d = img.data; // Uint8ClampedArray: já limita entre 0 e 255 a cada filtro, como o CSS
  for (const op of ops) {
    const m = matrixOf(op);
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      d[i] = m[0] * r + m[1] * g + m[2] * b + m[3];
      d[i + 1] = m[4] * r + m[5] * g + m[6] * b + m[7];
      d[i + 2] = m[8] * r + m[9] * g + m[10] * b + m[11];
    }
  }
  ctx.putImageData(img, 0, 0);
}

function newCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = PHOTO_W;
  canvas.height = PHOTO_H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas indisponível");
  return { canvas, ctx };
}

// Recorta o centro da imagem em 9:16. `mirror` = câmera da frente, igual ao que a pessoa vê.
export function cropToPhoto(source: CanvasImageSource, width: number, height: number, mirror: boolean) {
  const { canvas, ctx } = newCanvas();
  const scale = Math.max(PHOTO_W / width, PHOTO_H / height);
  const w = width * scale;
  const h = height * scale;
  if (mirror) {
    ctx.translate(PHOTO_W, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, (PHOTO_W - w) / 2, (PHOTO_H - h) / 2, w, h);
  return canvas;
}

export type PhotoAssets = { font: string; logo: HTMLImageElement | null };

const LOGO = "/foto-treino-mf.webp"; // recorte da arte em material/ (scripts/preparar-fotos.mjs)

export async function loadPhotoAssets(font: string): Promise<PhotoAssets> {
  const weights = [500, 600, 700].map((w) => document.fonts.load(`${w} 40px ${font}`, "Duração ≈"));
  await Promise.all(weights).catch(() => {}); // sem a fonte, usa a do aparelho
  const img = new Image();
  img.src = LOGO;
  const logo = await img.decode().then(() => img, () => null);
  return { font, logo };
}

// Desenho conforme a arte do Personal ("Filtro MF musculacao", 1080×1920): textos brancos centralizados
// com sombra suave, monograma MF e nome embaixo. As medidas são as da arte.
export function drawSummary(ctx: CanvasRenderingContext2D, summary: SessionSummary, { font, logo }: PhotoAssets) {
  const CX = PHOTO_W / 2;
  const BLOCK = 189; // distância entre um dado e o próximo
  const stat = (label: string) => summary.stats.find((s) => s.label === label)?.value;
  const duration = stat("Duração")?.replace(/ (h|min)/g, "$1"); // "1h 12min"
  const calories = stat("Calorias");
  const items = [
    { label: "Treino", value: "Musculação" },
    ...(duration ? [{ label: "Duração", value: duration }] : []),
    ...(calories ? [{ label: "Calorias", value: calories }] : []),
  ];

  ctx.save();
  textStyle(ctx);

  // De baixo para cima: se faltar um dado, os outros continuam junto do monograma.
  ctx.textAlign = "center";
  items.reverse().forEach((it, i) => {
    const y = 1250 - i * BLOCK;
    ctx.font = `500 34px ${font}`;
    ctx.fillText(it.label, CX, y - 85);
    ctx.font = `700 84px ${font}`;
    ctx.fillText(it.value, CX, y);
  });

  drawName(ctx, font, 34.5, 1616);
  ctx.restore();

  if (logo) ctx.drawImage(logo, 380, 1335); // a sombra já vem no recorte
}

// Monograma, nome e frase no alto da foto, deixando o rosto livre. Começa abaixo da faixa que os
// stories do Instagram cobrem com o nome do perfil.
export function drawPhrase(ctx: CanvasRenderingContext2D, phrase: string, { font, logo }: PhotoAssets) {
  ctx.save();
  textStyle(ctx);
  drawName(ctx, font, 24, 366);
  ctx.textAlign = "center";
  ctx.font = `700 60px ${font}`;
  wrap(ctx, phrase, 800).forEach((line, i) => ctx.fillText(line, PHOTO_W / 2, 462 + i * 74));
  ctx.restore();
  if (logo) ctx.drawImage(logo, PHOTO_W / 2 - 104, 180, 208, 156);
}

function textStyle(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#fff";
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgb(0 0 0 / 0.45)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 2;
}

// Nome com letras espaçadas, letra por letra (ctx.letterSpacing não existe em todo Safari).
function drawName(ctx: CanvasRenderingContext2D, font: string, size: number, y: number) {
  const spacing = size / 5;
  const letters = [...BRAND.name.toUpperCase()];
  ctx.font = `600 ${size}px ${font}`;
  ctx.textAlign = "left";
  let x = PHOTO_W / 2 - (letters.reduce((n, l) => n + ctx.measureText(l).width, 0) + spacing * (letters.length - 1)) / 2;
  for (const l of letters) {
    ctx.fillText(l, x, y);
    x += ctx.measureText(l).width + spacing;
  }
}

// Quebra em linhas de larguras parecidas (sem sobrar uma palavra sozinha embaixo).
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const fit = (width: number) => {
    const lines: string[] = [];
    for (const word of text.split(" ")) {
      const last = lines.at(-1);
      if (last !== undefined && ctx.measureText(`${last} ${word}`).width <= width) lines[lines.length - 1] = `${last} ${word}`;
      else lines.push(word);
    }
    return lines;
  };
  const count = fit(max).length;
  let width = max;
  while (width > 200 && fit(width - 20).length === count) width -= 20;
  return fit(width);
}

export async function composePhoto(photo: HTMLCanvasElement, ops: Op[], draw: (ctx: CanvasRenderingContext2D) => void) {
  const { canvas, ctx } = newCanvas();
  ctx.drawImage(photo, 0, 0);
  applyFilter(ctx, ops);
  draw(ctx);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob) throw new Error("falha ao gerar imagem");
  return new File([blob], "treino.jpg", { type: "image/jpeg" });
}
