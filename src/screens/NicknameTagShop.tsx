import { useEffect, useMemo, useRef, useState } from "react";
import { NICKNAME_TAG_RULES, TAG_EVOLUTION_RULES } from "../../shared/balance";
import { TAG_GRADES, evolutionChance, gradeLabel, nextTagGrade, tagChance, type NicknameTagGrade } from "../../shared/nickname-tags";
import { limitText, shopPrice } from "../../shared/shop-rules";
import type { NicknameTag, TagEvolution, TagEvolveInput } from "../../shared/types";
import { refusedByServer } from "../api";
import { Character, Chevron, NickTag, Segmented, Toolbar, honorific, segmentPanel, useNameParts } from "../components/UI";
import { BottomBar } from "../components/BottomBar";
import { ResultDialog, useTicketQuantity } from "../components/BuyBar";
import { InfoRow } from "../components/Page";
import { confetti, flipY, openSheet, reduced, toast, useCountUp } from "../motion";
import { ticketCount, useShop } from "../shop";
import { usePurchaseConfirm } from "../components/PurchaseConfirm";
import { ExpandButton, useExpanded } from "./GameTiles";
import "../tag-shop.css";

const gradeClass = (grade: NicknameTagGrade) => `grade-${grade.toLowerCase()}`;
/** One phrase of each grade, for the odds. */
const SAMPLES: Record<NicknameTagGrade, string> = { S: "전설적인", A: "반짝이는", B: "느긋한", C: "배가 고픈" };
const gradeName = (grade: NicknameTagGrade) => `${grade}등급`;
/** Won at the Olympics: only worn, never evolved, spent or thrown away. */
const isPrize = (tag: NicknameTag) => tag.payment === "olympics";
/** Tags that can pay for evolving `tag`: the same phrase, not worn, not itself. */
const materialsFor = (tag: NicknameTag, tags: readonly NicknameTag[]) =>
  nextTagGrade(tag.grade) && !isPrize(tag) ? tags.filter(other => other.id !== tag.id && other.text === tag.text && !other.equipped && !isPrize(other)) : [];

/** The same phrase in the same grade is one line of the inventory. */
interface TagKind { key: string; grade: NicknameTagGrade; text: string; tags: NicknameTag[]; worn: boolean }
function tagKinds(tags: readonly NicknameTag[]): TagKind[] {
  const kinds = new Map<string, TagKind>();
  for (const tag of tags) {
    const key = `${tag.grade}:${tag.text}`;
    let kind = kinds.get(key);
    if (!kind) kinds.set(key, kind = { key, grade: tag.grade, text: tag.text, tags: [], worn: false });
    // The worn copy stands for its line.
    if (tag.equipped) { kind.worn = true; kind.tags.unshift(tag); } else kind.tags.push(tag);
  }
  const rank = (kind: TagKind) => kind.worn ? -1 : TAG_GRADES.findIndex(rule => rule.grade === kind.grade);
  return [...kinds.values()].sort((a, b) => rank(a) - rank(b));
}
/** Phrases held twice or more, each with the highest copy that can still go up. */
function evolvableTags(tags: readonly NicknameTag[]) {
  const best = new Map<string, NicknameTag>();
  for (const rule of [...TAG_GRADES].reverse()) for (const tag of tags) {
    if (tag.grade === rule.grade && materialsFor(tag, tags).length) best.set(tag.text, tag);
  }
  return [...best.values()].map(tag => ({ tag, materials: materialsFor(tag, tags) }));
}
/** Lines shown before the rest unfold. */
const SHOWN_KINDS = 8, SHOWN_EVOLVABLE = 3;

function WearError({ reason }: { reason: string }) {
  return <p role="alert" className="form-message error">{reason}<br />태그는 보관했어요. 장착을 다시 시도해 주세요.</p>;
}

