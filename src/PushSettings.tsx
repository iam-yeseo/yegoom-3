import { useEffect, useState } from "react";
import { switchGameName } from "../shared/game-switches";
import {
  DEFAULT_PUSH_PREFERENCES, PUSH_CATEGORIES,
  type PushCategory, type PushPreferences, type PushSettingsResponse,
} from "../shared/push";
import { api, ApiFailure } from "./api";
import { SettingRow, SettingSheet } from "./components/SettingSheet";
import { isIos } from "./input-zoom";
import "./push-settings.css";

const turns: PushCategory[] = ["bingo", "yacht", "toilet", "catchmind"];
const news = PUSH_CATEGORIES.filter(key => !turns.includes(key));
const titles: Record<PushCategory, string> = {
  bingo: switchGameName("bingo"), yacht: switchGameName("yacht"),
  toilet: switchGameName("toilet"), catchmind: switchGameName("catchmind"),
  quiz: "벼락퀴즈", results: "게임 결과", rewards: "당첨·보상", achievements: "도전과제", stocks: "주식", admin: "운영자 공지",
};
const denied = "알림이 차단돼 있어요. 브라우저나 기기 설정에서 예굼방 알림을 허용한 뒤 이 설정을 다시 열어 주세요.";
const unavailable = "알림을 준비하지 못했어요. 새로고침한 뒤 다시 시도해 주세요.";
const preview: PushSettingsResponse = { preferences: DEFAULT_PUSH_PREFERENCES, subscribed: false, publicKey: null };

type Device = { reason?: string; manager?: PushManager; subscription?: PushSubscription | null };

function applicationKey(key: string) {
  return Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
}

function keyChanged(subscription: PushSubscription, key: string) {
  const current = subscription.options?.applicationServerKey;
  if (!current) return false;
  const next = applicationKey(key);
  return current.byteLength !== next.length || new Uint8Array(current).some((value, i) => value !== next[i]);
}

// On the first update the old worker can still control other open windows.
// A subscription is only useful once the active worker can display its pushes.
function supportsPush(worker: ServiceWorker) {
  return new Promise<boolean>(resolve => {
    const { port1, port2 } = new MessageChannel();
    const timeout = window.setTimeout(() => finish(false), 1500);
    function finish(ready: boolean) {
      window.clearTimeout(timeout);
      port1.close();
      resolve(ready);
    }
    port1.onmessage = event => finish(event.data === true);
    worker.postMessage({ type: "push-ready" }, [port2]);
  });
}

async function deviceState(): Promise<Device> {
  if (isIos(navigator) && !("standalone" in navigator && navigator.standalone) && !matchMedia("(display-mode: standalone)").matches) {
    return { reason: "iPhone·iPad는 16.4 이상에서 Safari의 공유 → 홈 화면에 추가를 누른 뒤 홈 화면에서 예굼방을 열어 주세요." };
  }
  if (!window.isSecureContext || !navigator.serviceWorker || !window.PushManager || !window.Notification) {
    return { reason: "이 브라우저는 푸시 알림을 지원하지 않아요. 앱 안 알림함은 계속 쓸 수 있어요." };
  }
  if (Notification.permission === "denied") return { reason: denied, subscription: null };
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (registration?.active && registration.pushManager) {
      if (!await supportsPush(registration.active)) {
        return { reason: "알림을 켜려면 예굼방을 연 창을 모두 닫고 다시 열어 주세요." };
      }
      const manager = registration.pushManager;
      return { manager, subscription: await manager.getSubscription() };
    }
  } catch { /* Private browsing and device settings may block access. */ }
  return { reason: unavailable };
}

// Read only on opening the sheet. A previous login may have left a browser
// subscription behind. Never attach it to the current account without a tap.
async function loadSettings(userId: string) {
  const [settings, device] = await Promise.all([api.pushSettings(userId), deviceState()]);
  const stale = device.subscription === null ||
    (device.subscription && (Notification.permission !== "granted" ||
      (settings.publicKey && keyChanged(device.subscription, settings.publicKey))));
  return { settings: settings.subscribed && stale ? await api.unsubscribePush(userId) : settings, device };
}

/** Whether this device rings, for the row on 내 정보. The browser usually
 * knows; the server is asked only when this device holds a subscription,
 * because a login that ended may have left one behind. */
