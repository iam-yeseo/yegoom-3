import { useEffect, useState } from "react";
import type { ReportedPhoto } from "../../shared/myroom";
import { NOTIFICATION_RULES } from "../../shared/notifications";
import { formatRecent } from "../format";
import { photoOf, usePicture } from "../myroom/picture";
import { Card, Chip, Window } from "./controls";
import type { OpsClient } from "./client";
import { explain } from "./dates";

const reasons = { privacy: "얼굴이나 개인정보", upsetting: "보기 불편함", other: "다른 문제" };
/** Writing to everybody, and the photos players have told the operators about. */
export function Notices({ owner, client, photos, onPhotos }: { owner: string; client: OpsClient; photos: ReportedPhoto[] | null; onPhotos: (photos: ReportedPhoto[]) => void }) {
  const [title, setTitle] = useState(""), [body, setBody] = useState(""), [asking, setAsking] = useState(false), [sent, setSent] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [removing, setRemoving] = useState<ReportedPhoto | null>(null), [trouble, setTrouble] = useState("");
  async function send() {
    setBusy(true); setError("");
    try { await client.sendNotice({ title: title.trim(), body: body.trim() }); setSent(title.trim()); setTitle(""); setBody(""); setAsking(false); }
    catch (cause) { setError(explain(cause)); } finally { setBusy(false); }
  }
  async function settle(photo: ReportedPhoto, remove: boolean) {
    setBusy(true); setTrouble("");
    try { onPhotos(await client.settlePhoto(photo.id, remove)); setRemoving(null); }
    catch (cause) { setTrouble(explain(cause)); } finally { setBusy(false); }
  }
  useEffect(() => { if (title || body) setSent(""); }, [title, body]);
  return <div className="ops-columns">
    <Card title="공지 보내기" desc="모든 플레이어의 알림으로 가요. 접속 중인 사람에게는 바로 떠요.">
      <div className="ops-form">
        <label className="ops-label">제목 <input value={title} maxLength={NOTIFICATION_RULES.titleMax} disabled={busy} placeholder="예: 토요일은 쉬어요" onChange={event => setTitle(event.target.value)} /></label>
        <label className="ops-label">내용 <small>없어도 괜찮아요</small><textarea value={body} rows={5} maxLength={NOTIFICATION_RULES.bodyMax} disabled={busy} placeholder="자세한 내용을 적어요." onChange={event => setBody(event.target.value)} /></label>
        {sent && <p className="ops-done" role="status">‘{sent}’ 공지를 보냈어요.</p>}
        <button type="button" className="ops-button main" disabled={busy || !title.trim()} onClick={() => { setError(""); setAsking(true); }}>모두에게 보내기</button>
      </div>
    </Card>
    <Card title="알린 사진" right={photos?.length ? <Chip tone="coral">{photos.length}장</Chip> : undefined} desc="마이룸 액자에 걸린 사진 가운데 누가 알린 것만 보여요. 알린 사람의 이름은 보여 주지 않아요.">
      {photos === null ? <p className="ops-note" role="status">불러오는 중이에요.</p> : !photos.length ? <p className="ops-note">확인할 사진이 없어요.</p>
        : <ul className="ops-photos">{photos.map(photo => <li key={photo.id}><Reported photo={photo} owner={owner} /><div><strong>{photo.name}의 방</strong><small>{photo.people}명이 알림 · {formatRecent(new Date(photo.firstAt).toISOString())}</small>
          <p>{photo.reasons.map(reason => <Chip key={reason}>{reasons[reason]}</Chip>)}</p>
          <div className="ops-pair"><button type="button" className="ops-button soft small" disabled={busy} onClick={() => void settle(photo, false)}>그대로 두기</button><button type="button" className="ops-button soft small" disabled={busy} onClick={() => setRemoving(photo)}>사진 내리기</button></div></div></li>)}</ul>}
      {trouble && <p className="ops-error" role="alert">{trouble}</p>}
    </Card>
    {asking && <Window title="모두에게 보낼까요?" busy={busy} onClose={() => setAsking(false)}>
      <div className="ops-letter"><strong>{title.trim()}</strong>{body.trim() && <p>{body.trim()}</p>}</div>
      <p className="ops-note">보낸 공지는 되돌릴 수 없어요.</p>{error && <p className="ops-error" role="alert">{error}</p>}
      <div className="ops-pair"><button type="button" className="ops-button soft" disabled={busy} onClick={() => setAsking(false)}>더 고치기</button><button type="button" className="ops-button main" disabled={busy} onClick={() => void send()}>{busy ? "보내는 중…" : "보내기"}</button></div>
    </Window>}
    {removing && <Window title="이 사진만 내릴까요?" busy={busy} onClose={() => setRemoving(null)}>
      <p className="ops-note">{removing.name}의 방은 계속 구경할 수 있고, 액자에는 기본 그림이 걸려요. {removing.name} 님에게 알림이 가요.</p>{trouble && <p className="ops-error" role="alert">{trouble}</p>}
      <div className="ops-pair"><button type="button" className="ops-button soft" disabled={busy} onClick={() => setRemoving(null)}>그만두기</button><button type="button" className="ops-button main" disabled={busy} onClick={() => void settle(removing, true)}>{busy ? "내리는 중…" : "사진 내리기"}</button></div>
    </Window>}
  </div>;
}
function Reported({ photo, owner }: { photo: ReportedPhoto; owner: string }) {
  const [find] = useState(() => (id: string) => photoOf(owner, id, "")), picture = usePicture(photo.id, find);
  return <span className="ops-photo">{picture && <img src={picture.image} alt={`${photo.name} 님이 액자에 건 사진`} />}</span>;
}
