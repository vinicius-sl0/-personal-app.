// FOTO DO TREINO — desenho da imagem (só no navegador). A foto é montada no aparelho e nunca é enviada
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

export type PhotoAssets = { font: string; brand: string; logo: HTMLImageElement | null };

export async function loadPhotoAssets(): Promise<PhotoAssets> {
  const css = getComputedStyle(document.documentElement);
  const font = `${css.getPropertyValue("--font-saira").trim() || "system-ui"}, system-ui, sans-serif`;
  const brand = css.getPropertyValue("--brand").trim();
  await Promise.all([document.fonts.load(`700 80px ${font}`), document.fonts.load(`600 40px ${font}`)]).catch(() => {});
  let logo: HTMLImageElement | null = null;
  if (BRAND.logo) {
    const img = new Image();
    img.src = BRAND.logo.src;
    logo = await img.decode().then(() => img, () => null);
  }
  return { font, brand, logo };
}

// Quebra em até `max` linhas; o que não couber termina com "…".
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, max: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  lines.push(line);
  const shown = lines.slice(0, max);
  if (lines.length > max) shown[max - 1] += "…";
  return shown.map((l) => {
    let s = l;
    while (ctx.measureText(s).width > width && s.length > 2) s = `${s.slice(0, -2)}…`;
    return s;
  });
}

export function drawOverlay(ctx: CanvasRenderingContext2D, summary: SessionSummary, { font, brand, logo }: PhotoAssets) {
  const M = 80;
  const W = PHOTO_W - M * 2;
  const shade = (y0: number, y1: number, from: number, to: number) => {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, `rgb(0 0 0 / ${from})`);
    g.addColorStop(1, `rgb(0 0 0 / ${to})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, y0, PHOTO_W, y1 - y0);
  };
  shade(0, 420, 0.6, 0);
  shade(860, 1400, 0, 0.72);
  shade(1400, PHOTO_H, 0.72, 0.88);
  ctx.textBaseline = "alphabetic";

  // Topo: marca e data
  let x = M;
  if (logo) {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.roundRect?.(M, 110, 120, 120, 28);
    ctx.fill();
    ctx.drawImage(logo, M + 8, 118, 104, 104);
    x += 148;
  }
  ctx.fillStyle = "#fff";
  ctx.font = `700 48px ${font}`;
  ctx.fillText(BRAND.name, x, 164);
  ctx.globalAlpha = 0.85;
  ctx.font = `600 36px ${font}`;
  ctx.fillText(summary.dateLabel, x, 214);
  ctx.globalAlpha = 1;

  // Embaixo, montado de baixo para cima: números em 2 colunas, nome do treino e título
  const rows = Math.ceil(summary.stats.length / 2);
  let y = PHOTO_H - 170 - rows * 170;
  summary.stats.forEach((s, i) => {
    const sx = M + (i % 2) * (W / 2 + 20);
    const sy = y + Math.floor(i / 2) * 170 + 90;
    ctx.fillStyle = "#fff";
    let size = 84;
    do ctx.font = `700 ${size}px ${font}`;
    while (ctx.measureText(s.value).width > W / 2 - 20 && (size -= 4) > 40);
    ctx.fillText(s.value, sx, sy);
    ctx.globalAlpha = 0.8;
    ctx.font = `600 36px ${font}`;
    ctx.fillText(s.label, sx, sy + 48);
    ctx.globalAlpha = 1;
  });
  ctx.fillStyle = brand;
  ctx.fillRect(M, y - 20, 120, 8);
  ctx.fillStyle = "#fff";
  ctx.font = `700 92px ${font}`;
  const title = wrap(ctx, summary.name, W, 2);
  y -= 66;
  for (const line of title.reverse()) {
    ctx.fillText(line, M, y);
    y -= 100;
  }
  ctx.font = `600 44px ${font}`;
  ctx.fillText("Treino concluído", M, y);
}

export async function composePhoto(photo: HTMLCanvasElement, ops: Op[], summary: SessionSummary, assets: PhotoAssets) {
  const { canvas, ctx } = newCanvas();
  ctx.drawImage(photo, 0, 0);
  applyFilter(ctx, ops);
  drawOverlay(ctx, summary, assets);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob) throw new Error("falha ao gerar imagem");
  return new File([blob], "treino.jpg", { type: "image/jpeg" });
}