/** The drawn tag, with a shortcut to wear it right away. */
function DrawResult({ tag, name, drawsToday, busy, error, duplicate, onEquip, onDiscard, onClose }: {
  tag: NicknameTag; name: string; drawsToday: number; busy: boolean; error: string; duplicate: boolean; onEquip: () => void; onDiscard: () => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const chip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = openSheet(dialog.current!);
    flipY(chip.current, { delay: 300 });
    if (!reduced() && (tag.grade === "S" || tag.grade === "A")) confetti(chip.current, { spread: 140 });
    return close;
  }, [tag.grade]);
  return <dialog className="color-picker-dialog tag-draw-dialog" ref={dialog} aria-labelledby="tag-draw-title"
    onClose={event => { if (!event.currentTarget.open) onClose(); }}>
    <div className={`tag-draw-sheet ${gradeClass(tag.grade)}`}>
      <h2 id="tag-draw-title" className="sr-only">새 별명 태그를 뽑았어요</h2>
      <small className="tag-draw-grade">{gradeLabel(tag.grade)}</small>
      <div className="tag-draw-card" ref={chip}><NickTag tag={tag} /><strong>{name}</strong></div>
      <p className="tag-draw-meta">{tag.payment === "free" || tag.payment === "ticket" ? "뽑기권 1장" : `-${shopPrice("tag").toLocaleString("ko-KR")}G`} · 오늘 {drawsToday}/{NICKNAME_TAG_RULES.dailyLimit}회</p>
      {error ? <WearError reason={error} />
        : tag.equipped ? <p className="tag-note">지금 달고 있어요.</p>
        : duplicate ? <p className="tag-note tag-note-evolve">같은 별명이 인벤토리에 있어요! 보관하면 진화에 도전할 수 있어요.</p>
        : <p className="tag-note">지금 달지 않아도 인벤토리에 보관돼요.</p>}
      {/* Native dialogs focus the first enabled button. Enter again keeps the draw. */}
      <div className="tag-draw-actions">
        {tag.equipped
          ? <button type="button" className="secondary-button cancel-button" onClick={() => dialog.current?.close()}>닫기</button>
          : <button type="button" className="secondary-button" disabled={busy} onClick={() => dialog.current?.close()}>보관하기</button>}
        {!tag.equipped && <button type="button" className="primary-button" disabled={busy} onClick={onEquip}>{busy ? "처리 중…" : "지금 달기"}</button>}
      </div>
      {!tag.equipped && <button type="button" className="text-button" disabled={busy} onClick={onDiscard}>버리기</button>}
    </div>
  </dialog>;
}

/** The whole draw is already in the inventory. Wearing one keeps the others. */
function BatchDrawResult({ draws, inventory, drawsToday, busy, error, onWear, onClose }: {
  draws: NicknameTag[]; inventory: NicknameTag[]; drawsToday: number; busy: boolean; error: string;
  onWear: (id: string) => void; onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (draws.some(tag => tag.grade === "S" || tag.grade === "A")) confetti(heading.current, { spread: 140 });
  }, [draws]);
  return <ResultDialog label="별명 태그 뽑기 결과" className="tag-batch-result" onClose={onClose}>
    <small className="result-dialog-eyebrow">뽑기권 {draws.length}장 · 오늘 {drawsToday}/{NICKNAME_TAG_RULES.dailyLimit}회</small>
    <h2 ref={heading}>별명 태그 {draws.length}개를 뽑았어요</h2>
    <ul aria-label="뽑은 별명 태그">
      {draws.map(draw => {
        const owned = inventory.find(item => item.id === draw.id);
        const tag = owned ?? draw;
        return <li key={tag.id} className={gradeClass(tag.grade)}>
          <small className="tag-draw-grade">{gradeName(tag.grade)}</small>
          <NickTag tag={tag} />
          {!owned ? <small>보유 안 함</small> : tag.equipped ? <strong>사용 중</strong>
            : <button type="button" className="secondary-button" aria-label={`${gradeName(tag.grade)} ${tag.text} 달기`}
                disabled={busy} onClick={() => onWear(tag.id)}>달기</button>}
        </li>;
      })}
    </ul>
    {error ? <WearError reason={error} />
      : <p>뽑은 별명은 인벤토리에 보관돼요.</p>}
    <button type="button" className="primary-button" autoFocus onClick={onClose}>확인</button>
  </ResultDialog>;
}

