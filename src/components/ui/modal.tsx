"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

const CLOSE_DISTANCE = 120; // px arrastados para baixo que fecham a folha
const CLOSE_SPEED = 0.6; // px/ms

// Janela com o <dialog> nativo: prende o foco, fecha com Esc e ao tocar fora, e devolve o foco a
// quem abriu. No celular é uma folha que sobe de baixo e fecha arrastando o topo; no computador,
// janela central. Animação em globals.css (.sheet).
// Campo que deve receber o foco ao abrir: marque com `data-autofocus`.
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  wide = false,
  flush = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
  flush?: boolean; // sem margem interna (listas que ocupam a janela toda)
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ y: number; t: number } | null>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      d.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);

  // Teclado do celular aberto: a folha sobe junto.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!open || !vv) return;
    const sync = () => ref.current?.style.setProperty("--kb", `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`);
    sync();
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);
    return () => {
      vv.removeEventListener("resize", sync);
      vv.removeEventListener("scroll", sync);
    };
  }, [open]);

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button") || window.matchMedia("(min-width: 768px)").matches) return;
    drag.current = { y: e.clientY, t: e.timeStamp };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (ref.current) ref.current.style.transition = "none";
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!drag.current || !ref.current) return;
    ref.current.style.transform = `translateY(${Math.max(0, e.clientY - drag.current.y)}px)`;
  }
  function endDrag(e: React.PointerEvent, cancelled = false) {
    const start = drag.current;
    const d = ref.current;
    if (!start || !d) return;
    drag.current = null;
    const dy = e.clientY - start.y;
    d.style.transition = "";
    d.style.transform = "";
    if (!cancelled && (dy > CLOSE_DISTANCE || (dy > 30 && dy / Math.max(1, e.timeStamp - start.t) > CLOSE_SPEED))) onClose();
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby={titleId}
      style={wide ? ({ "--sheet-w": "44rem" } as React.CSSProperties) : undefined}
      className="sheet overflow-hidden rounded-t-2xl border border-line-strong bg-card p-0 text-ink shadow-2xl md:rounded-2xl"
    >
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={(e) => endDrag(e, true)}
        className="shrink-0 touch-none border-b border-line px-5 pb-4 pt-2 md:touch-auto md:pt-4"
      >
        <span aria-hidden className="mx-auto mb-2 block h-1 w-10 rounded-full bg-line-strong md:hidden" />
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="font-semibold">
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-1 text-muted hover:bg-subtle hover:text-ink">
            <X aria-hidden className="size-5" />
          </button>
        </div>
      </div>
      <div className={`min-h-0 flex-auto overflow-y-auto overscroll-contain ${flush ? "" : "px-5 py-4"}`}>{children}</div>
      {footer && <div className="flex shrink-0 justify-end gap-2 border-t border-line px-5 py-4">{footer}</div>}
    </dialog>
  );
}
