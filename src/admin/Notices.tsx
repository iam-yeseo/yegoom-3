import { useEffect, useState } from "react";
import type { AdminState } from "../../shared/admin";
import type { ReportedPhoto } from "../../shared/myroom";
import { noticeDateText } from "../../shared/notices";
import { POST_RULES, type OpsPost } from "../../shared/posts";
import { HIDDEN_LISTED_DAYS, REPORT_KINDS, type Report, type ReportAction } from "../../shared/reports";
import { formatRecent } from "../format";
import { toast } from "../motion";
import { photoOf, usePicture } from "../myroom/picture";
import { Card, Chip, Icon, MomentPick, Row, Seg, Switch, Window } from "./controls";
import type { OpsClient } from "./client";
import { explain, kstDay, momentText } from "./dates";

const reasons = { privacy: "개인정보", upsetting: "보기 불편함", other: "다른 문제" };
type When = "now" | "change" | "date";
export interface PostDraft { id: string; title: string; summary: string; lines: string[]; when: When; at: number; pinned: boolean; push: boolean; /** Already up: only its words and its place may change. */ up?: boolean; told?: boolean }
const HOUR = 3_600_000;
export const emptyPost = (): PostDraft => ({ id: `post-${crypto.randomUUID()}`, title: "", summary: "", lines: ["", ""], when: "now", at: Math.ceil((Date.now() + HOUR) / HOUR) * HOUR, pinned: false, push: false });