/** One tag of the inventory: wear it, evolve it or throw it away. */
function TagSheet({ tag, name, materials, spare, busy, error, onWear, onEvolve, onDiscard, onClose }: {
  tag: NicknameTag; name: string; materials: number; busy: boolean; error: string;
  /** A copy that is not worn, so it may be thrown away. */
  spare: boolean;
  onWear: (wear: boolean) => void; onEvolve: () => void; onDiscard: () => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => openSheet(dialog.current!), []);
  const top = !nextTagGrade(tag.grade);
  return <dialog className="color-picker-dialog tag-draw-dialog" ref={dialog} aria-labelledby="tag-sheet-title"
    onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className={`tag-draw-sheet ${gradeClass(tag.grade)}`}>
      <h2 id="tag-sheet-title" className="sr-only">{gradeLabel(tag.grade)} {tag.text}</h2>
      <small className="tag-draw-grade">{gradeLabel(tag.grade)}</small>
      <div className="tag-draw-card"><NickTag tag={tag} /><strong>{name}</strong></div>
      <p className="tag-note">{isPrize(tag) ? "올림픽에서만 받을 수 있는 태그예요. 진화 재료로 쓰거나 버릴 수 없어요." : top ? "S등급은 가장 높은 등급이라 더 진화하지 않아요."
        : materials > 0 ? `같은 별명이 ${materials}개 더 있어요. 하나를 재료로 써서 ${gradeName(nextTagGrade(tag.grade)!)} 진화에 도전할 수 있어요.`
        : "같은 별명을 하나 더 뽑으면 진화에 도전할 수 있어요."}</p>
      {error && <p role="alert" className="form-message error">{error}</p>}
      <div className="tag-sheet-actions">
        <button type="button" className="primary-button" disabled={busy} onClick={() => onWear(!tag.equipped)}>{tag.equipped ? "별명 떼기" : "이 별명 달기"}</button>
        {isPrize(tag) ? <button type="button" className="secondary-button cancel-button" disabled={busy} onClick={onClose}>닫기</button> : <>
          <button type="button" className="secondary-button tag-evolve-button" disabled={busy || top || materials < 1} onClick={onEvolve}>진화 도전</button>
          <button type="button" className="secondary-button cancel-button" disabled={busy || !spare} title={spare ? undefined : "달고 있는 태그는 먼저 떼어 주세요"} onClick={onDiscard}>버리기</button>
        </>}
      </div>
    </div>
  </dialog>;
}

/** Pick the material and see the odds before an attempt. */
function EvolveSheet({ tag, materials, freeLeft, gold, onStart, onClose }: {
  tag: NicknameTag; materials: NicknameTag[]; freeLeft: number; gold: number; onStart: (material: NicknameTag, maxGold: number) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => openSheet(dialog.current!), []);
  const [materialId, setMaterialId] = useState(materials[0]?.id ?? "");
  const material = materials.find(entry => entry.id === materialId) ?? materials[0];
  const target = nextTagGrade(tag.grade)!;
  const chance = material ? evolutionChance(tag.grade, material.grade, TAG_EVOLUTION_RULES) : null;
  const cost = freeLeft > 0 ? 0 : TAG_EVOLUTION_RULES.price;
  const short = gold < cost;
  return <dialog className="color-picker-dialog tag-draw-dialog" ref={dialog} aria-labelledby="tag-evolve-title"
    onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="tag-draw-sheet tag-evolve-sheet">
      <h2 id="tag-evolve-title">별명 태그 진화</h2>
      <div className="tag-evolve-path" aria-label={`${gradeName(tag.grade)}에서 ${gradeName(target)}으로`}>
        <span><NickTag tag={tag} /><small>{gradeName(tag.grade)}</small></span>
        <i aria-hidden="true">→</i>
        <span><NickTag tag={{ grade: target, text: tag.text }} /><small>{gradeName(target)}</small></span>
      </div>
      <fieldset className="tag-evolve-materials">
        <legend>재료로 쓸 태그</legend>
        {materials.map(entry => {
          const odds = evolutionChance(tag.grade, entry.grade, TAG_EVOLUTION_RULES)!;
          return <label key={entry.id} className={entry.id === material?.id ? "on" : ""}>
            <input type="radio" name="tag-evolve-material" checked={entry.id === material?.id} onChange={() => setMaterialId(entry.id)} />
            <NickTag tag={entry} /><small>{gradeName(entry.grade)}</small><b>{odds.bonus > 0 ? `보너스 +${odds.bonus}%` : "보너스 없음"}</b>
          </label>;
        })}
      </fieldset>
      {chance && <p className="tag-evolve-chance">성공 확률 <strong>{chance.total}%</strong>{chance.bonus > 0 && <small> (기본 {chance.base}% + 등급 차이 {chance.bonus}%)</small>}</p>}
      <p className="tag-note">성공하면 {gradeName(target)}으로 올라가고 재료 태그는 사라져요. 실패하면 {TAG_EVOLUTION_RULES.loseOnFailPercent}% 확률로 재료 태그가 사라져요.</p>
      <p className="tag-evolve-cost">{freeLeft > 0 ? `오늘 무료 도전 ${freeLeft}회 남음` : `무료 도전을 모두 썼어요 · 1회 ${TAG_EVOLUTION_RULES.price}G`}</p>
      {short && <p className="form-message error" role="alert">골드가 부족해요.</p>}
      <div className="tag-draw-actions">
        <button type="button" className="secondary-button cancel-button" onClick={onClose}>취소</button>
        <button type="button" className="primary-button" disabled={!material || short} onClick={() => material && onStart(material, cost)}>
          {cost ? `진화 도전 · ${cost}G` : "진화 도전 · 무료"}
        </button>
      </div>
    </div>
  </dialog>;
}

