import { useEffect, useId, useState, type FormEvent } from "react";
import { COMMUTE_RADIUS_METERS } from "../../shared/balance";
import type { CommutePoint } from "../../shared/types";
import { accountChanged, api, ApiFailure } from "../api";
import { BottomBar } from "../components/BottomBar";
import { PageHero } from "../components/Page";
import { Toolbar } from "../components/UI";
import { PREDICTION_ART } from "../prediction-art";
import "../admin.css";

const fields = [
  { key: "latitude", label: "위도", limit: 90 },
  { key: "longitude", label: "경도", limit: 180 },
] as const;

/** Company coordinates stay on this administrator-only screen, outside the shared game and settings snapshots. */
export default function CommuteLocation({ owner, preview, onSave, onBack, onAccountChanged }: {
  owner: string;
  preview?: CommutePoint | null;
  onSave: (point: CommutePoint) => Promise<CommutePoint>;
  onBack: () => void;
  onAccountChanged: () => void;
}) {
  const form = useId();
  const [location, setLocation] = useState<CommutePoint | null>();
  const [values, setValues] = useState({ latitude: "", longitude: "" });
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  function populate(point: CommutePoint | null) {
    setLocation(point);
    setValues({ latitude: point?.latitude.toString() ?? "", longitude: point?.longitude.toString() ?? "" });
  }
  useEffect(() => {
    if (preview !== undefined) { populate(preview); return; }
    let active = true;
    setError("");
    void api.commuteLocation(owner).then(({ location }) => {
      if (active) populate(location);
    }).catch(cause => {
      if (!active) return;
      if (accountChanged(cause) || cause instanceof ApiFailure && cause.status === 401) { onAccountChanged(); return; }
      setError(cause instanceof Error ? cause.message : "회사 위치를 불러오지 못했어요.");
    });
    return () => { active = false; };
  }, [owner, preview, retry, onAccountChanged]);

  const loading = location === undefined;
  const invalid = fields.find(({ key, limit }) => values[key] && !(Math.abs(Number(values[key])) <= limit));
  const incomplete = fields.some(({ key }) => !values[key]);
  const point = { latitude: Number(values.latitude), longitude: Number(values.longitude) };
  const unchanged = point.latitude === location?.latitude && point.longitude === location.longitude;
  const disabled = loading || saving || incomplete || !!invalid || unchanged;
  async function save(event: FormEvent) {
    event.preventDefault();
    if (disabled) return;
    setSaving(true); setError("");
    try { populate(await onSave(point)); setSaved(true); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "회사 위치를 저장하지 못했어요."); }
    finally { setSaving(false); }
  }
  return <div className="page commute-location" data-tone="sky">
    <Toolbar title="운영 설정" onBack={onBack} />
    <div className="page-body">
      <PageHero caption="출근 시간 맞히기" art={<img src={PREDICTION_ART.commute.src} alt="" />}>
        <strong>회사 위치</strong>
        <span className="tab-chip white">운영자만 수정 가능</span>
      </PageHero>
      <form id={form} className="card tab-card stack-card" aria-label="회사 위치 설정" aria-busy={saving || (loading && !error)} onSubmit={save} autoComplete="off" noValidate>
        <div className="tab-card-head"><h2>회사 위치</h2>
          <span className={`tab-chip ${location ? "mint" : "grey"}`}>{loading ? error ? "확인 필요" : "불러오는 중" : location ? "등록 완료" : "미등록"}</span>
        </div>
        <p>출근을 확인할 회사의 위도와 경도를 입력해 주세요.</p>
        {fields.map(({ key, label, limit }) => <label key={key}>{label}
          <input type="number" inputMode="decimal" step="any" min={-limit} max={limit} required disabled={loading || saving}
            placeholder={`${label} 입력`} value={values[key]} aria-invalid={invalid?.key === key}
            onChange={event => {
              setValues({ ...values, [key]: event.target.value });
              setError(""); setSaved(false);
            }} />
        </label>)}
        {invalid && <p className="admin-form-error" role="alert">{invalid.label}는 −{invalid.limit}부터 {invalid.limit}까지 입력해 주세요.</p>}
        {error && <p className="admin-form-error" role="alert">{error}</p>}
        {loading && error && <button className="small-button" type="button" onClick={() => setRetry(n => n + 1)}>다시 불러오기</button>}
        {saved && <p className="admin-form-success" role="status">{preview === undefined ? "회사 위치를 저장했어요." : "미리보기에만 적용했어요."}</p>}
        <div className="tab-card-head commute-radius"><strong>도착 인정 범위</strong><span className="tab-chip mint">반경 {COMMUTE_RADIUS_METERS}m</span></div>
      </form>
      <section className="card tab-card stack-card">
        <div className="tab-card-head"><h2>누가 위치를 볼 수 있나요?</h2></div>
        <p>회사 위치는 운영자만 볼 수 있어요. 소은님의 현재 위치는 도착 확인에만 쓰고 저장하지 않아요.</p>
      </section>
      <BottomBar label="회사 위치 설정">
        <button className="primary-button" form={form} type="submit" disabled={disabled}>{saving ? "저장 중…" : "회사 위치 저장"}</button>
      </BottomBar>
    </div>
  </div>;
}