/** 공지 for everybody, and what players have told the operators about. The draft stays while the operator looks at other screens. */
export interface ReportProps { owner: string; client: OpsClient; photos: ReportedPhoto[] | null; onPhotos: (photos: ReportedPhoto[]) => void; reports: Report[] | null; onReports: (reports: Report[]) => void }
export function Notices({ client, state, draft, onDraft, ...told }: ReportProps & { state: AdminState; draft: PostDraft; onDraft: (draft: PostDraft) => void }) {
  const [posts, setPosts] = useState<OpsPost[] | null>(null), [asking, setAsking] = useState<"send" | "remove" | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""), [failed, setFailed] = useState("");
  useEffect(() => { let active = true; client.posts().then(list => { if (active) setPosts(list); }, cause => { if (active) { setPosts([]); setFailed(explain(cause)); } }); return () => { active = false; }; }, [client]);
  const now = Date.now(), planned = state.planned.map(plan => Date.parse(plan.at)).filter(at => at > now).sort((a, b) => a - b)[0];
  const put = (next: Partial<PostDraft>) => { setError(""); onDraft({ ...draft, ...next }); };
  const at = draft.when === "now" || draft.up ? null : draft.when === "change" ? planned ?? null : draft.at, lines = draft.lines.map(line => line.trim()).filter(Boolean);
  const existing = posts?.some(post => post.id === draft.id), late = draft.when === "date" && !draft.up && draft.at <= now;
  const ready = !!draft.title.trim() && !!draft.summary.trim() && !late;
  async function run(action: () => Promise<OpsPost[]>, done: string) {
    setBusy(true); setError("");
    try { setPosts(await action()); onDraft(emptyPost()); setAsking(null); toast(done); } catch (cause) { setError(explain(cause)); } finally { setBusy(false); }
  }
  const save = () => void run(() => client.savePost({ id: draft.id, title: draft.title, summary: draft.summary, lines, pinned: draft.pinned, push: draft.push, at: at === null ? null : new Date(at).toISOString() }), draft.up ? "공지를 고쳤어요." : at ? "공지를 예약했어요." : "공지를 올렸어요.");
  const edit = (post: OpsPost) => { const up = post.at <= now; setError(""); onDraft({ id: post.id, title: post.title, summary: post.summary, lines: post.lines.length ? [...post.lines] : [""], when: up ? "now" : "date", at: post.at, pinned: post.pinned, push: post.push, up, told: up && post.push }); };
  const line = (index: number, value: string | null) => put({ lines: value === null ? draft.lines.filter((_, i) => i !== index) : draft.lines.map((old, i) => i === index ? value : old) });
  const action = draft.up ? "고친 공지 올리기" : at ? "공지 예약하기" : "공지 올리기";
  return <>
    <div className="ops-columns rest">
      <Card title={existing ? "공지 고치기" : "공지 쓰기"} right={existing ? <button type="button" className="ops-text-button" onClick={() => { setError(""); onDraft(emptyPost()); }}>새로 쓰기</button> : undefined}>
        <div className="ops-form">
          <label className="ops-label">제목<input value={draft.title} maxLength={POST_RULES.titleMax} disabled={busy} placeholder="예: 스피또가 250G로 내려갔어요" onChange={event => put({ title: event.target.value })} /></label>
          <label className="ops-label">한 줄 요약<input value={draft.summary} maxLength={POST_RULES.summaryMax} disabled={busy} placeholder="목록과 알림에 함께 보여요" onChange={event => put({ summary: event.target.value })} /></label>
          <div><span className="ops-label">바뀐 점 <small>없어도 괜찮아요</small></span>
            {draft.lines.map((text, index) => <div className="ops-line-edit" key={index}><input aria-label={`바뀐 점 ${index + 1}`} value={text} maxLength={POST_RULES.lineMax} disabled={busy} onChange={event => line(index, event.target.value)} />
              {draft.lines.length > 1 && <button type="button" className="ops-round" aria-label={`바뀐 점 ${index + 1} 지우기`} disabled={busy} onClick={() => line(index, null)}><Icon name="close" size={18} width={2.4} /></button>}</div>)}
            {draft.lines.length < POST_RULES.lines && <button type="button" className="ops-button soft small wide" disabled={busy} onClick={() => put({ lines: [...draft.lines, ""] })}><Icon name="plus" size={16} width={2.6} />한 줄 더하기</button>}</div>
        </div>
        {draft.up ? <Row label="올린 때"><span className="ops-said">{momentText(draft.at)}</span></Row>
          : <Row label="올리는 시각" desc={draft.when === "change" && planned ? `${momentText(planned)}에 설정과 함께 바뀌어요` : undefined} stack><Seg full label="올리는 시각" value={draft.when} options={planned ? [["now", "지금"], ["change", "설정이 바뀔 때"], ["date", "날짜 고르기"]] : [["now", "지금"], ["date", "날짜 고르기"]]} disabled={busy} onChange={when => put({ when })} />
            {draft.when === "date" && <MomentPick value={draft.at} label="올리는 때" onChange={value => put({ at: value })} />}{late && <p className="ops-note">지금보다 뒤를 골라 주세요.</p>}</Row>}
        <Row label="알림도 보내기" desc={draft.told ? "이미 보냈어요. 고쳐도 다시 보내지 않아요" : "모두의 알림에 뜨고, 알림을 켠 휴대폰으로도 가요"}><Switch on={draft.push} label="알림도 보내기" disabled={busy || draft.told} onChange={push => put({ push })} /></Row>
        <Row label="맨 위에 고정"><Switch on={draft.pinned} label="맨 위에 고정" disabled={busy} onChange={pinned => put({ pinned })} /></Row>
        {error && !asking && <p className="ops-error" role="alert">{error}</p>}
        <div className="ops-pair"><button type="button" className="ops-button main" disabled={busy || !ready} onClick={() => { setError(""); setAsking("send"); }}>{action}</button>
          {existing && <button type="button" className="ops-button warn fixed" disabled={busy} onClick={() => { setError(""); setAsking("remove"); }}>지우기</button>}</div>
      </Card>
      <div className="ops-stack">
        <Card title="미리 보기"><Letter draft={draft} at={at ?? (draft.up ? draft.at : now)} lines={lines} /></Card>
        <Card title="지난 공지와 예약" desc="이 화면에서 쓴 공지만 보여요. 업데이트 소식은 따로 올라가요.">
          {failed && <p className="ops-error" role="alert">{failed}</p>}
          {!posts ? <p className="ops-note" role="status">불러오는 중이에요.</p> : !posts.length ? !failed && <p className="ops-note">아직 쓴 공지가 없어요.</p>
            : posts.map(post => <button type="button" className="ops-link-row" key={post.id} aria-current={post.id === draft.id || undefined} onClick={() => edit(post)}><span><strong>{post.title}</strong><small>{momentText(post.at)}, {post.by}</small></span>
              <Chip tone={post.at > now ? "board" : post.pinned ? "tomorrow" : "now"}>{post.at > now ? "예약" : post.pinned ? "고정" : "올라감"}</Chip></button>)}
        </Card>
      </div>
    </div>
    <Reports client={client} {...told} />
    {asking === "send" && <Window title={draft.up ? "이렇게 고칠까요?" : at ? "이 공지를 예약할까요?" : "이 공지를 올릴까요?"} busy={busy} onClose={() => setAsking(null)}>
      <Letter draft={draft} at={at ?? (draft.up ? draft.at : now)} lines={lines} />
      <p className="ops-note">{at ? `${momentText(at)}에 올라가요.` : draft.up ? "바뀐 글이 바로 보여요." : "모두에게 바로 보여요."}{draft.push && !draft.told ? " 알림은 보낸 뒤에 되돌릴 수 없어요." : ""}</p>{error && <p className="ops-error" role="alert">{error}</p>}
      <div className="ops-pair"><button type="button" className="ops-button soft" disabled={busy} onClick={() => setAsking(null)}>더 고치기</button><button type="button" className="ops-button main" disabled={busy} onClick={save}>{busy ? "올리는 중…" : at ? "예약하기" : "올리기"}</button></div>
    </Window>}
    {asking === "remove" && <Window title="이 공지를 지울까요?" busy={busy} onClose={() => setAsking(null)}>
      <p className="ops-note">공지 목록에서 바로 사라져요. 이미 보낸 알림은 그대로 남아요.</p>{error && <p className="ops-error" role="alert">{error}</p>}
      <div className="ops-pair"><button type="button" className="ops-button soft" disabled={busy} onClick={() => setAsking(null)}>그만두기</button><button type="button" className="ops-button main" disabled={busy} onClick={() => void run(() => client.removePost(draft.id), "공지를 지웠어요.")}>{busy ? "지우는 중…" : "지우기"}</button></div>
    </Window>}
  </>;
}
const Letter = ({ draft, at, lines }: { draft: PostDraft; at: number; lines: string[] }) => <div className="ops-letter ops-post"><small>{noticeDateText(kstDay(at))}</small><strong>{draft.title.trim() || "제목"}</strong><p>{draft.summary.trim() || "한 줄 요약"}</p>{lines.length > 0 && <ul>{lines.map((line, index) => <li key={index}>{line}</li>)}</ul>}</div>;

