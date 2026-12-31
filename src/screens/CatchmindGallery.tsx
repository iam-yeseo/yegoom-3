import { memo, useCallback, useEffect, useRef, useState } from "react";
import { CATCHMIND_RULES } from "../../shared/balance";
import type { CatchmindGalleryResponse, CatchmindGalleryRound, CatchmindPlayer } from "../../shared/types";
import { useCatchmind } from "../catchmind";
import { artSrc, honorific, Avatar, PersonName, Chevron, Segmented, Toolbar, useDisplayNameLookup } from "../components/UI";
import { formatDateTime } from "../format";
import { openSheet } from "../motion";
import { useDesktop } from "../desktop/viewport";
import { ExpandButton } from "./GameTiles";
import "../catchmind.css";

const emptyMessage = "아직 완성된 그림이 없어요. 첫 그림의 주인공이 되어 보세요!";

function Person({ player, demo }: { player: CatchmindPlayer; demo: boolean }) {
  return <span className="cm-history-person"><Avatar username={player.username} userId={player.id} photoVersion={player.photoVersion}
    artKey={demo ? undefined : player.character} size={28} /><PersonName username={player.username} fallback={player.displayName} /></span>;
}
function Details({ round, demo }: { round: CatchmindGalleryRound; demo: boolean }) {
  return <dl className="cm-history-details">
    <div><dt>정답</dt><dd><strong>{round.answer}</strong></dd></div>
    <div><dt>그린 사람</dt><dd><Person player={round.drawer} demo={demo} /></dd></div>
    <div><dt>맞힌 사람</dt><dd>{round.winner ? <Person player={round.winner} demo={demo} /> : "아무도 못 맞혔어요"}</dd></div>
    <div><dt>끝난 시각</dt><dd><time dateTime={round.endedAt}>{formatDateTime(round.endedAt)}</time></dd></div>
  </dl>;
}

