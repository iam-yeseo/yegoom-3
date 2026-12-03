import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import type { SpeettoTicket } from "../../shared/types";
import { SpeettoSymbol, SpeettoTicketArt } from "./SpeettoSymbol";
import { crumbs, popIn } from "../motion";
import { SCRATCH_FONT, SCRATCH_LABEL, scratchBitmapSize, scratchMark, scratchedRatio } from "../scratch";

/** A purchased result is only revealed here; scratching never changes a balance.
 * The result itself is announced by the screen's modal, not under the ticket. */
export function ScratchTicket({ ticket, revealed: savedRevealed = false, onReveal }: {
  ticket: SpeettoTicket; revealed?: boolean; onReveal?: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const symbols = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const scratching = useRef(false);
  const strokes = useRef(0);
  const ready = useRef(savedRevealed);
  const celebrate = useRef(false);
  const [localRevealed, setLocalRevealed] = useState(savedRevealed);
  const [coverReady, setCoverReady] = useState(savedRevealed);
  const revealed = savedRevealed || localRevealed;
  const shown = useRef(revealed);
  shown.current = revealed;

  function reveal() {
    if (shown.current) return;
    shown.current = true;
    scratching.current = false;
    celebrate.current = true;
    setLocalRevealed(true);
    onReveal?.();
  }

  useEffect(() => {
    // Selecting an already scratched ticket must not celebrate again.
    if (!revealed || !celebrate.current) return;
    const effects = [...(symbols.current?.children ?? [])].map((element, i) => popIn(element, { delay: 450 + i * 150 }));
    return () => { effects.forEach(effect => effect?.cancel()); };
  }, [revealed]);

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
      // The printed foil is fully opaque until the user's brush erases it.
      const ctx = context!;
      ctx.fillStyle = "#B2D8C8";
      ctx.fillRect(0, 0, bounds.width, bounds.height);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#81B6A3";
      ctx.beginPath();
      for (let y = -6; y < bounds.height + 20; y += 24) {
        for (let x = -12 + (y + 6) % 48 / 2; x < bounds.width + 20; x += 36) {
          ctx.moveTo(x - 4, y); ctx.lineTo(x, y - 5); ctx.lineTo(x + 4, y); ctx.lineTo(x, y + 5); ctx.closePath();
        }
      }
      ctx.stroke();
      if (fontReady) {
        let size = 20;
        const font = (value: number) => `800 ${value}px TmoneyRoundWind, Pretendard Variable, sans-serif`;
        context!.font = font(size);
        const width = context!.measureText(SCRATCH_LABEL).width;
        if (width > bounds.width * .8) size *= bounds.width * .8 / width;
        context!.font = font(size);
        // Fractional font metrics can round differently at the final size.
        while (context!.measureText(SCRATCH_LABEL).width > bounds.width * .8 && size > .25) {
          size = Math.max(.25, size - .25); context!.font = font(size);
        }
        const labelWidth = Math.min(bounds.width, context!.measureText(SCRATCH_LABEL).width + 24);
        context!.fillStyle = "#2F6157";
        context!.beginPath();
        context!.roundRect((bounds.width - labelWidth) / 2, (bounds.height - size - 16) / 2, labelWidth, size + 16, 14);
        context!.fill();
        context!.fillStyle = "#FFF6DE";
        context!.textAlign = "center"; context!.textBaseline = "middle";
        context!.fillText(SCRATCH_LABEL, bounds.width / 2, bounds.height / 2);
        ready.current = true;
        setCoverReady(true);
      }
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
    if (strokes.current % 8 === 0 && scratchedRatio(context.getImageData(0, 0, node.width, node.height), bounds.width, bounds.height) > .6) reveal();
  }

  return <section className="scratch-card" data-ticket-id={ticket.id}>
    <div className="card-head"><SpeettoTicketArt /><h2>예굼 스피또</h2><span className="scratch-ticket-number">No. {ticket.id.slice(-8)}</span></div>
    <div className="scratch-area">
      <div className="scratch-symbols" ref={symbols} aria-hidden={!revealed}>{ticket.cells.map((symbol, i) => <SpeettoSymbol key={i} symbol={symbol} />)}</div>
      <canvas ref={canvas} className={revealed ? "revealed" : ""} aria-hidden={revealed} aria-label="긁는 영역. 손가락이나 마우스로 문질러 주세요." aria-busy={!coverReady && !revealed}
        onPointerDown={event => {
          if (event.button !== 0 || !event.isPrimary || shown.current || !ready.current) return;
          event.currentTarget.setPointerCapture(event.pointerId); started.current = true; scratching.current = true; scratch(event);
        }} onPointerMove={event => { if (scratching.current) scratch(event); }}
        onPointerUp={() => { scratching.current = false; }} onPointerCancel={() => { scratching.current = false; }} onLostPointerCapture={() => { scratching.current = false; }} />
    </div>
    {!revealed && <button className="text-button" onClick={reveal}>한 번에 긁기</button>}
  </section>;
}