/** What players have told about. Who told is never shown. */
function Reports({ owner, client, photos, onPhotos, reports, onReports }: ReportProps) {
  const [asking, setAsking] = useState<{ title: string; text: string; action: string; run: () => void } | null>(null), [busy, setBusy] = useState(false), [trouble, setTrouble] = useState("");
  async function settle(action: () => Promise<void>) {
    setBusy(true); setTrouble("");
    try { await action(); setAsking(null); } catch (cause) { setTrouble(explain(cause)); } finally { setBusy(false); }
  }
  const photo = (id: string, remove: boolean) => void settle(async () => onPhotos(await client.settlePhoto(id, remove)));
  const report = ({ kind, id }: Report, action: ReportAction) => void settle(async () => onReports(await client.settleReport(kind, id, action)));
  const open = reports?.filter(item => item.hiddenAt === null) ?? [], hidden = reports?.filter(item => item.hiddenAt !== null) ?? [], left = (photos?.length ?? 0) + open.length;
  const when = (at: number) => formatRecent(new Date(at).toISOString());
  return <>
    <div className="ops-columns rest">
      <Card title="신고" right={left ? <Chip tone="coral">{left}건 남음</Chip> : undefined} desc="마이룸 사진, 방명록 글, 수다방 메시지 가운데 누가 알린 것만 보여요. 알린 사람의 이름은 보여 주지 않아요.">
        {photos === null || reports === null ? <p className="ops-note" role="status">불러오는 중이에요.</p> : !left ? <p className="ops-note">확인할 신고가 없어요.</p>
          : <ul className="ops-photos">{photos.map(item => <li key={item.id}><Reported photo={item} owner={owner} /><div><strong>{item.name}의 마이룸 사진</strong><small>{item.people}명이 알림 · {when(item.firstAt)}</small>
            <p>{item.reasons.map(reason => <Chip key={reason}>{reasons[reason]}</Chip>)}</p>
            <div className="ops-pair"><button type="button" className="ops-button soft small" disabled={busy} onClick={() => photo(item.id, false)}>그대로 두기</button>
              <button type="button" className="ops-button warn small" disabled={busy} onClick={() => { setTrouble(""); setAsking({ title: "이 사진만 내릴까요?", text: `${item.name}의 방은 계속 구경할 수 있고, 액자에는 기본 그림이 걸려요. ${item.name} 님에게 알림이 가요.`, action: "사진 내리기", run: () => photo(item.id, true) }); }}>사진 내리기</button></div></div></li>)}
            {open.map(item => <li key={`${item.kind}-${item.id}`}><div><strong>{item.name}의 {item.kind === "chat" ? "수다방 메시지" : "방명록 글"}</strong><small>{item.people}명이 알림 · {when(item.firstAt)}</small>
              <Words item={item} /><p>{item.reasons.map(reason => <Chip key={reason}>{reasons[reason]}</Chip>)}</p>
              <div className="ops-pair"><button type="button" className="ops-button soft small" disabled={busy} onClick={() => report(item, "keep")}>그대로 두기</button><button type="button" className="ops-button warn small" disabled={busy} onClick={() => report(item, "hide")}>가리기</button></div></div></li>)}</ul>}
        {trouble && !asking && <p className="ops-error" role="alert">{trouble}</p>}
      </Card>
      {hidden.length > 0 && <Card title="가린 글" desc={`최근 ${HIDDEN_LISTED_DAYS}일 동안 가린 것이에요. 다시 보이게 할 수 있어요.`}>
        <ul className="ops-rows">{hidden.map(item => <li key={`${item.kind}-${item.id}`}><div><strong>{item.text ?? "사진"}</strong><small>{item.name}, {REPORT_KINDS[item.kind]}, {when(item.hiddenAt!)} 가림</small></div>
          <button type="button" className="ops-button soft small" disabled={busy} onClick={() => report(item, "show")}>다시 보이기</button></li>)}</ul></Card>}
    </div>
    {asking && <Window title={asking.title} busy={busy} onClose={() => setAsking(null)}>
      <p className="ops-note">{asking.text}</p>{trouble && <p className="ops-error" role="alert">{trouble}</p>}
      <div className="ops-pair"><button type="button" className="ops-button soft" disabled={busy} onClick={() => setAsking(null)}>그만두기</button><button type="button" className="ops-button main" disabled={busy} onClick={asking.run}>{busy ? "내리는 중…" : asking.action}</button></div>
    </Window>}
  </>;
}
/** The words as they were written, or the photo while it is still there. */
function Words({ item }: { item: Report }) {
  const [gone, setGone] = useState(false);
  if (!item.photo) return <p className="ops-words">{item.text}</p>;
  return gone ? <p className="ops-words">사진은 이미 사라졌어요.</p> : <span className="ops-photo"><img src={`/api/chat/${item.id}/photo`} alt={`${item.name} 님이 수다방에 보낸 사진`} onError={() => setGone(true)} /></span>;
}
function Reported({ photo, owner }: { photo: ReportedPhoto; owner: string }) {
  const [find] = useState(() => (id: string) => photoOf(owner, id, "")), picture = usePicture(photo.id, find);
  return <span className="ops-photo">{picture && <img src={picture.image} alt={`${photo.name} 님이 액자에 건 사진`} />}</span>;
}
