import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import type { PhotoMetadata } from "../../shared/types";
import { shrinkPhoto } from "../image-processing";
import { openSheet } from "../motion";
import { CloseIcon } from "./UI";
import "../luck-evidence.css";

function EnlargedPhoto({ photo, label, onClose }: { photo: PhotoMetadata; label: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const node = dialog.current!;
    return openSheet(node);
  }, []);
  return <dialog className="luck-photo-dialog" ref={dialog} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="luck-photo-dialog-content">
      <div className="luck-photo-dialog-heading"><h2 id={titleId}>{label}</h2><button type="button" aria-label="닫기" onClick={onClose}>
        <CloseIcon />
      </button></div>
      <img key={`${photo.url}:${photo.version}`} src={photo.url} alt={label} />
    </div>
  </dialog>;
}

/** Today's evidence on the day it is revealed: the picture itself, opened large by a tap. */
export function LuckPhotoCard({ photo, label }: { photo: PhotoMetadata; label: string }) {
  const [open, setOpen] = useState(false);
  return <section className="card tab-card luck-photo-card">
    <div className="tab-card-head"><h2>{label}</h2></div>
    <button className="luck-photo-picture" type="button" aria-label={`${label} 크게 보기`} onClick={() => setOpen(true)}>
      <img key={`${photo.url}:${photo.version}`} src={photo.url} alt="" loading="lazy" />
    </button>
    {open && <EnlargedPhoto photo={photo} label={label} onClose={() => setOpen(false)} />}
  </section>;
}

export function LuckPhotoPicker({ photo, disabled, onUpload, onBusyChange }: {
  photo: PhotoMetadata | null;
  disabled: boolean;
  onUpload: (image: string) => Promise<PhotoMetadata>;
  onBusyChange: (busy: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const mounted = useRef(true);
  const generation = useRef(0);
  const locked = useRef(false);
  const callbacks = useRef({ onUpload, onBusyChange });
  callbacks.current = { onUpload, onBusyChange };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; generation.current++; };
  }, []);

  async function select(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || disabled || locked.current) return;
    locked.current = true;
    const current = ++generation.current;
    const upload = callbacks.current.onUpload;
    const active = () => mounted.current && current === generation.current;
    setBusy(true); setError(""); setSaved(false);
    callbacks.current.onBusyChange(true);
    try {
      const { url: image } = await shrinkPhoto(file);
      if (!active()) return;
      await upload(image);
      if (active()) setSaved(true);
    } catch (cause) {
      if (active()) setError(cause instanceof Error ? cause.message : "사진을 저장하지 못했어요. 다시 골라 주세요.");
    } finally {
      locked.current = false;
      if (active()) { setBusy(false); callbacks.current.onBusyChange(false); }
    }
  }

  return <section className="card tab-card luck-photo-picker" aria-label="행운 점수 증거 사진" aria-busy={busy}>
    <div className="luck-photo-line">
      {photo ? <button className="luck-photo-thumbnail" type="button" aria-label="행운 점수 증거 사진 크게 보기" onClick={() => setOpen(true)}>
        <img key={`${photo.url}:${photo.version}`} src={photo.url} alt="" />
      </button> : <span className="luck-photo-thumbnail empty" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
      </span>}
      <span className="person-text"><strong>{photo ? "증거 사진을 올렸어요" : "증거 사진을 올려 주세요"}</strong>
        <small>{busy ? "사진을 저장하는 중…" : photo ? "정답이 나올 때 함께 보여요" : "점수가 보이는 사진이면 돼요"}</small></span>
      <button className="small-button" type="button" disabled={disabled || busy} onClick={() => input.current?.click()}>{photo ? "바꾸기" : "고르기"}</button>
    </div>
    <input ref={input} type="file" accept="image/*" aria-label="행운 점수 증거 사진" hidden disabled={disabled || busy} onChange={event => void select(event)} />
    {(busy || saved) && <span className={`sr-only luck-photo-status${busy ? "" : " is-saved"}`} role="status">{busy ? "사진을 저장하는 중…" : "증거 사진을 저장했어요"}</span>}
    {error && <p className="form-message error" role="alert">{error}</p>}
    {open && photo && <EnlargedPhoto photo={photo} label="행운 점수 증거 사진" onClose={() => setOpen(false)} />}
  </section>;
}