/** While the attempt runs: the two tags swirl into the pot inside the spinning glow. It
 * cannot be dismissed; the result modal replaces it. */
function EvolvingOverlay({ tag }: { tag: NicknameTag }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => openSheet(dialog.current!), []);
  return <dialog ref={dialog} className="launch-dialog result-dialog tag-evolving" aria-label="별명 태그 진화 중" onCancel={event => event.preventDefault()}>
    <div className="tag-evolving-stage" aria-hidden="true">
      <span className="tag-evolving-ring" /><span className="tag-evolving-ring second" />
      {Array.from({ length: 6 }, (_, index) => <b key={index} style={{ "--i": index } as React.CSSProperties} />)}
      <img className="tag-evolving-art" src="/tags/evolve-working.webp" alt="" width="150" height="150" />
    </div>
    <div className="tag-evolving-chip"><NickTag tag={tag} /></div>
    <h2 role="status">진화 중…</h2>
    <p>두근두근, 별명 태그에 힘을 모으고 있어요.</p>
  </dialog>;
}

function EvolutionResult({ result, onClose }: { result: TagEvolution; onClose: () => void }) {
  const chip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!result.success) return;
    flipY(chip.current, { delay: 150 });
    confetti(chip.current, { n: 36, spread: 150 });
  }, [result.success]);
  return <ResultDialog label="별명 태그 진화 결과" className={`tag-evolve-result ${result.success ? "won" : "lost"} ${gradeClass(result.tag.grade)}`} onClose={onClose}>
    <img className="tag-evolve-result-art" src={`/tags/evolve-${result.success ? "success" : result.materialLost ? "lost" : "fail"}.webp`} alt="" width="150" height="150" />
    <h2 role="status">{result.success ? "진화 성공!" : "진화 실패…"}</h2>
    <div className="tag-draw-card" ref={chip}><NickTag tag={result.tag} /></div>
    <p>{result.success
      ? <><strong>{gradeName(result.fromGrade)} → {gradeName(result.toGrade)}</strong><br />재료 태그는 힘을 다하고 사라졌어요.</>
      : result.materialLost ? <><strong>재료 태그가 사라졌어요</strong><br />「{result.text}」 {gradeName(result.materialGrade)} 태그를 잃었어요. 진화하려던 태그는 그대로예요.</>
      : <><strong>재료 태그는 무사해요</strong><br />두 태그 모두 그대로예요. 다시 도전해 볼 수 있어요.</>}</p>
    <small className="result-dialog-eyebrow">성공 확률 {result.chance}% · {result.cost ? `-${result.cost}G` : "무료 도전"}</small>
    <button type="button" className="primary-button" autoFocus onClick={onClose}>확인</button>
  </ResultDialog>;
}