function useGallery(before?: number) {
  const { gallery } = useCatchmind();
  const [page, setPage] = useState<CatchmindGalleryResponse>({ rounds: [], nextBefore: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const mounted = useRef(true);
  const pending = useRef(false);
  const load = useCallback(async (cursor?: number) => {
    if (pending.current) return;
    pending.current = true;
    setLoading(true); setError("");
    try {
      const result = await gallery(cursor);
      if (!mounted.current) return;
      setPage(previous => ({ rounds: [...previous.rounds, ...result.rounds.filter(round => !previous.rounds.some(item => item.id === round.id))], nextBefore: result.nextBefore }));
      return result;
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : "그림을 불러오지 못했어요.");
    } finally {
      pending.current = false;
      if (mounted.current) setLoading(false);
    }
  }, [gallery]);
  useEffect(() => {
    mounted.current = true;
    void load(before);
    return () => { mounted.current = false; };
  }, [load, before]);
  return { ...page, loading, error, load, retry: () => load(page.nextBefore ?? before) };
}
type Gallery = ReturnType<typeof useGallery>;

/** Both entry points share a native modal, focus trapping and keyboard controls. */
function GalleryModal({ selected, rounds, gallery, demo, onSelect, onClose }: {
  selected: CatchmindGalleryRound; rounds: CatchmindGalleryRound[]; gallery: Gallery; demo: boolean;
  onSelect: (round: CatchmindGalleryRound) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const navigating = useRef(false);
  const index = rounds.findIndex(round => round.id === selected.id);
  const older = rounds[index + 1];
  const newer = index > 0 ? rounds[index - 1] : undefined;
  useEffect(() => {
    const element = dialog.current!;
    return openSheet(element);
  }, []);
  async function previous() {
    if (navigating.current || gallery.loading) return;
    if (older) { onSelect(older); return; }
    if (gallery.nextBefore === null) return;
    navigating.current = true;
    try {
      const page = await gallery.load(gallery.nextBefore);
      if (page?.rounds[0]) onSelect(page.rounds[0]);
    } finally { navigating.current = false; }
  }
  // Reaching either end can disable the focused navigation button. Keep arrow
  // navigation working even when the browser then moves focus to the body.
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (!dialog.current?.open || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowLeft") { event.preventDefault(); void previous(); }
      if (event.key === "ArrowRight") { event.preventDefault(); if (newer && !gallery.loading) onSelect(newer); }
    };
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  });
  return <dialog ref={dialog} className="cm-gallery-modal" aria-labelledby="cm-gallery-title" onClose={event => { if (!event.currentTarget.open) onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
    <div className="cm-gallery-modal-head"><h2 id="cm-gallery-title">제 {selected.number}판</h2><button className="small-button grey" onClick={() => dialog.current?.close()} autoFocus>닫기</button></div>
    <img className="cm-gallery-picture" src={selected.image} width={512} height={512} alt={`제 ${selected.number}판 그림`} />
    <Details round={selected} demo={demo} />
    {gallery.error && <p className="form-message error" role="alert">{gallery.error}<button className="text-button" onClick={() => void gallery.retry()}>다시 불러오기</button></p>}
    <nav className="cm-gallery-navigation" aria-label="그림 넘기기">
      <button className="secondary-button" disabled={!older && gallery.nextBefore === null} aria-disabled={gallery.loading || (!older && gallery.nextBefore === null)} onClick={() => void previous()}><Chevron size={18} />이전 판</button>
      <span role="status">{gallery.loading ? "불러오는 중…" : `${selected.number}판`}</span>
      <button className="secondary-button" disabled={!newer} aria-disabled={gallery.loading || !newer} onClick={() => { if (newer && !gallery.loading) onSelect(newer); }}>다음 판<Chevron direction="right" size={18} /></button>
    </nav>
  </dialog>;
}

function PreviousRoundModal({ initial, demo, onClose }: { initial: CatchmindGalleryRound; demo: boolean; onClose: () => void }) {
  const gallery = useGallery();
  const [selected, setSelected] = useState(initial);
  const rounds = gallery.rounds.some(round => round.id === initial.id) ? gallery.rounds
    : [...gallery.rounds, initial].sort((a, b) => b.number - a.number);
  return <GalleryModal selected={selected} rounds={rounds} gallery={gallery} demo={demo} onSelect={setSelected} onClose={onClose} />;
}

/** The last finished round in one line; the picture opens large. */
export const PreviousCatchmindRound = memo(function PreviousCatchmindRound({ round, userId, demo, galleryHref, loading }: {
  round: CatchmindGalleryRound | null; userId: string; demo: boolean; galleryHref: string; loading: boolean;
}) {
  const displayNameOf = useDisplayNameLookup();
  const [selected, setSelected] = useState<CatchmindGalleryRound | null>(null);
  const who = (player: CatchmindPlayer) => player.id === userId ? "내가" : `${honorific(displayNameOf(player.username, player.displayName))}이`;
  return <section className="card cm-previous-round" aria-label="지난 판">
    {round ? <>
      <button className="cm-previous-open" aria-label={`지난 판 제 ${round.number}판 크게 보기`} onClick={() => setSelected(round)}>
        <img src={round.image} width={56} height={56} loading="lazy" decoding="async" alt="" />
      </button>
      <span className="person-text"><strong>지난 정답은 ‘{round.answer}’</strong><small>{round.winner ? `${who(round.drawer)} 그리고 ${who(round.winner)} 맞혔어요` : `${who(round.drawer)} 그렸고 아무도 못 맞혔어요`}</small></span>
    </> : <p className="cm-gallery-empty" role="status">{loading ? "지난 판을 불러오는 중…" : emptyMessage}</p>}
    <a href={galleryHref} aria-label="갤러리 보기">갤러리</a>
    {selected && <PreviousRoundModal initial={selected} demo={demo} onClose={() => setSelected(null)} />}
  </section>;
});

const FILTERS = [{ value: "all", label: "전체" }, { value: "drawn", label: "내가 그림" }, { value: "solved", label: "내가 맞힘" }] as const;
type Filter = (typeof FILTERS)[number]["value"];
const EMPTY: Record<Filter, string> = { all: emptyMessage, drawn: "아직 내가 그린 그림이 없어요.", solved: "아직 내가 맞힌 그림이 없어요." };
const PAGE = CATCHMIND_RULES.galleryPageSize;
export function CatchmindGallery({ demo, gold, userId, onBack }: { demo: boolean; gold: number; userId: string; onBack: () => void }) {
  const desktop = useDesktop();
  const gallery = useGallery();
  const { rounds, nextBefore, loading, error, load } = gallery;
  const [selected, setSelected] = useState<CatchmindGalleryRound | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  /** How many pictures the reader has asked for. */
  const [wanted, setWanted] = useState<number>(PAGE);
  const shown = rounds.filter(round => filter === "all" || (filter === "drawn" ? round.drawer : round.winner)?.id === userId);
  // The server hands out pages of everyone's rounds. A filter keeps only some
  // of each page, so pages are read until there is a screenful to show.
  const short = nextBefore !== null && shown.length < wanted;
  useEffect(() => {
    if (short && !loading && !error) void load(nextBefore!);
  }, [short, loading, error, nextBefore, load]);
  const more = nextBefore !== null && !loading && !error &&
    <ExpandButton label="그림 더 펼치기" open={false} controls="cm-gallery-grid" onClick={() => setWanted(shown.length + PAGE)} />;
  return <section className="page cm-gallery">
    <Toolbar title={desktop ? "그림 갤러리" : "캐치마인드 갤러리"} onBack={onBack} gold={gold} />
    <div className="page-body">
      <Segmented mode="radio" label="그림 고르기" options={FILTERS} value={filter} onChange={next => { setFilter(next); setWanted(PAGE); }} />
      <div className="cm-gallery-grid" id="cm-gallery-grid" role="group" aria-label="완성된 그림">
        {shown.map(round => <button key={round.id} className="cm-gallery-tile" onClick={() => setSelected(round)} aria-label={`${round.answer} · ${round.number}판 · ${round.winner ? "맞힌 판" : "못 맞힌 판"} 크게 보기`}>
          <span><img src={round.image} alt="" width={160} height={160} loading="lazy" decoding="async" /></span>
          <strong>{round.answer}</strong>
          <small className={round.winner ? "correct" : ""}>{round.number}판 · {round.winner ? "맞힘" : "못 맞힘"}</small>
        </button>)}
        {desktop && more && <div className="card cm-gallery-more"><img src={artSrc("cat")} alt="" />{more}</div>}
      </div>
      {error && <div className="cm-error"><p className="form-message error" role="alert">{error}</p><button className="small-button" onClick={() => void gallery.retry()}>다시 불러오기</button></div>}
      {loading && <p className="page-note" role="status">그림을 불러오는 중…</p>}
      {!loading && !error && !short && !shown.length && <p className="cm-gallery-empty" role="status">{EMPTY[filter]}</p>}
      {!desktop && more}
    </div>
    {selected && <GalleryModal selected={selected} rounds={shown} gallery={filter === "all" ? gallery : { ...gallery, nextBefore: null }} demo={demo} onSelect={setSelected} onClose={() => setSelected(null)} />}
  </section>;
}
