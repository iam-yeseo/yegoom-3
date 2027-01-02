import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ACHIEVEMENTS_PATH } from "../../shared/achievements";
import type { LedgerEntry } from "../../shared/types";
import { NICKNAME_MAX, normalizeNickname } from "../../shared/profile";
import { useAttendance } from "../attendance";
import {
  CharacterSprite,
  Chevron,
  tabs,
  Avatar,
  Segmented,
  segmentPanel,
  TabHeader,
  art,
  artKeys,
  artSrc,
  useCharacterLookup,
  useDisplayNameLookup,
  useNicknameLookup,
  useProfile,
  honorific,
  plainName,
  PersonName,
  type ArtKey,
} from "../components/UI";
import { achievementSummary, knownAchieved, rememberAchieved, type AchievementClient } from "../achievement-claims";
import { anim, pop, reduced, toast, useOnChange } from "../motion";
import { formatRecent } from "../format";
import { useShop } from "../shop";
import { standings, type RankingPlayer } from "../ranking";
import { PcIcon } from "../desktop/Header";
import { PhotoPicker } from "../components/PhotoPicker";
import { PasswordSheet } from "../components/PasswordSheet";
import { HistoryRow, reasonIcon, reasonText } from "../components/HistoryRow";
import { SettingRow, SettingSheet } from "../components/SettingSheet";
import { useNavigationGuard } from "../useNavigationGuard";
import { ExpandButton, useListMotion } from "./GameTiles";
import { PushSettings } from "../PushSettings";
import { FONT_SIZES, readFontSize, saveFontSize, type FontSize } from "../font-size";
import "../password.css";
import "../tabs.css";
import "./desktop-tabs.css";

const MyRoomPreview = lazy(() => import("../myroom/RoomPreview").then(module => ({ default: module.MyRoomPreview })));

const RECORDS_SHOWN = 5;
type Sheet = "profile" | "font" | "password" | "logout";

/** How many achievements this account has earned: what was last seen at once,
 * and a fresh count when that is more than a minute old. */
function useAchievementCount(userId: string, client: AchievementClient) {
  const [count, setCount] = useState(() => knownAchieved(userId)?.count ?? null);
  const latest = useRef(client);
  latest.current = client;
  useEffect(() => {
    const known = knownAchieved(userId);
    setCount(known?.count ?? null);
    if (known && Date.now() - known.at < 60_000) return;
    let current = true;
    latest.current.load().then(data => {
      const { count } = achievementSummary(data);
      rememberAchieved(userId, count);
      if (current) setCount(count);
    }, () => { /* The number stays as it was; the screen itself reports failures. */ });
    return () => { current = false; };
  }, [userId]);
  return count;
}

function Activity({ userId, demo, players, go }: {
  userId: string; demo: boolean; players: RankingPlayer[]; go: (path: string) => void;
}) {
  const me = standings(players).find(row => row.id === userId);
  const links = [
    { label: "내 방", path: "/myroom", detail: "꾸미고 둘러보기", art:
      <Suspense fallback={null}><MyRoomPreview userId={userId} demo={demo} /></Suspense> },
    { label: "이번 주 랭킹", path: "/ranking", detail: me ? `${me.rank}위 · ${me.weeklyScore.toLocaleString("ko-KR")}점` : "순위 확인", art:
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={tabs.find(tab => tab.path === "/ranking")?.d} />
      </svg> },
    { label: "알림", path: "/notifications", detail: "새 소식 확인", art: <PcIcon name="bell" /> },
    { label: "수다방", path: "/chat", detail: "친구들과 대화하기", art: <PcIcon name="chat" /> },
  ];
  return <section className="card pc-activity">
    <h2>내 활동</h2>
    {links.map(link => <button type="button" key={link.path} onClick={() => go(link.path)}>
      <span className="pc-activity-icon" aria-hidden="true">{link.art}</span>
      <strong>{link.label}</strong>
      <span>{link.detail}</span>
      <Chevron direction="right" size={22} />
    </button>)}
  </section>;
}