export function NicknameTagShop({ username, displayName, onBack, inventory = false }: {
  username: string; displayName?: string; onBack: () => void;
  /** Open on the inventory (the route 내 정보 links to). */
  inventory?: boolean;
}) {
  const shop = useShop();
  // The bare nickname: the drawn tag stands in for the one worn now, so the preview must not show both.
  const name = honorific(useNameParts(username, displayName).name);
  const latest = useRef(shop);
  latest.current = shop;
  const shownGold = useCountUp(shop.gold);
  const [busy, setBusy] = useState(false);
  const [equipping, setEquipping] = useState(false);
  const [error, setError] = useState("");
  const [draws, setDraws] = useState<NicknameTag[]>([]);
  const result = draws.length === 1 ? draws[0] : null;
  const [openId, setOpenId] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState<NicknameTag | null>(null);
  const [evolveId, setEvolveId] = useState<string | null>(null);
  const [evolving, setEvolving] = useState<NicknameTag | null>(null);
  const [evolution, setEvolution] = useState<TagEvolution | null>(null);
  /** An attempt whose answer never arrived: the same request asks again. */
  const [unresolved, setUnresolved] = useState<{ input: TagEvolveInput; tag: NicknameTag } | null>(null);
  const [confirmSheet, ask] = usePurchaseConfirm();
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { void latest.current.refresh("tag").catch(() => {}); }, []);
  const tags = shop.tags;
  const list = tags?.tags ?? [];
  const pending = shop.pending?.kind === "tag" ? shop.pending.input : null;
  const drawsToday = tags?.drawsToday ?? 0;
  const left = NICKNAME_TAG_RULES.dailyLimit - drawsToday;
  const freeEvolves = Math.max(0, TAG_EVOLUTION_RULES.dailyFree - (tags?.evolvesToday ?? 0));
  /** Today's free draws and owned tickets are shown as one 뽑기권 count. */
  const tickets = ticketCount("tag", shop);
  const freeDraws = shop.free?.tag ?? 0;
  const canDraw = Boolean(tags) && shop.canPurchase && !shop.off.includes("tag") && !busy && !shop.loading && (!shop.pending || Boolean(pending))
    && (Boolean(pending) || (left > 0 && (tickets > 0 || shop.gold >= shopPrice("tag"))));
  const { quantity, controls, reset } = useTicketQuantity(tickets, pending, !canDraw, left);
  const kinds = useMemo(() => tagKinds(list), [list]);
  const evolvable = useMemo(() => evolvableTags(list), [list]);
  const [allKinds, toggleKinds] = useExpanded("tag-kinds");
  const [allEvolvable, toggleEvolvable] = useExpanded("tag-evolvable");
  const [chosenText, setChosenText] = useState("");
  const chosen = evolvable.find(entry => entry.tag.text === chosenText) ?? evolvable[0];
  const opened = list.find(tag => tag.id === openId) ?? null;
  const spare = opened && list.find(tag => tag.text === opened.text && tag.grade === opened.grade && !tag.equipped && !isPrize(tag));
  const evolveTarget = list.find(tag => tag.id === evolveId) ?? null;
  async function draw() {
    if (!canDraw) return;
    const maxGold = tickets > 0 ? 0 : shopPrice("tag");
    if (!pending && !(await ask({
      title: quantity > 1 ? `별명 태그 ${quantity}개를 뽑을까요?` : "별명 태그를 뽑을까요?",
      cost: maxGold === 0 ? `뽑기권 ${quantity}장` : `골드 ${maxGold.toLocaleString("ko-KR")}G`,
      detail: quantity > 1 ? (quantity === left ? "오늘 남은 뽑기 횟수를 모두 써요." : `뽑고 나면 오늘 ${left - quantity}회 더 뽑을 수 있어요.`)
        : `오늘 ${drawsToday + 1}/${NICKNAME_TAG_RULES.dailyLimit}번째 뽑기예요.`,
      confirmLabel: "뽑기",
    }))) return;
    setBusy(true);
    setError("");
    try {
      // Preserve the confirmed cost even if another tab spends the last ticket.
      const payment = quantity > 1 ? { quantity, ticketOnly: true }
        : freeDraws > 0 ? { free: true } : tickets > 0 ? { ticketOnly: true } : {};
      const next = await shop.drawTag(pending ?? { requestId: crypto.randomUUID(), maxGold, ...payment });
      reset();
      if (next.draw) setDraws(next.draws ?? [next.draw]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "별명 태그를 뽑지 못했어요. 같은 버튼으로 다시 확인해 주세요.");
      if (mounted.current && refusedByServer(cause, pending !== null)) void latest.current.refresh("tag").catch(() => {});
    } finally { setBusy(false); }
  }
  function askDiscard(tag: NicknameTag | null | undefined) {
    if (!tag || tag.equipped || isPrize(tag)) return;
    setError("");
    setDiscarding(tag);
  }
  function cancelDiscard() {
    if (equipping) return;
    setError("");
    setDiscarding(null);
  }
  async function discard() {
    if (!discarding || equipping) return;
    setEquipping(true);
    setError("");
    try {
      await shop.discardTag(discarding.id);
      setDiscarding(null);
      setOpenId(null);
      setDraws([]);
      toast("별명 태그를 버렸어요");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "별명 태그를 버리지 못했어요.");
    } finally { setEquipping(false); }
  }
  async function wear(tagId: string | null): Promise<boolean> {
    setEquipping(true);
    setError("");
    try {
      await shop.equipTag(tagId);
      toast(tagId ? "별명 태그를 달았어요" : "별명 태그를 뗐어요");
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "별명 태그를 바꾸지 못했어요.");
      return false;
    } finally { setEquipping(false); }
  }
  async function evolve(input: TagEvolveInput, tag: NicknameTag) {
    setEvolveId(null);
    setOpenId(null);
    setError("");
    setEvolving(tag);
    // The animation always plays out, however fast the answer comes back.
    const wait = new Promise(resolve => window.setTimeout(resolve, reduced() ? 600 : 2600));
    try {
      const [next] = await Promise.all([shop.evolveTag(input), wait]);
      if (!mounted.current) return;
      setUnresolved(null);
      setEvolving(null);
      if (next.evolution) setEvolution(next.evolution);
    } catch (cause) {
      await wait;
      if (!mounted.current) return;
      setEvolving(null);
      // A refusal spent nothing; anything else may have gone through, so the same request can ask again.
      const rejected = refusedByServer(cause);
      setUnresolved(rejected ? null : { input, tag });
      setError(cause instanceof Error ? cause.message : "진화 결과를 확인하지 못했어요.");
      if (rejected) void latest.current.refresh("tag").catch(() => {});
    }
  }
  const [view, setView] = useState<"draw" | "inventory">(inventory ? "inventory" : "draw");
  const hasAction = view === "draw" ? canDraw : !!(tags?.equipped || chosen);
  const message = error || shop.error;
  const drawNote = pending || !shop.canPurchase || !tags ? null
    : left <= 0 ? "오늘은 모두 뽑았어요. 내일 다시 뽑을 수 있어요."
    : tickets > 0 ? `보유 ${tickets}장${freeDraws > 0 ? ` · 오늘 무료 ${freeDraws}장` : ""}`
    : shop.gold < shopPrice("tag") ? "뽑기권과 골드가 부족해요" : "뽑기권을 다 써서 골드로 뽑아요";
  return <div className="tag-shop page" data-tone="lavender">
    <Toolbar title="별명 태그" onBack={onBack} gold={shownGold}
      desktopInfo={view === "inventory" ? ["모은 태그를 관리해요", "인벤토리"] : undefined} />
    <div className={`page-body game-columns tag-${view}`}>
      <div className="game-panel">
        <Segmented label="별명 태그 화면" panelId="tag-shop-panel" options={[{ value: "draw", label: "뽑기" }, { value: "inventory", label: `인벤토리 ${list.length}` }]} value={view}
          onChange={next => { setView(next); setError(""); }} />
        <div className="game-panel" {...segmentPanel("tag-shop-panel", view)} tabIndex={hasAction ? undefined : 0}>
        {view === "draw" ?
          <section className="card tab-card tag-shop-hero" aria-labelledby="tag-preview">
            <span className="tab-chip lavender" id="tag-preview">{tags?.equipped ? "지금 내 이름" : "착용 예시"}</span>
            <Character username={username} />
            <div className="tag-name"><NickTag tag={tags?.equipped ?? { grade: "S", text: SAMPLES.S }} /><strong>{name}</strong></div>
            <p>뽑은 태그를 달면 앱 어디서든 이름 앞에 보여요.</p>
          </section>
        : <>
          <section className="card tab-card stack-card" aria-label="지금 내 이름">
            <div className="tab-card-head"><h2>지금 내 이름</h2></div>
            <div className="tag-name tag-inventory-preview">{tags?.equipped ? <NickTag tag={tags.equipped} /> : <span className="tag-inventory-none">별명 없음</span>}<strong>{name}</strong></div>
            <button type="button" className="secondary-button cancel-button tag-untag" disabled={equipping || !tags?.equipped} onClick={() => void wear(null)}>별명 떼기</button>
          </section>
          <section className="card tab-card stack-card" aria-label="별명 태그 진화">
            <div className="tab-card-head"><h2>{chosen ? "진화할 수 있어요" : "별명 태그 진화"}</h2>
              <span className={`tab-chip ${freeEvolves ? "mint" : "grey"}`}>{freeEvolves ? `무료 ${freeEvolves}번 남음` : "무료를 다 썼어요"}</span></div>
            {chosen && <>
              <ul className="tag-evolvable" id="tag-evolvable">{(allEvolvable ? evolvable : evolvable.slice(0, SHOWN_EVOLVABLE)).map(({ tag, materials }) => {
                const target = nextTagGrade(tag.grade)!, only = evolvable.length === 1;
                const plate = <><NickTag tag={tag} /><b>{materials.length + 1}개</b><Chevron direction="right" size={16} width={3.2} /><NickTag tag={{ grade: target, text: tag.text }} />
                  <strong>{evolutionChance(tag.grade, materials[0]!.grade, TAG_EVOLUTION_RULES)!.total}%</strong></>;
                return <li key={tag.text}>{only ? <div className="tag-evolvable-plate">{plate}</div>
                  : <button type="button" className="tag-evolvable-plate" aria-pressed={tag.text === chosen.tag.text} onClick={() => setChosenText(tag.text)}>{plate}</button>}</li>;
              })}</ul>
              {evolvable.length > SHOWN_EVOLVABLE && <ExpandButton label={`${evolvable.length - SHOWN_EVOLVABLE}개 더 보기`} open={allEvolvable} controls="tag-evolvable" onClick={toggleEvolvable} />}
              <button type="button" className="secondary-button" disabled={equipping} onClick={() => setEvolveId(chosen.tag.id)}>진화 도전하기</button>
            </>}
            <p className="tag-note">같은 별명 두 개 중 하나를 재료로 써요. 무료를 다 쓰면 1번에 {TAG_EVOLUTION_RULES.price}G예요.</p>
          </section>
        </>}
        {!shop.canPurchase && !shop.loading && <p className="page-note">운영자 계정은 별명 태그를 뽑지 않아요.</p>}
        {view === "draw" && shop.off.includes("tag") && <p className="page-note" role="status">{shop.closedText("tag")}</p>}
        {message && !draws.length && !opened && !discarding && <p className="form-message error" role="alert">{message}</p>}
        {unresolved && !evolving && <button type="button" className="text-button" onClick={() => void evolve(unresolved.input, unresolved.tag)}>진화 결과 다시 확인</button>}
        </div>
      </div>
      <div className="game-panel">
        {view === "draw" ? <>
          <BottomBar desktopInline label="별명 태그 뽑기" above={controls} note={drawNote}>
            <button type="button" className="primary-button" disabled={!canDraw} onClick={() => void draw()}
              aria-label={!busy && !pending && tickets > 0 ? `뽑기 · 뽑기권 ${quantity}장 (보유 ${tickets}장)` : undefined}>
              {busy ? "뽑는 중…" : pending ? "뽑기 결과 다시 확인" : tickets > 0 ? `뽑기 · 뽑기권 ${quantity}장` : `뽑기 · ${shopPrice("tag").toLocaleString("ko-KR")}G`}
            </button>
          </BottomBar>
          <section className="card tab-card" aria-label="등급별 확률">
            <div className="tab-card-head"><h2>나올 확률</h2><span>오늘 {drawsToday} / {NICKNAME_TAG_RULES.dailyLimit}번</span></div>
            <ul className="tag-shop-odds">{TAG_GRADES.map(rule => <li key={rule.grade}>
              <NickTag tag={{ grade: rule.grade, text: SAMPLES[rule.grade] }} /><span>{gradeLabel(rule.grade)}</span><strong>{tagChance(rule.grade)}%</strong>
            </li>)}</ul>
            {limitText("tag") && <p className="tag-note">{limitText("tag")}</p>}
          </section>
        </> : <>
          <section className="card tab-card stack-card" aria-label="모은 태그">
            <div className="tab-card-head"><h2>모은 태그</h2>{tags && <span>{list.length}개</span>}</div>
            {!tags ? <p className="list-empty" role="status">인벤토리를 불러오는 중…</p> : !list.length ? <p className="list-empty">아직 모은 별명 태그가 없어요.<br />뽑기에서 첫 별명 태그를 뽑아 보세요.</p>
              : <ul className="tag-collection" id="tag-kinds">{(allKinds ? kinds : kinds.slice(0, SHOWN_KINDS)).map(({ key, tags: copies, worn, text, grade }) => {
                const tag = copies[0]!;
                return <li key={key} className={worn ? "worn" : undefined} data-count={copies.length}>
                  <button type="button" className="tag-item" aria-pressed={worn} disabled={equipping} data-tag-id={tag.id}
                    aria-label={`${gradeLabel(grade)} ${text} ${copies.length}개${worn ? " · 달고 있음" : ""}`} onClick={() => void wear(worn ? null : tag.id)}>
                    <NickTag tag={tag} /><span aria-hidden="true">{worn ? "달았어요" : `${copies.length}개`}</span>
                  </button>
                  <button type="button" className="tag-more" aria-label={`${gradeName(grade)} ${text} 진화하거나 버리기`} disabled={equipping} onClick={() => { setError(""); setOpenId(tag.id); }}><i aria-hidden="true" /></button>
                </li>;
              })}</ul>}
            {kinds.length > SHOWN_KINDS && <ExpandButton label={`${kinds.length - SHOWN_KINDS}개 더 보기`} open={allKinds} controls="tag-kinds" onClick={toggleKinds} />}
          </section>
          <section className="card setting-list"><InfoRow label="진화 확률 보기" title="별명 태그 진화" value={`C등급은 ${TAG_EVOLUTION_RULES.chance.B}%`}>
            <dl className="rule-table">
              <div><dt>C등급에서 B등급으로</dt><dd>{TAG_EVOLUTION_RULES.chance.B}%</dd></div>
              <div><dt>B등급에서 A등급으로</dt><dd>{TAG_EVOLUTION_RULES.chance.A}%</dd></div>
              <div><dt>A등급에서 S등급으로</dt><dd>{TAG_EVOLUTION_RULES.chance.S}%</dd></div>
            </dl>
            <ul className="rule-list">
              <li>재료 태그와 등급이 1단계 다르면 +{TAG_EVOLUTION_RULES.bonusPerStep}%, 2단계 넘게 다르면 +{TAG_EVOLUTION_RULES.bonusPerStep * TAG_EVOLUTION_RULES.maxBonusSteps}% 보너스가 붙어요.</li>
              <li>성공하면 재료 태그는 사라져요. 실패하면 {TAG_EVOLUTION_RULES.loseOnFailPercent}% 확률로 사라져요.</li>
              <li>S등급은 더 진화하지 않아요.</li>
            </ul>
          </InfoRow></section>
        </>}
      </div>
    </div>
    {result && <DrawResult tag={result} name={name} drawsToday={drawsToday} busy={equipping} error={discarding ? "" : error}
      duplicate={list.some(tag => tag.id !== result.id && tag.text === result.text)}
      onEquip={() => void wear(result.id).then(done => { if (done) setDraws([{ ...result, equipped: true }]); })} onDiscard={() => askDiscard(result)} onClose={() => setDraws([])} />}
    {draws.length > 1 && <BatchDrawResult draws={draws} inventory={list} drawsToday={drawsToday} busy={equipping} error={error}
      onWear={id => void wear(id)} onClose={() => setDraws([])} />}
    {opened && !evolveTarget && <TagSheet tag={opened} name={name} materials={materialsFor(opened, list).length} spare={Boolean(spare)} busy={equipping} error={discarding ? "" : error}
      onWear={wearIt => void wear(wearIt ? opened.id : null).then(done => { if (done) setOpenId(null); })}
      onEvolve={() => setEvolveId(opened.id)}
      onDiscard={() => askDiscard(spare)} onClose={() => setOpenId(null)} />}
    {discarding && <ResultDialog label="별명 태그 버리기" onClose={cancelDiscard}>
      <h2>이 태그를 버릴까요?</h2>
      <p><strong>{gradeName(discarding.grade)} · {discarding.text}</strong><br />태그 1개를 버리면 되돌릴 수 없어요.</p>
      {error && <p className="form-message error" role="alert">{error}</p>}
      <div className="sheet-actions">
        <button type="button" className="secondary-button cancel-button" disabled={equipping} onClick={cancelDiscard}>취소</button>
        <button type="button" className="primary-button" disabled={equipping} onClick={() => void discard()}>{equipping ? "처리 중…" : "태그 버리기"}</button>
      </div>
    </ResultDialog>}
    {evolveTarget && <EvolveSheet tag={evolveTarget} materials={materialsFor(evolveTarget, list)} freeLeft={freeEvolves} gold={shop.gold}
      onStart={(material, maxGold) => void evolve({ requestId: crypto.randomUUID(), tagId: evolveTarget.id, materialId: material.id, maxGold }, evolveTarget)} onClose={() => setEvolveId(null)} />}
    {evolving && <EvolvingOverlay tag={evolving} />}
    {evolution && !evolving && <EvolutionResult result={evolution} onClose={() => setEvolution(null)} />}
    {confirmSheet}
  </div>;
}