async function ringsHere(userId: string) {
  if (!window.Notification || Notification.permission !== "granted" || !navigator.serviceWorker) return false;
  const registration = await navigator.serviceWorker.getRegistration();
  if (!await registration?.pushManager?.getSubscription()) return false;
  return (await api.pushSettings(userId)).subscribed;
}

function Switch({ title, checked, disabled, onClick }: {
  title: string; checked: boolean; disabled: boolean; onClick: () => void;
}) {
  return <button type="button" className="push-switch" role="switch" aria-checked={checked} disabled={disabled} onClick={onClick}>
    {title}<span aria-hidden="true" />
  </button>;
}

export function PushSettings({ userId }: { userId?: string }) {
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<PushSettingsResponse | null>(userId ? null : preview);
  const [device, setDevice] = useState<Device>({});
  const [draft, setDraft] = useState<PushPreferences | null>(null);
  const [busy, setBusy] = useState<"load" | "device" | "save" | null>(null);
  const [error, setError] = useState("");
  const [deviceError, setDeviceError] = useState("");
  const [saved, setSaved] = useState(false);
  const [rings, setRings] = useState<boolean | null>(null);
  useEffect(() => {
    if (!userId) return;
    let current = true;
    ringsHere(userId).then(value => { if (current) setRings(value); }, () => { /* The row simply shows no state. */ });
    return () => { current = false; };
  }, [userId]);
  const on = settings?.subscribed ?? rings;

  async function load() {
    setOpen(true);
    if (!userId || busy) return;
    setBusy("load");
    setError("");
    setDeviceError("");
    setSaved(false);
    setSettings(null);
    try {
      const result = await loadSettings(userId);
      setSettings(result.settings);
      setDevice(result.device);
    } catch (e) {
      setError(e instanceof ApiFailure ? e.message : "알림 설정을 불러오지 못했어요.");
    } finally { setBusy(null); }
  }

  async function toggleDevice() {
    if (!settings || busy) return;
    setSaved(false);
    setDeviceError("");
    if (!userId) { setSettings({ ...settings, subscribed: !settings.subscribed }); return; }
    setBusy("device");
    try {
      if (settings.subscribed) {
        setSettings(await api.unsubscribePush(userId));
        // Server delivery is off even when the browser cannot release its endpoint.
        await device.subscription?.unsubscribe().catch(() => false);
        setDevice(await deviceState());
      } else if (settings.publicKey && device.manager) {
        // Keep the permission request in the button's user gesture (especially iOS).
        const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
        if (permission === "denied") { setDevice({ reason: denied }); return; }
        if (permission !== "granted") { setDeviceError("알림을 켜려면 권한 요청에서 허용을 선택해 주세요."); return; }
        let subscription = await device.manager.getSubscription();
        if (subscription && keyChanged(subscription, settings.publicKey)) {
          await subscription.unsubscribe();
          subscription = null;
        }
        subscription ??= await device.manager.subscribe({
          userVisibleOnly: true, applicationServerKey: applicationKey(settings.publicKey),
        });
        setDevice({ ...device, subscription });
        const { endpoint, keys } = subscription.toJSON();
        if (!endpoint || !keys?.auth || !keys.p256dh) throw new Error();
        setSettings(await api.subscribePush(userId, { endpoint, keys: { auth: keys.auth, p256dh: keys.p256dh } }));
      }
    } catch (e) {
      if (window.Notification?.permission === "denied") setDevice({ reason: denied });
      else setDeviceError(e instanceof ApiFailure ? e.message : "이 기기에서 알림을 설정하지 못했어요. 다시 시도해 주세요.");
    } finally { setBusy(null); }
  }

  const values = draft ?? settings?.preferences;
  const invalid = values?.quietEnabled && (!values.quietStart || !values.quietEnd || values.quietStart === values.quietEnd);
  function edit(patch: Partial<PushPreferences>) {
    if (!values) return;
    setSaved(false);
    setError("");
    setDraft({ ...values, ...patch });
  }
  async function save() {
    if (!settings || !draft || busy || invalid) return;
    setBusy("save");
    setError("");
    try {
      setSettings(userId ? await api.updatePushSettings(userId, draft) : { ...settings, preferences: draft });
      setDraft(null);
      setSaved(true);
    } catch (e) {
      setError(e instanceof ApiFailure ? e.message : "알림 설정을 저장하지 못했어요. 다시 시도해 주세요.");
    } finally { setBusy(null); }
  }

  const reason = device.reason ?? (userId && !settings?.publicKey ? "푸시 알림을 준비 중이에요. 지금은 앱 안 알림함에서 소식을 확인해 주세요." : "");
  return <>
    <SettingRow label="알림 설정" value={draft ? "저장 전" : on === null ? undefined : on ? "켜짐" : "꺼짐"} onClick={() => void load()} />
    {open && <SettingSheet title="알림 설정" busy={busy === "save"} onClose={() => setOpen(false)}>
    <div className="push-settings" aria-busy={!!busy}>
      {busy === "load" && <p role="status">알림 설정을 불러오는 중…</p>}
      {settings && values && <>
        <div className="push-device">
          <Switch title="이 기기에서 알림 받기" checked={settings.subscribed}
            disabled={!!busy || (!settings.subscribed && !!reason)} onClick={toggleDevice} />
          <p role="status">{!userId ? "미리보기에서는 실제 알림이 오지 않아요." : busy === "device" ? "기기 설정을 변경하는 중…" :
            reason || (settings.subscribed ? "로그아웃하거나 로그인이 만료되면 꺼져요." : "앱을 닫아도 알려드려요. 켤 때 알림을 허용해 주세요.")}</p>
          {deviceError && <p className="form-message error" role="alert">{deviceError}</p>}
        </div>
        <p className="push-scope">저장하면 이 계정의 모든 기기에 적용돼요.</p>
        {([["내 차례", turns], ["그 밖의 소식", news]] as const).map(([heading, keys]) =>
          <div className="push-group" role="group" aria-label={heading} key={heading}>
            <h3>{heading}</h3>
            <div className="push-options">{keys.map(key =>
              <button type="button" role="switch" aria-checked={values.categories[key]} key={key} disabled={!!busy}
                onClick={() => edit({ categories: { ...values.categories, [key]: !values.categories[key] } })}>
                <span aria-hidden="true" />{titles[key]}
              </button>)}</div>
            {keys.includes("quiz") && <p>벼락퀴즈를 켜면 문제가 열릴 때와 내가 푼 문제의 결과가 나올 때 모두 알려드려요.</p>}
          </div>)}
        <div className="push-quiet">
          <Switch title="방해 금지" checked={values.quietEnabled} disabled={!!busy}
            onClick={() => edit({ quietEnabled: !values.quietEnabled, ...(invalid ? {
              quietStart: settings.preferences.quietStart, quietEnd: settings.preferences.quietEnd,
            } : {}) })} />
          {values.quietEnabled && <>
            <div className="push-hours">
              <label>시작<input type="time" aria-label="방해 금지 시작" value={values.quietStart} disabled={!!busy}
                aria-invalid={!!invalid} onChange={event => edit({ quietStart: event.target.value })} /></label>
              <label>{values.quietEnd < values.quietStart && values.quietEnd ? "다음 날 " : ""}종료<input type="time" aria-label="방해 금지 종료" value={values.quietEnd}
                disabled={!!busy} aria-invalid={!!invalid} onChange={event => edit({ quietEnd: event.target.value })} /></label>
            </div>
            {invalid && <p className="form-message error" role="alert">시작과 종료를 서로 다른 시각으로 골라 주세요.</p>}
            <p>한국 시간 기준이에요. 이 시간에는 앱 안 알림함에만 소식을 남겨요.</p>
          </>}
        </div>
        <button type="button" className="primary-button" disabled={!draft || !!busy || !!invalid} onClick={save}>
          {busy === "save" ? "저장 중…" : "알림 설정 저장"}
        </button>
        {saved && <p className="form-message success" role="status">{userId ? "알림 설정을 저장했어요." : "미리보기에만 적용했어요."}</p>}
      </>}
      {error && <p className="form-message error" role="alert">{error}</p>}
      {!settings && !busy && <button type="button" className="secondary-button" onClick={load}>다시 시도</button>}
    </div>
    </SettingSheet>}
  </>;
}
