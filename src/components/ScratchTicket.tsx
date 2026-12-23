import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { SpeettoTicket } from "../../shared/types";
import { art, artSrc } from "./UI";
import { crumbs, popIn } from "../motion";
import { SCRATCH_FONT, SCRATCH_LABEL, scratchBitmapSize, scratchMark, scratchedRatio } from "../scratch";

/** A purchased result is only revealed here; scratching never changes a balance.
 * Each of the three cells opens on its own once most of it is scratched, and the
 * ticket is done with the last one. The result itself is announced by the
 * screen's modal, not under the ticket. */
export function ScratchTicket({ ticket, revealed: savedRevealed = false, onReveal, children }: {
  ticket: SpeettoTicket; revealed?: boolean; onReveal?: () => void;
  /** More to press under the cells, next to 한 번에 긁기. */
  children?: ReactNode;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const symbols = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const scratching = useRef(false);
  const strokes = useRef(0);
  const ready = useRef(savedRevealed);
  const opened = useRef(ticket.cells.map(() => savedRevealed));
  const [openCount, setOpenCount] = useState(savedRevealed ? ticket.cells.length : 0);
  const [localRevealed, setLocalRevealed] = useState(savedRevealed);
  const [coverReady, setCoverReady] = useState(savedRevealed);
  const revealed = savedRevealed || localRevealed;
  const shown = useRef(revealed);
  shown.current = revealed;
  /** Still covered when the ticket was opened: these pop in as the cover fades. */
  const celebrate = useRef<number[]>([]);

  function reveal() {
    if (shown.current) return;
    shown.current = true;
    scratching.current = false;
    celebrate.current = opened.current.flatMap((open, i) => open ? [] : [i]);
    opened.current = opened.current.map(() => true);
    setOpenCount(opened.current.length);
    setLocalRevealed(true);
    onReveal?.();
  }

  useEffect(() => {
    // Selecting an already scratched ticket must not celebrate again.
    if (!revealed || !celebrate.current.length) return;
    const effects = celebrate.current.map((cell, i) => popIn(symbols.current?.children[cell], { delay: 450 + i * 150 }));
    return () => { effects.forEach(effect => effect?.cancel()); };
  }, [revealed]);

  /** Where each cell sits on the cover, in CSS pixels of the canvas box. */
  function cells(node: HTMLCanvasElement) {
    const area = node.getBoundingClientRect();
    return [...(symbols.current?.children ?? [])].map(cell => {
      const box = cell.getBoundingClientRect();
      return { x: box.left - area.left, y: box.top - area.top, width: box.width, height: box.height };
    });
  }

  useLayoutEffect(() => {
    const node = canvas.current;
    if (!node || shown.current) return;
    const context = node.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    let alive = true, fontReady = false;
    let painted = { width: 0, height: 0, ratio: 0, fontReady: false };
    function paint() {
      // Resizing an in-progress bitmap would erase the user's scratched areas.
      if (!alive || started.current || shown.current) return;
      const bounds = node!.getBoundingClientRect();
      if (!(bounds.width > 0 && bounds.height > 0)) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      if (painted.width === bounds.width && painted.height === bounds.height && painted.ratio === ratio && painted.fontReady === fontReady) return;
      const pixels = scratchBitmapSize(bounds.width, bounds.height, ratio);
      node!.width = pixels.width; node!.height = pixels.height;
      context!.setTransform(pixels.width / bounds.width, 0, 0, pixels.height / bounds.height, 0, 0);
      context!.globalCompositeOperation = "source-over";
      for (const cell of cells(node!)) {
        context!.fillStyle = "#d8d1dc";
        context!.beginPath();
        context!.roundRect(cell.x, cell.y, cell.width, cell.height, Math.min(20, cell.width / 4));
        context!.fill();
        if (!fontReady) continue;
        let size = 24;
        const font = (value: number) => `800 ${value}px TmoneyRoundWind, Pretendard Variable, sans-serif`;
        context!.font = font(size);
        const width = context!.measureText(SCRATCH_LABEL).width;
        if (width > cell.width * .5) { size *= cell.width * .5 / width; context!.font = font(size); }
        context!.fillStyle = "#fff";
        context!.textAlign = "center"; context!.textBaseline = "middle";
        context!.fillText(SCRATCH_LABEL, cell.x + cell.width / 2, cell.y + cell.height / 2);
      }
      if (fontReady) { ready.current = true; setCoverReady(true); }
      painted = { width: bounds.width, height: bounds.height, ratio, fontReady };
    }
    // Cover the symbols before the first paint; the text waits for its font.
    paint();
    const observer = new ResizeObserver(paint);
    observer.observe(node);
    window.addEventListener("resize", paint);
    let font: Promise<unknown>;
    try { font = document.fonts?.load(SCRATCH_FONT, SCRATCH_LABEL) ?? Promise.resolve(); }
    catch { font = Promise.resolve(); }
    void font.catch(() => {}).then(() => {
      if (!alive) return;
      fontReady = true;
      paint();
    });
    return () => { alive = false; observer.disconnect(); window.removeEventListener("resize", paint); scratching.current = false; };
  }, []);

  function scratch(event: PointerEvent<HTMLCanvasElement>) {
    const node = canvas.current, context = node?.getContext("2d");
    if (!node || !context || shown.current || !ready.current) return;
    const bounds = node.getBoundingClientRect();
    if (!(bounds.width > 0 && bounds.height > 0)) return;
    const mark = scratchMark(event.clientX - bounds.left, event.clientY - bounds.top, bounds.width, bounds.height, node.width, node.height);
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalCompositeOperation = "destination-out";
    context.beginPath(); context.ellipse(mark.x, mark.y, mark.radiusX, mark.radiusY, 0, 0, Math.PI * 2); context.fill();
    crumbs(event.clientX, event.clientY);
    strokes.current++;
    if (strokes.current % 8 === 0) openCells();
  }
  /** Clears every cell that is mostly scratched; the last one opens the ticket. */
  function openCells() {
    const node = canvas.current, context = node?.getContext("2d");
    if (!node || !context || shown.current || !strokes.current) return;
    const bounds = node.getBoundingClientRect(), scaleX = node.width / bounds.width, scaleY = node.height / bounds.height;
    let fresh = false;
    cells(node).forEach((cell, i) => {
      if (opened.current[i]) return;
      const box = [Math.round(cell.x * scaleX), Math.round(cell.y * scaleY), Math.max(1, Math.round(cell.width * scaleX)), Math.max(1, Math.round(cell.height * scaleY))] as const;
      if (scratchedRatio(context.getImageData(...box), cell.width, cell.height) <= .6) return;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(box[0] - 1, box[1] - 1, box[2] + 2, box[3] + 2);
      opened.current[i] = fresh = true;
      popIn(symbols.current?.children[i]);
    });
    if (!fresh) return;
    setOpenCount(opened.current.filter(Boolean).length);
    if (opened.current.every(Boolean)) reveal();
  }
  function stop() { if (scratching.current) { scratching.current = false; openCells(); } }

  const total = ticket.cells.length;
  return <section className="card tab-card stack-card scratch-card" data-ticket-id={ticket.id} aria-label="지금 긁는 표">
    <div className="tab-card-head"><h2>지금 긁는 표</h2><span className={`tab-chip ${openCount ? "mint" : "grey"}`}>{openCount} / {total} 열었어요</span></div>
    <div className="scratch-area">
      <div className="scratch-symbols" ref={symbols}>{ticket.cells.map((key, i) => <span key={i}><img className="character" src={artSrc(key)} alt={art[key].name} /></span>)}</div>
      <canvas ref={canvas} className={revealed ? "revealed" : ""} aria-label="긁는 영역. 손가락이나 마우스로 문질러 주세요." aria-busy={!coverReady && !revealed}
        onPointerDown={event => {
          if (event.button !== 0 || !event.isPrimary || shown.current || !ready.current) return;
          event.currentTarget.setPointerCapture(event.pointerId); started.current = true; scratching.current = true; scratch(event);
        }} onPointerMove={event => { if (scratching.current) scratch(event); }}
        onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop} />
    </div>
    <p className="scratch-hint">{revealed ? "세 칸을 다 열었어요." : openCount === total - 1 ? "마지막 한 칸이에요. 문질러서 열어 보세요." : "칸을 문질러서 열어 보세요."}</p>
    {(!revealed || children) && <div className="scratch-actions">
      {!revealed && <button type="button" className="small-button grey" onClick={reveal}>한 번에 긁기</button>}
      {children}
    </div>}
  </section>;
}