export function Profile({
  pcSide,
  players,
  username,
  pushUserId,
  displayName,
  attendanceKey,
  gold,
  weeklyScore,
  ledger,
  others,
  go,
  achievements,
  userId,
  onLogin,
  onLogout,
  onFontSizeChange,
  onCharacterChange,
  onDisplayNameChange,
  onPhotoChange,
  onPhotoDelete,
  onPasswordChange,
}: {
  pcSide?: ReactNode;
  players?: RankingPlayer[];
  username: string;
  pushUserId?: string;
  displayName: string;
  attendanceKey: string;
  gold: number;
  weeklyScore: number;
  ledger: LedgerEntry[];
  /** Other players, to label the characters they use. */
  others: string[];
  go: (path: string) => void;
  achievements: AchievementClient;
  userId: string;
  onLogin?: () => void;
  onLogout?: () => Promise<void>;
  /** Told once the size actually changes, for the matching achievement. */
  onFontSizeChange?: (size: FontSize) => void;
  onCharacterChange: (character: ArtKey) => Promise<void>;
  onDisplayNameChange: (displayName: string) => Promise<void>;
  onPhotoChange: (photo: string) => Promise<void>;
  onPhotoDelete: () => Promise<void>;
  onPasswordChange?: (currentPassword: string, newPassword: string) => Promise<void>;
}) {
  const characterOf = useCharacterLookup();
  const displayNameOf = useDisplayNameLookup();
  const nicknameOf = useNicknameLookup();
  const profile = useProfile(username);
  const [nickname, setNickname] = useState(displayName);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileMessage, setProfileMessage] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [fontSize, setFontSize] = useState<FontSize>(readFontSize);
  const photoInput = useRef<HTMLInputElement>(null);
  const choosePhoto = useRef<HTMLButtonElement>(null);
  const cancelPhotoDelete = useRef<HTMLButtonElement>(null);
  const editing = useRef(false);
  const cancelDelete = () => {
    if (editing.current) return;
    setConfirmDelete(false);
    setDeleteError("");
  };
  useNavigationGuard(confirmDelete, cancelDelete);
  useEffect(() => {
    if (confirmDelete && !profileBusy) cancelPhotoDelete.current?.focus({ preventScroll: true });
  }, [confirmDelete, profileBusy]);
  // Switching to the desktop layout can resume effects while the editor is open.
  useEffect(() => {
    if (sheet !== "profile") setNickname(displayName);
  }, [displayName, sheet]);
  const saveNickname = async () => {
    if (editing.current) return;
    setProfileMessage("");
    const checked = normalizeNickname(nickname);
    if ("error" in checked) { setProfileError(checked.error); return; }
    editing.current = true;
    setProfileBusy(true);
    setProfileError("");
    try { await onDisplayNameChange(checked.value); setNickname(checked.value); setSheet(null); toast("닉네임을 저장했어요."); }
    catch (cause) { setProfileError(cause instanceof Error ? cause.message : "닉네임을 저장하지 못했어요."); }
    finally { editing.current = false; setProfileBusy(false); }
  };
  const deletePhoto = async () => {
    if (!confirmDelete || editing.current) return;
    editing.current = true;
    setProfileBusy(true);
    setDeleteError("");
    setProfileError("");
    setProfileMessage("");
    try {
      await onPhotoDelete();
      setConfirmDelete(false);
      setProfileMessage("사진을 삭제했어요. 캐릭터로 보여요.");
      // The button that opened the dialog no longer exists.
      requestAnimationFrame(() => choosePhoto.current?.focus({ preventScroll: true }));
    }
    catch (cause) { setDeleteError(cause instanceof Error ? cause.message : "사진을 삭제하지 못했어요."); }
    finally { editing.current = false; setProfileBusy(false); }
  };
  const mine = characterOf(username);
  const { monthCount } = useAttendance(attendanceKey);
  const [currency, setCurrency] = useState<"gold" | "score">("gold");
  const stage = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [allRecords, setAllRecords] = useState(false);
  const earned = useAchievementCount(userId, achievements);
  const [characterBusy, setCharacterBusy] = useState(false);
  const [characterError, setCharacterError] = useState("");
  const selecting = useRef(false);
  // Swap: the old character flattens away, then the new one springs up.
  const pick = async (key: ArtKey) => {
    if (key === mine || selecting.current) return;
    selecting.current = true;
    setCharacterBusy(true);
    setCharacterError("");
    const out = anim(stage.current?.querySelector(".profile-character"), [
      { scale: "1 1", opacity: 1 },
      { scale: "1.25 .2", opacity: 0 },
    ], { dur: 200, ease: "inOut" });
    try {
      if (out && !reduced()) await out.finished.catch(() => undefined);
      await onCharacterChange(key);
    } catch (e) {
      setCharacterError(e instanceof Error ? e.message : "캐릭터를 저장하지 못했어요. 다시 골라 주세요.");
    } finally {
      out?.cancel();
      selecting.current = false;
      setCharacterBusy(false);
    }
  };
  useOnChange(mine, () => {
    anim(stage.current?.querySelector(".profile-character"), [
      { scale: ".3 1.3", translate: "0 20px", opacity: 0 },
      { scale: "1.18 .84", translate: "0 0", opacity: 1, offset: 0.55 },
      { scale: ".95 1.05", offset: 0.8 },
      { scale: "1 1", translate: "0 0", opacity: 1 },
    ], { dur: 560, ease: "inOut" });
    pop(grid.current?.querySelector("[aria-pressed='true']"), 1.06);
  });
  useOnChange(currency, () => {
    const dx = currency === "score" ? 28 : -28;
    anim(list.current, [{ translate: `${dx}px 0`, opacity: 0 }, { translate: "0 0", opacity: 1 }], { dur: 280, ease: "spring" });
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const owners = new Map<ArtKey, string[]>();
  for (const name of others) {
    const key = characterOf(name);
    owners.set(key, [...(owners.get(key) ?? []), name]);
  }
  const rows = ledger.filter((entry) => entry.currency === currency);
  const records = allRecords ? rows : rows.slice(0, RECORDS_SHOWN);
  useListMotion(list, `${currency}:${records.length}`);
  const hasPhoto = !!(profile?.photoVersion || profile?.photoUrl);
  const closeSheet = () => { setSheet(null); setNickname(displayName); setProfileError(""); setProfileMessage(""); setError(""); };
  const logout = async () => {
    if (!onLogout) return;
    setBusy(true);
    setError("");
    try { await onLogout(); }
    catch (e) { setError(e instanceof Error ? e.message : "로그아웃하지 못했어요."); }
    finally { setBusy(false); }
  };
  const stats = <div className="card stats">
    <button type="button" onClick={() => go("/ranking")}><span>이번 주</span><strong>{weeklyScore.toLocaleString("ko-KR")}점</strong></button>
    <button type="button" onClick={() => go("/attendance")}><span>출석</span><strong>{monthCount}일</strong></button>
    <button type="button" onClick={() => go(ACHIEVEMENTS_PATH)}><span>도전과제</span><strong>{earned === null ? "–" : `${earned}개`}</strong></button>
  </div>;
  return (
    <div className={pcSide ? "profile pc-main-grid" : "profile"} style={{ "--tint": art[mine].tint } as CSSProperties}>
      {!pcSide && <TabHeader title="내 정보" gold={gold} />}
      <div className="tab-body">
        <div className="profile-summary" ref={stage}>
          <span className="profile-character"><CharacterSprite username={username} state="idle" /></span>
          {pcSide && <span className="pc-rank-label">내 정보</span>}
          <h1><PersonName username={username} fallback={displayName} honorific={!pcSide} /></h1>
          {stats}
        </div>
        {pcSide && <Activity userId={userId} demo={!pushUserId} players={players ?? []} go={go} />}
        <section className="card tab-card character-picker" aria-label="내 캐릭터" aria-busy={characterBusy}>
          <div className="tab-card-head"><h2>내 캐릭터</h2></div>
          <div className="character-grid" ref={grid}>
            {artKeys.map((key) => (
              <button
                type="button"
                key={key}
                aria-pressed={key === mine}
                aria-label={`${art[key].name}${owners.has(key) ? `, ${owners.get(key)!.map(name => honorific(displayNameOf(name))).join(", ")}의 캐릭터` : ""}`}
                disabled={characterBusy || busy}
                onClick={() => void pick(key)}
              >
                <span className="face" style={{ background: art[key].tint }}><img className="character" src={artSrc(key)} alt="" /></span>
                {key === mine && <span className="character-current">사용 중</span>}
                {owners.has(key) && <span className="owner">{owners.get(key)!.map(name => nicknameOf(name)).join(", ")}</span>}
              </button>
            ))}
          </div>
          {characterBusy && <p className="sr-only" role="status">캐릭터를 저장하는 중…</p>}
          {characterError && <p className="form-message error" role="alert">{characterError}</p>}
        </section>
        <TagRow onOpen={() => go("/shop/tag/inventory")} />
        <section className="card ledger-card" aria-label="골드와 점수 기록">
          <Segmented
            label="내역 종류"
            panelId="profile-records"
            options={[
              { value: "gold", label: "골드" },
              { value: "score", label: "점수" },
            ]}
            value={currency}
            onChange={next => { setCurrency(next); setAllRecords(false); }}
          />
          <div {...segmentPanel("profile-records", currency)} tabIndex={0} ref={list}>
            {records.map(entry => <HistoryRow key={entry.id} icon={reasonIcon(entry.reason)} title={reasonText(entry.reason)} detail={formatRecent(entry.createdAt)}
              amount={entry.amount} unit={currency === "gold" ? "G" : "점"} />)}
            {!rows.length && <p className="history-empty">아직 내역이 없어요</p>}
          </div>
          {rows.length > RECORDS_SHOWN && <ExpandButton label="기록 더 펼치기" open={allRecords} controls="profile-records" onClick={() => setAllRecords(!allRecords)} />}
        </section>
        <section className="card setting-list" aria-label="설정">
          <SettingRow label="프로필 사진과 닉네임" value={plainName(displayName)} disabled={busy} onClick={() => setSheet("profile")} />
          <SettingRow label="글자 크기" value={FONT_SIZES.find(size => size.value === fontSize)?.label} onClick={() => setSheet("font")} />
          <PushSettings userId={pushUserId} />
          <SettingRow label="비밀번호 변경" value={onPasswordChange ? undefined : "로그인하면 바꿀 수 있어요"} disabled={!onPasswordChange || busy} onClick={() => setSheet("password")} />
          {onLogout && <SettingRow label="로그아웃" disabled={characterBusy} onClick={() => setSheet("logout")} />}
        </section>
        {onLogin && (
          <button className="primary-button" onClick={onLogin}>
            로그인하고 함께하기
          </button>
        )}
      </div>
      {pcSide && <aside className="pc-rail">{pcSide}</aside>}
      {sheet === "profile" && <SettingSheet title="프로필 사진과 닉네임" busy={profileBusy} onClose={closeSheet}>
        <div className="profile-editor">
          <div className="profile-photo-controls">
            <Avatar username={username} size={68} />
            <div>
              <input ref={photoInput} className="profile-photo-input" type="file" accept="image/*" aria-label="프로필 사진 선택" disabled={profileBusy} onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) { setProfileError(""); setProfileMessage(""); setPhotoFile(file); } }} />
              <button ref={choosePhoto} type="button" disabled={profileBusy} onClick={() => photoInput.current?.click()}>{hasPhoto ? "사진 바꾸기" : "사진 고르기"}</button>
              {hasPhoto && <button type="button" disabled={profileBusy} onClick={() => setConfirmDelete(true)}>사진 삭제</button>}
            </div>
          </div>
          <form onSubmit={event => { event.preventDefault(); void saveNickname(); }}>
            <label className="profile-nickname-label" htmlFor="profile-nickname">닉네임</label>
            <div className="profile-nickname-row"><input id="profile-nickname" value={nickname} autoComplete="nickname" aria-describedby="profile-nickname-help" disabled={profileBusy} onChange={event => { setNickname(event.target.value); setProfileError(""); setProfileMessage(""); }} /><button className="primary-button" type="submit" disabled={profileBusy}>{profileBusy ? "저장 중…" : "닉네임 저장"}</button></div>
            <p id="profile-nickname-help" className="profile-nickname-help">한글·영문·숫자로 1~{NICKNAME_MAX}글자. 로그인 아이디는 그대로예요.</p>
          </form>
          {profileError && <p className="form-message error" role="alert">{profileError}</p>}
          {profileMessage && <p className="profile-edit-success" role="status">{profileMessage}</p>}
        </div>
      </SettingSheet>}
      {confirmDelete && <SettingSheet title="프로필 사진을 삭제할까요?" busy={profileBusy} onClose={cancelDelete}
        actions={<div className="sheet-actions">
          <button ref={cancelPhotoDelete} type="button" className="secondary-button" disabled={profileBusy} onClick={cancelDelete}>취소</button>
          <button type="button" className="primary-button" disabled={profileBusy} onClick={() => void deletePhoto()}>{profileBusy ? "삭제 중…" : "삭제하기"}</button>
        </div>}>
        <div className="profile-photo-controls">
          <Avatar username={username} size={68} />
          <p className="setting-note">이 사진을 삭제하면 내 캐릭터가 보여요. 삭제한 사진은 복구할 수 없어요.</p>
        </div>
        {deleteError && <p role="alert" className="form-message error">{deleteError}</p>}
      </SettingSheet>}
      {sheet === "font" && <SettingSheet title="글자 크기" onClose={closeSheet}>
        <Segmented mode="radio" label="글자 크기" options={FONT_SIZES.map(({ value, label }) => ({ value, label }))} value={fontSize}
          onChange={next => { if (next === fontSize) return; setFontSize(next); saveFontSize(next); onFontSizeChange?.(next); }} />
        <p className="setting-note">이 기기에만 적용돼요. 글자만 작아지고 화면 배치는 그대로예요.</p>
      </SettingSheet>}
      {sheet === "logout" && <SettingSheet title="로그아웃할까요?" busy={busy} onClose={closeSheet}>
        <p className="setting-note">이 기기의 알림도 함께 꺼져요. 기록은 그대로 남아 있어요.</p>
        {error && <p role="alert" className="form-message error">{error}</p>}
        <button type="button" className="primary-button" disabled={busy} onClick={() => void logout()}>{busy ? "로그아웃 중…" : "로그아웃하기"}</button>
      </SettingSheet>}
      {photoFile && <PhotoPicker file={photoFile} onClose={() => setPhotoFile(null)} onSave={async photo => { await onPhotoChange(photo); setProfileMessage("프로필 사진을 저장했어요."); }} />}
      {sheet === "password" && onPasswordChange && <PasswordSheet username={username} onClose={closeSheet} onChange={onPasswordChange} />}
    </div>
  );
}

/** The way to the nickname tags: choosing, evolving and discarding them all live there. */
function TagRow({ onOpen }: { onOpen: () => void }) {
  const shop = useShop();
  const latest = useRef(shop);
  latest.current = shop;
  useEffect(() => { void latest.current.refresh("tag").catch(() => {}); }, []);
  if (!shop.canPurchase) return null;
  return <section className="card setting-list" aria-label="내 별명 태그">
    <SettingRow label="별명 태그 인벤토리" value={shop.tags ? `${shop.tags.tags.length}개` : undefined} onClick={onOpen} />
  </section>;
}
