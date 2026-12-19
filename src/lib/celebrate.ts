// Confetes em tela cheia, sem biblioteca (decisão do projeto: nada de pacote de animação).
// Passam por cima de tudo, não bloqueiam toques e não aparecem para quem pediu "reduzir movimento".
type Piece = { x: number; y: number; vx: number; vy: number; size: number; color: string; angle: number; spin: number };

let running = false;

export function celebrate(size: "grande" | "pequeno" = "grande") {
  if (running || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  running = true;

  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:100";
  document.body.appendChild(canvas);
  ctx.scale(dpr, dpr);

  // Cores da marca, lidas dos tokens do tema.
  const css = getComputedStyle(document.documentElement);
  const colors = ["--brand", "--brand-hover", "--brand-ink", "--chrome"].map((t) => css.getPropertyValue(t).trim()).concat("#ffffff");
  const rand = (a: number, b: number) => a + Math.random() * (b - a);
  const piece = (p: Pick<Piece, "x" | "y" | "vx" | "vy">): Piece => ({
    ...p,
    size: rand(5, 10),
    color: colors[Math.floor(Math.random() * colors.length)],
    angle: rand(0, Math.PI * 2),
    spin: rand(-6, 6),
  });

  const big = size === "grande";
  const rainMs = big ? 1800 : 0;
  const totalMs = big ? 3200 : 1800;
  // Rajada inicial do centro; na versão grande, segue uma chuva do topo. Velocidades em px/s.
  let pieces = Array.from({ length: big ? 90 : 40 }, () => piece({ x: w / 2, y: h * 0.3, vx: rand(-420, 420), vy: rand(-520, 80) }));
  const start = performance.now();
  let last = start;
  let toRain = 0;

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = now - start;
    if (t < rainMs) {
      toRain += dt * 70;
      for (; toRain >= 1; toRain--) pieces.push(piece({ x: rand(0, w), y: -12, vx: rand(-40, 40), vy: rand(120, 260) }));
    }
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = Math.max(0, Math.min(1, (totalMs - t) / 500));
    for (const p of pieces) {
      p.vy = Math.min(420, p.vy + 620 * dt);
      p.vx *= 1 - 1.2 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.scale(1, Math.cos(p.angle * 2)); // dá a impressão de papel girando
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
      ctx.restore();
    }
    pieces = pieces.filter((p) => p.y < h + 20);
    if (t < totalMs) requestAnimationFrame(frame);
    else {
      canvas.remove();
      running = false;
    }
  };
  requestAnimationFrame(frame);
}
