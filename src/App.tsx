import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal, flushSync } from "react-dom";
import { lazyScreen, ScreenLoadBoundary } from "./components/ScreenLoadBoundary";
import type {
  BootstrapResponse,
  AttendanceState,
  CommutePoint,
  GameId,
  GameResponse,
  User,
  LedgerEntry,
  ShopState,
  KujiResponse,
  CatchmindSummary,
  ClawSummary,
  ClawCollection,
  FreeThrowSummary,
  ArcadeSummary,
  BingoSummary,
  ToiletSummary,
  SantaSummary,
  SubwaySummary,
  LottoNotice,
  LaunchGiftResponse, AuthResponse, LuckPhotoResponse, TagResponse, NicknameTagView, AchievementsResponse,
} from "../shared/types";
import { normalizeNickname } from "../shared/profile";
import type { AdminState, AdminBingoConfig, AdminClawConfig, PredictionRules } from "../shared/admin";
import { createAdminPreview, savePreviewGame, savePreviewClaw, savePreviewBingo, savePreviewOperation, savePreviewSwitch } from "./admin-preview";
import { SWITCHES, isSwitchGame, switchGameName, type SwitchId } from "../shared/game-switches";
import { stockInfo } from "../shared/stocks";
import { GameOff } from "./components/GameOff";
import { DesktopBrand } from "./components/DesktopBrand";
import { NotificationToast } from "./NotificationToast";
import { unreadNoticeCount } from "./notices-unread";
import { NOTICES_PATH } from "./screens/notices-path";
import { previewNotificationSummary } from "./notifications-preview";
import { FEATURES, PREDICTION_IDS, PREDICTION_REWARDS } from "../shared/balance";
import { ANSWER_LIMIT_MS, ApiFailure, GAME_PAUSED_EVENT, api, accountChanged as isAccountChanged } from "./api";
import { applyAppUpdate, watchAppUpdate } from "./app-update";
import { onReturn, pollEvery } from "./attention";
import { markLottoSeen, markViewedLottoDraw } from "./lotto-notice";
import { reduced, toast } from "./motion";
import { passTo, settleIn, type Passage } from "./passage";
import { roomAt, visitPath, VISITS_PATH } from "./myroom/invite";
import { RoomSound } from "./myroom/sound";
import { cameFrom, moveTo, openedFrom, settleScroll, startScrollMemory } from "./scroll-memory";
import { navigationHandled } from "./useNavigationGuard";
import { isIos } from "./input-zoom";
import { ProfileDirectoryProvider, CharacterProvider, CharacterSprite, TabBar, tabs, readLegacyCharacter, clearLegacyCharacter, choosePreviewCharacter } from "./components/UI";
import { AttendanceProvider, clearLegacyAttendance, usePreviewAttendance } from "./attendance";
import { defaultCharacter, type ArtKey } from "../shared/characters";
import { PredictionGame } from "./components/PredictionGame";
import { ClawProvider } from "./claw-state";
import { previewClawSummary } from "./claw-summary";
import { previewFreeThrowSummary } from "./freethrow/summary";
import { isOlympicsPath, olympicsDepth } from "./olympics/path";
import { previewOlympicsSummary } from "./olympics/summary";
import type { OlympicsSummary } from "../shared/olympics/types";
import { previewSantaSummary } from "./santa/summary";
import { previewSubwaySummary } from "./subway/summary";
import { previewArcadeSummary } from "./arcade/summary";
import { isVaultId, type VaultResponse } from "../shared/vault";
import type { VaultPreview } from "./vault/preview";
import { previewVaultSummary } from "./vault/summary";
import { isQuizId, type QuizResponse } from "../shared/quiz";
import type { QuizPreview } from "./quiz/preview";
import type { SnackResponse } from "../shared/snack";
import type { SnackPreview } from "./snack/preview";
import { previewSnackSummary } from "./snack/summary";
import { previewQuizSummary } from "./quiz/summary";
import { yachtSummary, type YachtSummary } from "../shared/yacht";
import { previewBingoSummary } from "./bingo-summary";
import { previewToiletSummary } from "./toilet-summary";
import { ARCADE_GAMES, type ArcadeGame } from "../shared/balance";
import {
  previewGame,
  previewCommuteResult,
  previewLeave,
  previewName,
  type CommutePreview,
  previewGold,
  previewLastWeek,
  previewLedger,
  previewScores,
  previewViewer,
} from "./sample";
import { useDesktop } from "./desktop/viewport";
import { DesktopHeaderSkeleton, DesktopSkeleton } from "./desktop/Skeleton";
import { DesktopGameInfo, gameInfo } from "./desktop/gameInfo";
import { Home, type HomeData } from "./screens/Home";
import { PlayTab } from "./screens/PlayTab";
import { ShopProvider } from "./shop";
import { CatchmindProvider } from "./catchmind";
import { LaunchGiftProvider, StockNotice } from "./launch-gift";
import { RankResultDialog } from "./rank-result";
import type { RankResult } from "../shared/ranking-rewards";
import { createPreviewStockClient, previewStockHome, resetPreviewStock, type StockClient } from "./stock-preview";
import { previewStockOrders, stockOrders } from "./stock-orders";
import type { AchievementClient } from "./screens/Achievements";
import { createPreviewAchievements } from "./achievements-preview";
import { ACHIEVEMENTS_PATH } from "../shared/achievements";
import { Segmented, segmentPanel, TabHeader } from "./components/UI";

const Attendance = lazyScreen(() => import("./screens/Attendance").then(module => ({ default: module.Attendance })));
const Profile = lazyScreen(() => import("./screens/Profile").then(module => ({ default: module.Profile })));
const Ranking = lazyScreen(() => import("./screens/Ranking").then(module => ({ default: module.Ranking })));
const Lotto = lazyScreen(() => import("./screens/Shop").then(module => ({ default: module.Lotto })));
const DesktopHeader = lazyScreen(() => import("./desktop/Header").then(m => ({ default: m.DesktopHeader })));
const DesktopHome = lazyScreen(() => import("./desktop/Dashboard").then(m => ({ default: m.DesktopHome })));
const DesktopGames = lazyScreen(() => import("./desktop/Dashboard").then(m => ({ default: m.DesktopGames })));
const SideCards = lazyScreen(() => import("./desktop/Dashboard").then(m => ({ default: m.SideCards })));
const ShopMain = lazyScreen(() => import("./screens/Shop").then(module => ({ default: module.ShopMain })));
const Speetto = lazyScreen(() => import("./screens/Shop").then(module => ({ default: module.Speetto })));
const Slot = lazyScreen(() => import("./screens/Slot").then(module => ({ default: module.Slot })));
const NicknameTagShop = lazyScreen(() => import("./screens/NicknameTagShop").then(module => ({ default: module.NicknameTagShop })));
const SnackController = lazyScreen(() => import("./snack/controller"));
const Kuji = lazyScreen(() => import("./screens/Kuji").then(module => ({ default: module.Kuji })));
const Catchmind = lazyScreen(() => import("./screens/Catchmind").then(module => ({ default: module.Catchmind })));
const CatchmindGallery = lazyScreen(() => import("./screens/CatchmindGallery").then(module => ({ default: module.CatchmindGallery })));
const Achievements = lazyScreen(() => import("./screens/Achievements").then(module => ({ default: module.Achievements })));
// The operator's tools live on the tabs they belong to; one chunk, loaded only for an operator.
const AdminGames = lazyScreen(() => import("./screens/Admin").then(module => ({ default: module.AdminGames })));
const CommuteLocation = lazyScreen(() => import("./screens/CommuteLocation"));
const AdminShop = lazyScreen(() => import("./screens/Admin").then(module => ({ default: module.AdminShop })));
const AdminNotice = lazyScreen(() => import("./screens/Admin").then(module => ({ default: module.AdminNotice })));
const AdminPhotos = lazyScreen(() => import("./screens/Admin").then(module => ({ default: module.AdminPhotos })));
const Notifications = lazyScreen(() => import("./screens/Notifications").then(module => ({ default: module.Notifications })));
const Chat = lazyScreen(() => import("./screens/Chat").then(module => ({ default: module.Chat })));
const Claw = lazyScreen(() => import("./screens/Claw").then(module => ({ default: module.Claw })));
const DollBook = lazyScreen(() => import("./screens/DollBook").then(module => ({ default: module.DollBook })));
const Vault = lazyScreen(() => import("./screens/Vault").then(module => ({ default: module.Vault })));
const Quiz = lazyScreen(() => import("./screens/Quiz").then(module => ({ default: module.Quiz })));
const BungeoGame = lazyScreen(() => import("./bungeo/BungeoGame"));
const Yacht = lazyScreen(() => import("./screens/Yacht").then(module => ({ default: module.Yacht })));
const Bingo = lazyScreen(() => import("./screens/Bingo").then(module => ({ default: module.Bingo })));
const Toilet = lazyScreen(() => import("./screens/Toilet").then(module => ({ default: module.Toilet })));
const Curling = lazyScreen(() => import("./screens/Curling").then(module => ({ default: module.Curling })));
const Penalty = lazyScreen(() => import("./screens/Penalty").then(module => ({ default: module.Penalty })));
const FreeThrow = lazyScreen(() => import("./screens/FreeThrow").then(module => ({ default: module.FreeThrow })));
const Olympics = lazyScreen(() => import("./olympics/Olympics").then(module => ({ default: module.Olympics })));
const Santa = lazyScreen(() => import("./screens/Santa").then(module => ({ default: module.Santa })));
const Subway = lazyScreen(() => import("./screens/Subway").then(module => ({ default: module.Subway })));
const EscapeGame = lazyScreen(() => import("./escape/EscapeGame"));
const Mystery = lazyScreen(() => import("./screens/Mystery").then(module => ({ default: module.Mystery })));
const StockMarket = lazyScreen(() => import("./screens/Stock").then(module => ({ default: module.StockMarket })));
const StockDetail = lazyScreen(() => import("./screens/Stock").then(module => ({ default: module.StockDetail })));
const StockNews = lazyScreen(() => import("./screens/Stock").then(module => ({ default: module.StockNews })));
const MyRoom = lazyScreen(() => import("./myroom/MyRoom"));
const ReportedPhotos = lazyScreen(() => import("./myroom/ReportedPhotos"));
const Visits = lazyScreen(() => import("./myroom/Visits"));
const VisitRoom = lazyScreen(() => import("./myroom/VisitRoom"));
const Invited = lazyScreen(() => import("./myroom/Invited"));
/** A doll can be brought along to be put on show: /myroom/dolls/15. The room drops that from the address again. */
const ROOM_PATH = "/myroom", bringPath = (doll: number) => `${ROOM_PATH}/dolls/${doll}`, broughtTo = (path: string) => Number(/^\/myroom\/dolls\/(\d+)$/.exec(path)?.[1]) || undefined;
const DOLLS_PATH = "/play/claw/dolls", REPORTED_PATH = "/admin/photos";
const COMMUTE_LOCATION_PATH = "/admin/commute-location";

/** Which file draws a screen. Home, the games tab and the predictions are part of the app itself. */
const files: [RegExp, { fetch: () => Promise<unknown> }][] = [
  [/^\/admin\/commute-location$/, CommuteLocation],
  [/^\/games\/achievements$/, Achievements], [/^\/ranking$/, Ranking], [/^\/shop$/, ShopMain], [/^\/profile$/, Profile],
  [/^\/attendance$/, Attendance], [/^\/notifications/, Notifications], [/^\/chat$/, Chat], [/^\/myroom(\/dolls\/\d+)?$/, MyRoom], [/^\/myroom\/visits$/, Visits], [/^\/myroom\/visit\//, VisitRoom], [/^\/admin\/photos$/, ReportedPhotos],
  [/^\/shop\/lotto$/, Lotto], [/^\/shop\/speetto$/, Speetto], [/^\/shop\/slot$/, Slot], [/^\/shop\/tag/, NicknameTagShop],
  [/^\/stock$/, StockMarket], [/^\/stock\/news$/, StockNews], [/^\/stock\/[A-Z]{4}$/, StockDetail],
  [/^\/(play|shop)\/kuji$/, Kuji], [/^\/play\/snack$/, SnackController], [/^\/play\/catchmind$/, Catchmind], [/^\/play\/catchmind\/gallery$/, CatchmindGallery],
  [/^\/play\/claw$/, Claw], [/^\/play\/claw\/dolls$/, DollBook], [/^\/play\/vault/, Vault], [/^\/play\/quiz/, Quiz], [/^\/play\/bungeo$/, BungeoGame], [/^\/play\/yacht/, Yacht], [/^\/play\/bingo$/, Bingo],
  [/^\/play\/toilet$/, Toilet], [/^\/play\/curling$/, Curling], [/^\/play\/penalty$/, Penalty], [/^\/play\/freethrow$/, FreeThrow],
  [/^\/olympics(\/|$)/, Olympics], [/^\/play\/santa$/, Santa], [/^\/play\/subway$/, Subway], [/^\/play\/escape$/, EscapeGame], [/^\/play\/mystery$/, Mystery],
];
/** How long the old screen waits for the new one's file before a placeholder takes over. */
const PATIENCE_MS = 200;

const currentRoute = () => window.location.hash.slice(1) || "/";
/** The app's own path: the preview keeps its screens under /preview. */
const pathOf = (route: string) => route.replace(/^\/preview(?=\/|$)/, "") || "/";
const isTab = (path: string) => tabs.some(tab => tab.path === path);
/** The route navigate() is on its way to, until its hashchange arrives. */
let heading: string | null = null;
function navigate(path: string) {
  // The tab already open: nothing changes, so take the player back to its top.
  if (path === currentRoute()) window.scrollTo({ top: 0 });
  else heading = path;
  window.location.hash = path;
}
function useRoute() {
  const [route, setRoute] = useState(currentRoute);
  /** How the screen on show came in. None: it was there from the start, or the phone moved it itself. */
  const passage = useRef<Passage | null>(null);
  useEffect(() => {
    const stopMemory = startScrollMemory(currentRoute());
    let from = currentRoute(), swiped = false;
    /** The change still waiting for its file or for the browser's next frame. */
    let waiting: (() => void) | null = null;
    // Going back by a swipe: the phone has already slid the old screen away.
    const popped = (event: PopStateEvent) => { swiped = !navigationHandled(event) && event.hasUAVisualTransition === true; };
    const changed = (event: HashChangeEvent) => {
      if (navigationHandled(event)) { heading = null; return; }
      // Two moves in a row: the first one's screen takes its place at once, so
      // that the position noted for it is its own.
      if (waiting) flushSync(waiting);
      const next = currentRoute(), inApp = heading === next;
      moveTo(next, { inApp, tab: isTab(pathOf(next)) });
      heading = null;
      const how = swiped || (!inApp && isIos(navigator)) ? null : passageBetween(pathOf(from), pathOf(next));
      from = next;
      swiped = false;
      const show = () => {
        if (waiting !== show) return;
        waiting = null;
        passage.current = how;
        setRoute(next);
      };
      waiting = show;
      let begun = false;
      const begin = () => {
        if (begun || waiting !== show) return;
        begun = true;
        if (how) passTo(how, show); else show();
      };
      const file = files.find(([path]) => path.test(pathOf(next)))?.[1];
      if (!file) { begin(); return; }
      const late = setTimeout(begin, PATIENCE_MS);
      const ready = () => { clearTimeout(late); begin(); };
      file.fetch().then(ready, ready);
    };
    window.addEventListener("popstate", popped);
    window.addEventListener("hashchange", changed);
    return () => { waiting = null; window.removeEventListener("popstate", popped); window.removeEventListener("hashchange", changed); stopMemory(); };
  }, []);
  // Before the first paint of the new screen, so it never shows at the wrong place.
  const drawn = useRef(route);
  useLayoutEffect(() => {
    if (drawn.current === route) return;
    drawn.current = route;
    settleScroll();
  }, [route]);
  return [route, passage] as const;
}
const previewUser: User = {
  id: "preview",
  username: "yeseo",
  displayName: "yeseo",
  photoVersion: null,
  role: "player",
  gold: previewGold,
  weeklyScore: previewScores.yeseo,
  character: null,
  tag: null,
};
function PreviewPrediction({ id, scene, rules, me, back, onAchievements }: {
  id: GameId; scene?: CommutePreview; rules?: PredictionRules; me: User; back: () => void; onAchievements: () => void;
}) {
  const viewer = previewViewer(id, scene);
  const [game, setGame] = useState(() => previewGame(id, rules, scene));
  const time = id !== "commute" ? "09:12:36" : scene === "author" ? "08:30:10" : scene === "result" ? "18:00:00" : "08:23:22";
  const [offset] = useState(() => Date.parse(`${game.roundDate}T${time}+09:00`) - Date.now());
  const now = () => new Date(Date.now() + offset);
  return <PredictionGame game={game} user={{ ...me, username: viewer, displayName: viewer === me.username ? me.displayName : previewName(viewer) }}
    serverTime={now().toISOString()} demo onBack={back} onAchievements={onAchievements}
    onSave={async () => {}} onWake={async () => {}} onCheckLocation={async () => ({ inside: true })}
    onCommute={async ({ method }) => {
      const answer = new Date(now().getTime() + 9 * 3_600_000).toISOString().slice(11, 19);
      setGame({ ...game, answer, answerEntered: true, arrivalMethod: method, canEditAnswer: false, canTakeLeave: false, canReveal: true });
    }}
    onLeave={async () => setGame(previewLeave(game))}
    onReveal={async () => {
      if (id === "commute" && game.answer) setGame({ ...previewCommuteResult(game), revealedAt: now().toISOString() });
    }} />;
}
const emptyCatchmind: CatchmindSummary = { roundId: null, status: "idle", drawer: null, turn: null, wrongCount: 0, winner: null, winnerScored: false, answer: null };
function previewHome(vault = previewVaultSummary(), quiz = previewQuizSummary(), snack = previewSnackSummary()): HomeData {
  return {
    userId: previewUser.id,
    username: previewUser.username,
    displayName: previewUser.displayName,
    attendanceKey: "preview",
    gold: previewGold,
    players: Object.entries(previewScores).map(([username, weeklyScore]) => ({
      id: username === previewUser.username ? previewUser.id : username, username,
      displayName: username,
      weeklyScore,
    })),
    games: PREDICTION_IDS.map((id) => previewGame(id)),
    kuji: null,
    snack,
    stock: null,
    catchmind: emptyCatchmind,
    claw: previewClawSummary(),
    freethrow: previewFreeThrowSummary(),
    olympics: previewOlympicsSummary(),
    santa: previewSantaSummary(),
    subway: previewSubwaySummary(),
    arcade: { curling: previewArcadeSummary("curling"), penalty: previewArcadeSummary("penalty") },
    vault,
    quiz,
    bingo: previewBingoSummary(),
    yacht: yachtSummary(null, previewUser.id),
    toilet: previewToiletSummary(),
    lottoNotice: null,
    gamesOff: [],
    unreadNotifications: previewNotificationSummary(previewUser.id).unread,
    chatVersion: 0,
    serverTime: new Date().toISOString(),
  };
}
function homeData(data: BootstrapResponse): HomeData {
  return {
    userId: data.user.id,
    username: data.user.username,
    displayName: data.user.displayName,
    attendanceKey: data.user.username,
    gold: data.user.gold,
    players: data.players,
    games: data.games,
    kuji: data.kuji,
    snack: data.snack,
    catchmind: data.catchmind,
    claw: data.claw,
    freethrow: data.freethrow,
    olympics: data.olympics ?? null,
    santa: data.santa,
    subway: data.subway,
    arcade: data.arcade,
    vault: data.vault,
    quiz: data.quiz,
    bingo: data.bingo,
    yacht: data.yacht,
    toilet: data.toilet,
    lottoNotice: data.lottoNotice,
    stock: data.stock,
    gamesOff: data.gamesOff ?? [],
    unreadNotifications: data.notifications.unread,
    chatVersion: data.chatVersion ?? 0,
    serverTime: data.serverTime,
  };
}
/** Navigation depth: tab pages 0, sub-pages 1, what those open (a stock, the gallery) 2. */
function depthOf(path: string) {
  if (path.startsWith("/myroom/visit/")) return 3;
  if (isOlympicsPath(path)) return olympicsDepth(path);
  if (/^\/stock\/./.test(path) || path === VISITS_PATH || path === "/play/catchmind/gallery" || path === DOLLS_PATH || path.startsWith("/play/quiz/")) return 2;
  if (tabs.some((t) => t.path === path) || path === ACHIEVEMENTS_PATH) return 0;
  return path === "/login" ? 0 : 1;
}
/** Screens that lie side by side, from left to right. */
const ROW: string[] = ["/", "/games", ACHIEVEMENTS_PATH, "/ranking", "/shop", "/profile", "/notifications", NOTICES_PATH, "/shop/tag", "/shop/tag/inventory"];
function passageBetween(from: string, to: string): Passage | null {
  // An incident report only opens a window over the vault.
  if (from.startsWith("/play/vault") && to.startsWith("/play/vault")) return null;
  const deeper = depthOf(to) - depthOf(from);
  if (deeper) return { how: deeper > 0 ? "rise" : "drop" };
  const [old, next] = [ROW.indexOf(from), ROW.indexOf(to)];
  return old < 0 || next < 0 ? { how: "appear" } : { how: "turn", side: next > old ? 1 : -1 };
}
/** Sits inside the loading boundary, so it is the screen itself that comes in and not its placeholder. */
function Arrival({ path, passage, screen, children }: { path: string; passage: RefObject<Passage | null>; screen: RefObject<HTMLElement | null>; children: ReactNode }) {
  const drawn = useRef(path);
  useLayoutEffect(() => {
    if (drawn.current === path) return;
    drawn.current = path;
    if (!passage.current || !screen.current) return;
    const motions = settleIn(screen.current, passage.current);
    return () => motions.forEach(motion => motion?.cancel());
  }, [path]);
  return children;
}
/** The colour painted at the top of the app column, for the phone's status bar. */
function topColor(shell: Element): string {
  const rect = shell.getBoundingClientRect();
  // Once the page is scrolled under its bar, the colour is still the one behind the bar's own place.
  // On a computer the bar reaches the top a frame late, and a button passing there would lend it its colour.
  const bar = shell.querySelector(".game-toolbar-slot, .tab-header-mark");
  let el = bar && bar.getBoundingClientRect().top < 0 ? bar : document.elementFromPoint(rect.left + rect.width / 2, Math.max(rect.top, 0) + 1);
  for (; el && el !== document.documentElement; el = el.parentElement) {
    const style = getComputedStyle(el);
    // A gradient counts by its first stop unless that stop is see-through.
    const stop = style.backgroundImage.match(/rgba?\([^)]*\)/)?.[0];
    if (stop && !/,\s*0\)$/.test(stop)) return stop;
    if (!/rgba\(0, 0, 0, 0\)|transparent/.test(style.backgroundColor)) return style.backgroundColor;
  }
  return "#FFF9EE";
}
/** Sets theme-color so an installed iPhone app repaints its status bar. iOS
 * reads the colour when a navigation happens (a hash change counts) and can
 * ignore a later attribute change, so the tag is replaced with a new one and
 * the current entry is re-stamped, which makes it read the colour again. */
function applyThemeColor(color: string) {
  const current = document.querySelector('meta[name="theme-color"]');
  if (current?.getAttribute("content") === color) return;
  const next = document.createElement("meta");
  next.name = "theme-color";
  next.content = color;
  if (current) current.replaceWith(next);
  else document.head.appendChild(next);
  try { history.replaceState(history.state, "", location.href); } catch { /* sandboxed frames */ }
}
/** Keeps theme-color and the page background behind the status bar in step
 * with the top of the current screen, so the bar blends into the hero. */
function useStatusBarColor(screen: { current: HTMLElement | null }, path: string) {
  useEffect(() => {
    const node = screen.current;
    if (!node) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const shell = node.closest(".app-shell");
        if (!shell) return;
        const color = topColor(shell);
        applyThemeColor(color);
        document.documentElement.style.setProperty("--top-color", color);
      });
    };
    update();
    // Again once the new screen has come in, and whenever the
    // screen changes its own backgrounds (character swap, claw win…).
    const settle = setTimeout(update, 460);
    const observer = new MutationObserver(update);
    observer.observe(node, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style"] });
    return () => {
      clearTimeout(settle);
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [screen, path]);
}
function Skeleton() {
  return (
    <div className="skeleton-page" role="status" aria-label="불러오는 중">
      <div className="skeleton-hero" />
      {[0, 1, 2, 3].map((i) => (
        <div className="skeleton-card" key={i} style={{ animationDelay: `${i * 35}ms` }}>
          <i />
          <span>
            <b />
            <b />
          </span>
        </div>
      ))}
    </div>
  );
}
function Login({
  onLogin,
  online,
}: {
  onLogin: (username: string, password: string) => Promise<void>;
  online: boolean;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await onLogin(username.trim(), password);
    } catch (e) {
      setError(e instanceof Error ? e.message : "로그인하지 못했어요.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login-page">
      <div className="login-hero">
        <h1 className="wordmark">
          예굼방 아케이드<span>3</span>
        </h1>
        <p className="login-intro">조금 더 가까워지는 우리만의 작은 놀이터.</p>
        <div className="login-characters" aria-hidden="true">
          <CharacterSprite username="min" state="idle" />
          <CharacterSprite username="yeseo" state="idle" />
          <CharacterSprite username="siwon" state="idle" />
        </div>
      </div>
      <form className="login-form" onSubmit={submit}>
        <label className="field-label">
          아이디
          <input
            autoComplete="username"
            name="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="아이디를 입력해 주세요"
            required
            maxLength={32}
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        <label className="field-label">
          비밀번호
          <span className="password-field">
            <input
              aria-label="비밀번호"
              autoComplete="current-password"
              name="password"
              type={show ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="비밀번호를 입력해 주세요"
              required
              maxLength={128}
            />
            {password && (
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                aria-label={show ? "비밀번호 숨기기" : "비밀번호 보기"}
              >
                {show ? "숨김" : "보기"}
              </button>
            )}
          </span>
        </label>
        {error && (
          <p className="form-message error" role="alert">
            {error}
          </p>
        )}
        <button className="primary-button" disabled={busy || !online}>
          {busy ? "들어가는 중…" : "예굼방 들어가기"}
        </button>
        <button
          className="text-button"
          type="button"
          onClick={() => navigate("/preview")}
        >
          먼저 체험해 보기
        </button>
      </form>
    </div>
  );
}
export default function App() {
  const [route, passage] = useRoute();
  const [data, setData] = useState<BootstrapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState("");
  const [online, setOnline] = useState(navigator.onLine);
  // A newer version was published while this page stayed open.
  const [updateReady, setUpdateReady] = useState(false);
  useEffect(() => watchAppUpdate(() => setUpdateReady(true)), []);
  const [stockNoticeOpen, setStockNoticeOpen] = useState(false);
  const [previewAdmin, setPreviewAdmin] = useState(() => route.startsWith("/preview/admin"));
  const [previewAdminState, setPreviewAdminState] = useState(createAdminPreview);
  const [previewCompany, setPreviewCompany] = useState<CommutePoint | null>(null);
  const previewAdminStateRef = useRef(previewAdminState);
  previewAdminStateRef.current = previewAdminState;
  const [adminData, setAdminData] = useState<{ owner: string; state: AdminState } | null>(null);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const adminGeneration = useRef(0);
  const [previewProfile, setPreviewProfile] = useState<{ displayName: string; photoVersion: number | null; photoUrl: string | null }>({ displayName: previewUser.displayName, photoVersion: null, photoUrl: null });
  const previewPhotoCounter = useRef(0);
  const [previewShop, setPreviewShop] = useState<{ gold: number; score: number; ledger: LedgerEntry[]; lottoNotice: LottoNotice | null; tag: NicknameTagView | null }>({ gold: previewGold, score: 0, ledger: [], lottoNotice: null, tag: null });
  const [previewCatchmind, setPreviewCatchmind] = useState<{ summary: CatchmindSummary; gold: number; score: number; ledger: LedgerEntry[] }>({ summary: emptyCatchmind, gold: 0, score: 0, ledger: [] });
  const [previewFreeThrow, setPreviewFreeThrow] = useState<{ summary: FreeThrowSummary; gold: number; score: number; ledger: LedgerEntry[] }>(() => ({ summary: previewFreeThrowSummary(), gold: 0, score: 0, ledger: [] }));
  const [previewSanta, setPreviewSanta] = useState<{ summary: SantaSummary; gold: number; score: number; ledger: LedgerEntry[] }>(() => ({ summary: previewSantaSummary(), gold: 0, score: 0, ledger: [] }));
  const [previewOlympic, setPreviewOlympic] = useState<OlympicsSummary>(() => previewOlympicsSummary());
  const [previewSubway, setPreviewSubway] = useState<{ summary: SubwaySummary; gold: number; ledger: LedgerEntry[] }>(() => ({ summary: previewSubwaySummary(), gold: 0, ledger: [] }));
  const [previewVault, setPreviewVault] = useState<VaultPreview | null>(null);
  const [previewSnack, setPreviewSnack] = useState<SnackPreview | null>(null);
  const [previewQuiz, setPreviewQuiz] = useState<QuizPreview | null>(null);
  const [previewSingleLedger, setPreviewSingleLedger] = useState<LedgerEntry[]>([]);
  const [previewYachtState, setPreviewYachtState] = useState<{ summary: YachtSummary; score: number; ledger: LedgerEntry[] }>(() => ({ summary: yachtSummary(null, previewUser.id), score: 0, ledger: [] }));
  const [previewBingoState, setPreviewBingoState] = useState<{ summary: BingoSummary; score: number; ledger: LedgerEntry[] }>(() => ({ summary: previewBingoSummary(), score: 0, ledger: [] }));
  const [previewToiletState, setPreviewToiletState] = useState<{ summary: ToiletSummary; score: number; ledger: LedgerEntry[] }>(() => ({ summary: previewToiletSummary(), score: 0, ledger: [] }));
  /** Curling and penalty previews keep the same shape as the free throw's, one entry per game. */
  const [previewArcade, setPreviewArcade] = useState<Record<ArcadeGame, { summary: ArcadeSummary; gold: number; score: number; ledger: LedgerEntry[] }>>(() =>
    Object.fromEntries(ARCADE_GAMES.map(game => [game, { summary: previewArcadeSummary(game), gold: 0, score: 0, ledger: [] }])) as never);
  const [previewClaw, setPreviewClaw] = useState<{ summary: ClawSummary; gold: number; score: number; ledger: LedgerEntry[]; collection: ClawCollection }>(() => ({ summary: previewClawSummary(), gold: 0, score: 0, ledger: [], collection: { counts: {} } }));
  const [previewStock, setPreviewStock] = useState<{ gold: number; ledger: LedgerEntry[] }>({ gold: 0, ledger: [] });
  const [previewAchievementGold, setPreviewAchievementGold] = useState(0);
  const previewAchievementGoldRef = useRef(0);
  previewAchievementGoldRef.current = previewAchievementGold;
  const [previewAchievements, setPreviewAchievements] = useState<AchievementClient>(() => createPreviewAchievements(delta => setPreviewAchievementGold(value => value + delta), () => previewGoldRef.current));
  const previewGoldRef = useRef(0);
  const previewAdminRef = useRef(false);
  const [previewStockClient] = useState(() => createPreviewStockClient({
    gold: () => previewGoldRef.current,
    canTrade: () => !previewAdminRef.current,
    spend: (amount, reason) => {
      previewGoldRef.current -= amount;
      const entry: LedgerEntry = { id: crypto.randomUUID(), currency: "gold", amount: -amount, reason, createdAt: new Date().toISOString() };
      setPreviewStock(current => ({ gold: current.gold - amount, ledger: [entry, ...current.ledger] }));
    },
  }));
  const demo = route.startsWith("/preview");
  const commuteScene = route.match(/^\/preview\/game\/commute\/(author|result)$/)?.[1] as CommutePreview | undefined;
  const adminDemo = demo && !commuteScene && (previewAdmin || route.startsWith("/preview/admin"));
  const adminAllowed = adminDemo || !demo && data?.user.role === "admin";
  const adminOwner = !demo && data?.user.role === "admin" ? data.user.id : null;
  useEffect(() => {
    if (!demo) setPreviewAdmin(false);
    else if (route.startsWith("/preview/admin")) setPreviewAdmin(true);
  }, [demo, route]);
  const previewAttendance = usePreviewAttendance(demo);
  useLayoutEffect(() => {
    if (demo) {
      setPreviewAdminState(createAdminPreview());
      setPreviewCompany(null);
      setPreviewShop({ gold: previewGold, score: 0, ledger: [], lottoNotice: null, tag: null });
      setPreviewClaw({ summary: previewClawSummary(), gold: 0, score: 0, ledger: [], collection: { counts: {} } });
      setPreviewStock({ gold: 0, ledger: [] });
      setPreviewAchievementGold(0);
      setPreviewAchievements(createPreviewAchievements(delta => setPreviewAchievementGold(value => value + delta), () => previewGoldRef.current));
      resetPreviewStock();
    }
  }, [demo]);
  // A refresh may commit only while its generation is current. Mutations
  // invalidate older reads and pause polling until their state is applied.
  const requestGeneration = useRef(0);
  const pendingMutations = useRef(0);
  const mutationQueue = useRef<Promise<unknown>>(Promise.resolve());
  const serverClockOffset = useRef(0);
  const activeUserId = useRef<string | null>(null);
  const lastAlarmRead = useRef<{ owner: string; unread: number; serverTime: string } | null>(null);
  const acceptBootstrap = useCallback((next: BootstrapResponse) => {
    const read = lastAlarmRead.current;
    if (read && (read.owner !== next.user.id || read.serverTime < next.serverTime)) lastAlarmRead.current = null;
    // An earlier bootstrap can finish after either kind of read receipt.
    // Keep general alarms separate from the monotonic set of opened notices.
    const notifications = lastAlarmRead.current ? { ...next.notifications, unread: lastAlarmRead.current.unread } : next.notifications;
    setData(current => current?.user.id === next.user.id
      ? { ...next, notifications, noticesRead: [...new Set([...current.noticesRead, ...next.noticesRead])] } : next);
  }, []);
  const catchmindReauthPending = useRef(false);
  const [catchmindEpoch, setCatchmindEpoch] = useState(0);
  const completeCatchmindReauth = useCallback(() => {
    if (!catchmindReauthPending.current) return;
    catchmindReauthPending.current = false;
    setCatchmindEpoch(value => value + 1);
  }, []);
  const characterImports = useRef(new Set<string>());
  const lastBootstrapSuccessAt = useRef(-Infinity);
  // Only the current generation can pause polling. An invalidated request may
  // remain on the network after a mutation or account switch. Polling waits for
  // it until `until` at most: timers stop while a phone sleeps, so the request's
  // own time limit cannot tell that its answer is long overdue.
  const pendingBootstrap = useRef<{ generation: number; until: number } | null>(null);
  const latestData = useRef(data);
  latestData.current = data;
  const latestRoute = useRef(route);
  latestRoute.current = route;
  const historyNeedsRefresh = useRef(false);
  const refresh = useCallback(async (summaryFor?: BootstrapResponse) => {
    if (pendingMutations.current) return null;
    const generation = ++requestGeneration.current;
    const current = () => generation === requestGeneration.current;
    const waiting = () => { pendingBootstrap.current = { generation, until: Date.now() + ANSWER_LIMIT_MS }; };
    waiting();
    try {
      const response = summaryFor ? await api.bootstrapSummary(summaryFor.user.id) : await api.bootstrap();
      if (!current()) return null;
      const partial = response.ledger === undefined;
      const useSummary = partial && summaryFor?.user.id === response.user.id && latestRoute.current !== "/profile";
      const readAll = () => { waiting(); return api.bootstrap(); };
      const next: BootstrapResponse = response.ledger !== undefined ? response : useSummary && summaryFor
        ? { ...response, ledger: summaryFor.ledger, dailyScores: summaryFor.dailyScores }
        : await readAll();
      if (!current()) return null;
      historyNeedsRefresh.current = useSummary;
      lastBootstrapSuccessAt.current = Date.now();
      serverClockOffset.current = Date.parse(next.serverTime) - Date.now();
      activeUserId.current = next.user.id;
      clearLegacyAttendance(next.user.username);
      completeCatchmindReauth();
      acceptBootstrap(next);
      setBootError("");
      return next;
    } catch (e) {
      if (!current()) return null;
      if (e instanceof ApiFailure && e.status === 401) {
        activeUserId.current = null;
        setData(null);
        setBootError("");
      } else {
        setBootError(e instanceof Error ? e.message : "불러오지 못했어요.");
      }
      return null;
    } finally {
      if (pendingBootstrap.current?.generation === generation) pendingBootstrap.current = null;
      if (current()) setLoading(false);
    }
  }, [completeCatchmindReauth, acceptBootstrap]);
  useEffect(() => {
    if (demo) { setLoading(false); return; }
    void refresh();
    return () => {
      requestGeneration.current += 1;
    };
  }, [refresh, demo]);
  useEffect(() => {
    const on = () => {
      setOnline(true);
      if (!demo) void refresh();
    };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, [refresh, demo]);
  // One stay on a play screen. A game switched off during the stay keeps its
  // screen, so a set under way can end and its result be read; the closed sign
  // comes up on the next visit, or as soon as the server refuses a play.
  const stay = useRef({ key: "", seenOn: false, refused: false });
  useEffect(() => {
    // The operator switched a game off while this screen was open: read which.
    if (demo) return;
    const paused = () => { stay.current.refused = true; void refresh(); };
    window.addEventListener(GAME_PAUSED_EVENT, paused);
    return () => window.removeEventListener(GAME_PAUSED_EVENT, paused);
  }, [refresh, demo]);
  useEffect(() => {
    if (!demo && route === "/profile" && historyNeedsRefresh.current) void refresh();
  }, [demo, route, refresh]);
  // Rapid tab switches and a still-pending read must not create extra requests.
  const catchUp = useCallback(() => {
    const pending = pendingBootstrap.current;
    if (pending?.generation === requestGeneration.current && Date.now() < pending.until) return;
    if (document.visibilityState === "visible" && navigator.onLine && Date.now() - lastBootstrapSuccessAt.current >= 10000)
      void refresh(latestRoute.current === "/profile" ? undefined : latestData.current ?? undefined);
  }, [refresh]);
  // An escape run lasts many minutes with no poll: read once on the way out.
  const escaping = !demo && route === "/play/escape";
  useEffect(() => {
    if (escaping) return () => { if (latestData.current) catchUp(); };
  }, [escaping, catchUp]);
  useEffect(() => {
    // The claw screen owns event-driven reads; it must never poll.
    if (!data || demo || route.endsWith("/play/claw")) return;
    // A poll re-renders the whole app: never in the middle of a full-screen run.
    const poll = () => { if (!document.documentElement.dataset.playOpen) catchUp(); };
    // A screen nobody has touched for a while asks less often, and catches up the moment someone is back (src/attention.ts).
    const every = route === "/" || route === "/ranking" ? 30000 : 60000;
    const timer = window.setInterval(() => {
      if (Date.now() - lastBootstrapSuccessAt.current >= pollEvery(every, 2 * 60_000, 5 * 60_000) - 1000) poll();
    }, every);
    const back = onReturn(poll);
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(timer);
      back();
      document.removeEventListener("visibilitychange", poll);
    };
  }, [data?.user.id, catchUp, demo, route]);
  const requestedPath = demo ? route.replace("/preview", "") || "/" : route;
  // The serverless preview can always open the market (sample seeds, no server).
  const stockBlocked = !FEATURES.stock && !demo && !!data && /^\/stock(?:\/|$)/.test(requestedPath);
  const adminBlocked = /^\/admin(?:\/|$)/.test(requestedPath) && !adminAllowed && !loading && !!data;
  // 예굼탐정단 is closed (2026-12-25), in the preview too. Its code stays for later.
  const mysteryBlocked = !FEATURES.mystery && (demo || !!data) && requestedPath === "/play/mystery";
  // The 운영 tab is gone: its tools sit on the 게임 and 상점 tabs, so an old link lands on 게임.
  const adminMoved = adminAllowed && (requestedPath === "/admin" || (demo && requestedPath === REPORTED_PATH));
  const path = stockBlocked || adminBlocked || mysteryBlocked ? "/" : adminMoved ? "/games" : requestedPath;
  const noticeUserId = demo ? adminDemo ? "preview-admin" : previewUser.id : data?.user.id;
  const noticeDrawDate = demo ? adminDemo ? null : previewShop.lottoNotice?.drawDate : data?.lottoNotice?.drawDate;
  useEffect(() => {
    if (path === "/shop/lotto" && noticeUserId && noticeDrawDate) markLottoSeen(noticeUserId, noticeDrawDate);
  }, [path, noticeUserId, noticeDrawDate]);
  const reloadAdmin = useCallback(async () => {
    if (!adminOwner || demo) return;
    const generation = ++adminGeneration.current;
    setAdminLoading(true);
    setAdminError(null);
    try {
      const next = await api.admin(adminOwner);
      if (generation === adminGeneration.current && activeUserId.current === adminOwner) setAdminData({ owner: adminOwner, state: next });
    } catch (error) {
      if (generation === adminGeneration.current) setAdminError(error instanceof Error ? error.message : "운영 설정을 불러오지 못했어요.");
    } finally {
      if (generation === adminGeneration.current) setAdminLoading(false);
    }
  }, [adminOwner, demo]);
  useEffect(() => {
    setAdminData(null);
    setAdminError(null);
    setAdminLoading(false);
    return () => { adminGeneration.current++; };
  }, [adminOwner, demo]);
  // Read again each time the operator comes to a tab that holds tools; what was read stays while moving between them.
  const adminSurface = path === "/games" || path === "/shop";
  useEffect(() => {
    if (adminSurface && adminOwner && !demo) void reloadAdmin();
  }, [adminSurface, path, adminOwner, demo, reloadAdmin, data?.attendance.today]);
  useEffect(() => {
    if (stockBlocked) {
      setStockNoticeOpen(true);
      window.location.replace(demo ? "#/preview" : "#/");
    }
  }, [stockBlocked, demo, route]);
  const gameId = commuteScene ? "commute" : PREDICTION_IDS.find(id => path === `/game/${id}`);
  // Re-read once at the public reveal time even if the regular poll is idle.
  // This timer depends only on the public schedule, never on a private answer.
  useEffect(() => {
    if (demo || !data || !gameId) return;
    const game = data.games.find(row => row.id === gameId);
    if (!game?.rules.enabled || !game.rules.revealTime || game.dayOff || game.phase === "revealed") return;
    const at = Date.parse(`${game.roundDate}T${game.rules.revealTime}+09:00`);
    if (Date.parse(data.serverTime) >= at) return;
    const timer = window.setTimeout(() => {
      if (document.visibilityState === "visible" && navigator.onLine) void refresh(data);
    }, Math.max(0, at - Date.now() - serverClockOffset.current) + 150);
    return () => window.clearTimeout(timer);
  }, [demo, data, gameId, refresh]);
  const kujiOpen = path === "/shop/kuji" || path === "/play/kuji";
  const playId = path.match(/^\/play\/([a-z-]+)$/)?.[1];
  const play = isSwitchGame(playId) && playId !== "olympics" ? playId : undefined;
  const incident = path.startsWith("/play/vault/") ? path.slice("/play/vault/".length) : "";
  const vaultReportId = isVaultId(incident) ? incident : undefined;
  const quizPage = path.startsWith("/play/quiz/") ? path.slice("/play/quiz/".length) : "";
  const quizSolving = quizPage === "solve";
  const quizResultId = isQuizId(quizPage) ? quizPage : undefined;
  const quizOpen = path === "/play/quiz" || quizSolving || !!quizResultId;
  /** The room of another player that this address leads to. An invitation waits here until its reader has signed in. */
  const visitedId = demo ? undefined : roomAt(path);
  const [invited, setInvited] = useState(true);
  useEffect(() => setInvited(true), [visitedId]);
  const stockId = path.startsWith("/stock/") ? stockInfo(path.slice("/stock/".length))?.ticker : undefined;
  const go = (to: string) => {
    if (!FEATURES.stock && !demo && /^\/stock(?:\/|$)/.test(to)) { setStockNoticeOpen(true); return; }
    navigate(demo ? `/preview${to === "/" ? "" : to}` : to);
  };
  const home = () => go("/");
  /** The arrow at the top of a game: back to the tab it was opened from. */
  const back = () => {
    const from = pathOf(openedFrom() ?? "/");
    go(isTab(from) ? from : "/");
  };
  const accountChanged = useCallback(() => {
    if (demo) return;
    navigate("/");
    // If a write is still unwinding, wait for it before bootstrapping the new owner.
    void mutationQueue.current.then(() => refresh());
  }, [demo, refresh]);
  function mutate<T>(
    action: () => Promise<T>,
    apply: (result: T) => void,
  ): Promise<void> {
    requestGeneration.current += 1;
    pendingMutations.current += 1;
    // Keep writes and their local commits in order even if the user navigates
    // away from a pending save and immediately logs out.
    const operation = mutationQueue.current.then(async () => {
      try {
        const result = await action();
        apply(result);
        setBootError("");
      } catch (e) {
        if (isAccountChanged(e)) accountChanged();
        if (e instanceof ApiFailure && e.status === 401) {
          const hadSession = activeUserId.current !== null;
          activeUserId.current = null;
          setData(null);
          setBootError("");
          // A failed sign-in must not discard the link being opened.
          if (hadSession) navigate("/login");
        }
        throw e;
      } finally {
        requestGeneration.current += 1;
        pendingMutations.current -= 1;
      }
    });
    mutationQueue.current = operation.catch(() => undefined);
    return operation;
  }
  const applyBootstrap = (next: BootstrapResponse) => {
    lastBootstrapSuccessAt.current = Date.now();
    serverClockOffset.current = Date.parse(next.serverTime) - Date.now();
    activeUserId.current = next.user.id;
    clearLegacyAttendance(next.user.username);
    completeCatchmindReauth();
    acceptBootstrap(next);
  };
  useEffect(() => {
    if (demo || !data) return;
    const { id, username, character } = data.user;
    const legacy = readLegacyCharacter(username);
    if (character !== null || !legacy) { clearLegacyCharacter(username); return; }
    if (characterImports.current.has(id)) return;
    characterImports.current.add(id);
    // Serialize migration with saves/logout. A later login must never import
    // the previous user's local choice into the new session.
    void mutate(async () => {
      if (activeUserId.current !== id) return null;
      await api.character(legacy, id, true);
      clearLegacyCharacter(username);
      return api.bootstrap();
    }, next => { if (next && activeUserId.current === id) applyBootstrap(next); })
      .catch(() => { /* Keep the legacy key on failure and retry after a refresh. */ })
      .finally(() => characterImports.current.delete(id));
  }, [data, demo]);
  const ownerId = data?.user.id;
  const claimAttendance = async () => {
    let result!: { attendance: AttendanceState; awarded: boolean };
    await mutate(async () => {
      const claim = await api.claimAttendance(ownerId!);
      result = { attendance: claim.attendance, awarded: claim.awarded };
      return api.bootstrap();
    }, applyBootstrap);
    return result;
  };
  // Hidden at once; if the request fails the next bootstrap simply shows it again.
  const closeRankResults = (results: RankResult[]) => {
    const owner = data?.user.id;
    setData(current => current && current.user.id === owner ? { ...current, rankResults: [] } : current);
    if (owner) void api.rankResultsSeen(results, owner).catch(() => undefined);
  };
  const claimLaunchGift = async () => {
    const owner = data?.user.id;
    let receipt!: LaunchGiftResponse;
    await mutate(async () => { receipt = await api.launchGift(owner!); return receipt; }, result => {
      serverClockOffset.current = Date.parse(result.serverTime) - Date.now();
      setData(current => current && current.user.id === owner ? { ...current, launchGift: result.launchGift, inventory: result.inventory, serverTime: result.serverTime } : current);
    });
    // The receipt already carries the grant; a later read failure cannot undo it.
    await refresh();
    return receipt;
  };
  async function changeProfile(action: (owner: string) => Promise<AuthResponse>) {
    const owner = data?.user.id;
    await mutate(async () => {
      if (activeUserId.current !== owner) throw new ApiFailure(409, "로그인한 계정이 바뀌었어요. 다시 시도해 주세요.");
      return action(owner!);
    }, result => {
      setData(current => current && current.user.id === owner ? { ...current, user: result.user,
        players: current.players.map(player => player.id === owner ? { ...player, displayName: result.user.displayName, photoVersion: result.user.photoVersion } : player) } : current);
    });
    // The saved profile is applied even when a later refresh is unavailable.
    await refresh();
  }
  const loadAttendanceMonth = useCallback(async (month: string) => (await api.attendance(month, ownerId!)).attendance, [ownerId]);
  const characterMap: Record<string, ArtKey | null> = {};
  if (data) {
    for (const player of data.players) characterMap[player.username] = player.character;
    characterMap[data.user.username] = data.user.character;
  }
  const attendanceContext = !demo && data ? {
    attendance: data.attendance, claim: claimAttendance, loadMonth: loadAttendanceMonth, preview: false,
  } : adminDemo ? { ...previewAttendance, attendance: { ...previewAttendance.attendance, canClaim: false } } : previewAttendance;
  async function transactShop<T>(action: () => Promise<T>): Promise<T> {
    if (demo) return action();
    let receipt!: T;
    await mutate(async () => { receipt = await action(); return receipt; }, (result) => {
      const balances = result as T & ShopState & Partial<Pick<KujiResponse, "kuji">> & Partial<Pick<TagResponse, "tags">>;
      // Wearing or removing a tag shows everywhere at once, before the follow-up read.
      const tag = balances.tags ? balances.tags.equipped && { grade: balances.tags.equipped.grade, text: balances.tags.equipped.text } : undefined;
      setData(current => current && current.user.id === ownerId ? { ...current, user: { ...current.user, gold: balances.gold, ...(tag !== undefined ? { tag: tag || null } : {}) },
        players: tag !== undefined ? current.players.map(player => player.id === current.user.id ? { ...player, tag: tag || null } : player) : current.players,
        inventory: balances.inventory, dailyFree: balances.free ?? current.dailyFree, dailyFreeLimits: balances.freeLimits ?? current.dailyFreeLimits,
        // Keep the card current even if the follow-up bootstrap is unavailable.
        // A saved receipt can refer to an older board, so never move backwards.
        kuji: balances.kuji && balances.kuji.boardId >= (current.kuji.boardId ?? 0)
          ? { boardId: balances.kuji.boardId, remaining: balances.kuji.remaining, nextPrice: balances.kuji.nextPrice } : current.kuji } : current);
    });
    // A successful purchase remains successful if this follow-up read fails.
    // The receipt already carries current funds; refresh reports its own error.
    await refresh();
    return receipt;
  }
  async function transactCatchmind<T>(action: () => Promise<T>): Promise<T> {
    if (demo) return action();
    let receipt!: T;
    await mutate(async () => { receipt = await action(); return receipt; }, () => {});
    await refresh();
    return receipt;
  }
  async function transactClaw<T>(action: () => Promise<T>): Promise<T> {
    if (demo) return action();
    let receipt!: T;
    await mutate(async () => { receipt = await action(); return receipt; }, () => {});
    // Start replay from the saved play receipt without waiting for a second
    // network request. Coin purchases still refresh balances before completing.
    if (receipt && typeof receipt === "object" && "result" in receipt) void refresh();
    else await refresh();
    return receipt;
  }
  /** Free-throw shots and set starts, and Santa's runs and drops. Balances are
   * refreshed by the screen once the ball or gift has landed (onRevealed), so
   * the gold never gives a result away early. */
  async function transactFreeThrow<T>(action: () => Promise<T>): Promise<T> {
    if (demo) return action();
    let receipt!: T;
    await mutate(async () => { receipt = await action(); return receipt; }, () => {});
    return receipt;
  }
  async function saveAdmin(action: (owner: string) => Promise<AdminState>) {
    const owner = adminOwner;
    if (!owner) throw new ApiFailure(403, "운영자만 설정을 바꿀 수 있어요.");
    adminGeneration.current++;
    setAdminLoading(false);
    await mutate(async () => {
      if (activeUserId.current !== owner) throw new ApiFailure(409, "로그인한 계정이 바뀌었어요. 다시 열어 주세요.");
      return action(owner);
    }, state => {
      if (activeUserId.current === owner) {
        // A read started while this write was pending must not replace its receipt.
        adminGeneration.current++;
        setAdminLoading(false);
        setAdminError(null);
        setAdminData({ owner, state });
      }
    }).catch(async error => {
      if (activeUserId.current === owner) await reloadAdmin();
      throw error;
    });
    await refresh();
  }
  async function saveAdminGame(id: GameId, rules: PredictionRules, effectiveFrom: string) {
    if (adminDemo) {
      const next = savePreviewGame(previewAdminStateRef.current, id, rules, effectiveFrom);
      previewAdminStateRef.current = next;
      setPreviewAdminState(next);
    } else await saveAdmin(owner => api.saveGameSettings(id, rules, effectiveFrom, owner));
  }
  async function sendNotice(notice: { title: string; body: string }) {
    // The preview must never reach the API; it just accepts the notice.
    if (adminDemo) return;
    await api.sendNotice(notice, adminOwner!);
    await refresh();
  }
  async function setStockAi(setting: { enabled?: boolean; provider?: "anthropic" | "openai" }) {
    if (adminDemo) {
      const current = previewAdminStateRef.current;
      const ai = { ...current.stock.ai, ...setting };
      const next = { ...current, stock: { ...current.stock, ai: { ...ai, keyConfigured: ai.keys[ai.provider] } } };
      previewAdminStateRef.current = next;
      setPreviewAdminState(next);
    } else await saveAdmin(owner => api.setStockAi(setting, owner));
  }
  async function hideStockNews(id: string, hidden: boolean) {
    if (!adminDemo) await saveAdmin(owner => api.setStockNewsHidden(id, hidden, owner));
  }
  async function saveAdminHoliday(date: string, reason: string | null) {
    if (adminDemo) {
      const current = previewAdminStateRef.current;
      const marketHolidays = reason === null ? current.marketHolidays.filter(item => item.date !== date)
        : [...current.marketHolidays.filter(item => item.date !== date), { date, reason }].sort((a, b) => a.date.localeCompare(b.date));
      const next = { ...current, marketHolidays };
      previewAdminStateRef.current = next;
      setPreviewAdminState(next);
    } else await saveAdmin(owner => reason === null ? api.removeMarketHoliday(date, owner) : api.addMarketHoliday(date, reason, owner));
  }
  async function saveAdminClaw(config: AdminClawConfig) {
    if (adminDemo) {
      const next = savePreviewClaw(previewAdminStateRef.current, config);
      previewAdminStateRef.current = next;
      setPreviewAdminState(next);
    } else await saveAdmin(owner => api.saveClawSettings(config, owner));
  }
  async function saveAdminOperation(update: import("../shared/operation-settings").OperationUpdate) {
    if (adminDemo) {
      const next = savePreviewOperation(previewAdminStateRef.current, update);
      previewAdminStateRef.current = next;
      setPreviewAdminState(next);
    } else await saveAdmin(owner => api.saveOperation(update, owner));
  }
  async function saveAdminSwitch(game: SwitchId, enabled: boolean) {
    if (adminDemo) {
      const next = savePreviewSwitch(previewAdminStateRef.current, game, enabled);
      previewAdminStateRef.current = next;
      setPreviewAdminState(next);
    } else await saveAdmin(owner => api.saveGameSwitch(game, enabled, owner));
  }
  async function saveAdminBingo(config: AdminBingoConfig, previous: AdminBingoConfig) {
    if (adminDemo) {
      const next = savePreviewBingo(previewAdminStateRef.current, config);
      previewAdminStateRef.current = next;
      setPreviewAdminState(next);
    } else await saveAdmin(owner => api.saveBingoSettings(config, owner, previous));
  }
  const catchmindReadKey = useRef("");
  const signedIn = !demo && !loading && data !== null;
  // 공지: which posts this reader has opened. The preview keeps it for the page session only.
  const [previewNoticesRead, setPreviewNoticesRead] = useState<string[]>([]);
  // Pending marks hide the badge immediately. Only confirmed reads survive a failed request.
  const [pendingReads, setPendingReads] = useState<{ owner: string; ids: string[] }[]>([]);
  const noticesRead = demo ? previewNoticesRead : [...(data?.noticesRead ?? []),
    ...pendingReads.filter(read => read.owner === ownerId).flatMap(read => read.ids)];
  const markNoticesRead = useCallback((ids: string[]) => {
    if (demo) { setPreviewNoticesRead(current => [...new Set([...current, ...ids])]); return; }
    if (!ownerId) return;
    const pending = { owner: ownerId, ids };
    setPendingReads(list => [...list, pending]);
    void api.readNotices(ownerId, ids).then(result => {
      setData(current => current?.user.id === ownerId
        ? { ...current, noticesRead: [...new Set([...current.noticesRead, ...result.noticesRead])] } : current);
    }, error => {
      if (isAccountChanged(error) && activeUserId.current === ownerId) accountChanged();
    }).finally(() => setPendingReads(list => list.filter(read => read !== pending)));
  }, [demo, ownerId, accountChanged]);
  const markNotificationsRead = useCallback((owner: string, unread: number, serverTime: string) => {
    if (activeUserId.current !== owner) return;
    const last = lastAlarmRead.current;
    if (last?.owner === owner && last.serverTime > serverTime) return;
    lastAlarmRead.current = { owner, unread, serverTime };
    setData(current => current?.user.id === owner && current.serverTime <= serverTime
      ? { ...current, notifications: { ...current.notifications, unread } } : current);
  }, []);
  const previewExtras = ARCADE_GAMES.map(game => previewArcade[game]);
  const previewCommuteGold = commuteScene === "result" ? PREDICTION_REWARDS.participationGold + PREDICTION_REWARDS.firstGold : 0;
  const previewExtraGold = previewExtras.reduce((sum, extra) => sum + extra.gold, 0) + (previewVault?.delta ?? 0) + (previewQuiz?.delta ?? 0)
    + previewSingleLedger.reduce((sum, entry) => sum + entry.amount, 0) + previewCommuteGold;
  const previewExtraScore = previewExtras.reduce((sum, extra) => sum + extra.score, 0) + previewBingoState.score + previewYachtState.score + previewToiletState.score + (previewQuiz?.score ?? 0);
  const previewArcadeView = { curling: previewArcade.curling.summary, penalty: previewArcade.penalty.summary };
  const view = demo ? { ...previewHome(previewVault?.summary, previewQuiz?.summary, adminDemo ? undefined : previewSnack?.summary), displayName: previewProfile.displayName, gold: previewShop.gold + previewAttendance.goldBonus + previewCatchmind.gold + previewClaw.gold + previewFreeThrow.gold + previewSanta.gold + previewSubway.gold + previewExtraGold + previewStock.gold + previewAchievementGold,
    catchmind: previewCatchmind.summary, claw: previewClaw.summary, freethrow: previewFreeThrow.summary, olympics: previewOlympic, santa: previewSanta.summary, subway: previewSubway.summary, arcade: previewArcadeView, bingo: previewBingoState.summary, yacht: previewYachtState.summary, toilet: previewToiletState.summary, lottoNotice: previewShop.lottoNotice, stock: previewStockHome(),
    ...(adminDemo ? { userId: "preview-admin", username: "preview-admin", displayName: "운영 미리보기", lottoNotice: null,
      yacht: yachtSummary(null, "preview-admin", previewAdminState.switches.yacht),
      quiz: { ...(previewQuiz?.summary ?? previewQuizSummary()), mine: null },
      gamesOff: SWITCHES.filter(item => !previewAdminState.switches[item.id]).map(item => item.id),
      games: previewAdminState.games.map(game => previewGame(game.id, game.rules)),
      claw: { ...previewClaw.summary, coins: 0, isAdmin: true },
      freethrow: { ...previewFreeThrow.summary, available: false, played: false, completed: false, isAdmin: true },
      olympics: { ...previewOlympic, isAdmin: true, left: 0, tonight: null },
      santa: { ...previewSanta.summary, available: false, played: false, completed: false, isAdmin: true },
      subway: { ...previewSubway.summary, available: false, played: false, completed: false, isAdmin: true },
      arcade: { curling: { ...previewArcadeView.curling, available: false, played: false, completed: false, isAdmin: true }, penalty: { ...previewArcadeView.penalty, available: false, played: false, completed: false, isAdmin: true } } } : {}),
    players: previewHome().players.map(player => player.username === previewUser.username ? { ...player, displayName: previewProfile.displayName, weeklyScore: player.weeklyScore + previewShop.score + previewCatchmind.score + previewClaw.score + previewFreeThrow.score + previewSanta.score + previewExtraScore } : player) } : data ? homeData(data) : null;
  const me = demo ? { ...previewUser, displayName: previewProfile.displayName, photoVersion: previewProfile.photoVersion, gold: previewShop.gold + previewAttendance.goldBonus + previewCatchmind.gold + previewClaw.gold + previewFreeThrow.gold + previewSanta.gold + previewSubway.gold + previewExtraGold + previewStock.gold + previewAchievementGold, weeklyScore: previewUser.weeklyScore + previewShop.score + previewCatchmind.score + previewClaw.score + previewFreeThrow.score + previewSanta.score + previewExtraScore,
    ...(adminDemo ? { id: "preview-admin", username: "preview-admin", displayName: "운영 미리보기", role: "admin" as const, photoVersion: null, weeklyScore: 0 } : {}) } : data?.user;
  // A remounted home tile needs the current server clock, not the time of the last bootstrap.
  if (view) view.santa = { ...view.santa, serverNow: Date.now() + (demo ? 0 : serverClockOffset.current) };
  // The preview's event runs on its own clock.
  if (view?.olympics && !demo) view.olympics = { ...view.olympics, serverNow: Date.now() + serverClockOffset.current };
  if (demo) { previewGoldRef.current = me?.gold ?? 0; previewAdminRef.current = adminDemo; }
  // Polls can run before the next bootstrap after a different tab signs in.
  // Keep the client and its private quotes scoped to the original viewer.
  const stockClient = useMemo<StockClient>(() => {
    if (demo || !ownerId) return previewStockClient;
    const read = async <T,>(response: Promise<T>) => {
      try { return await response; }
      catch (error) {
        if (isAccountChanged(error) && activeUserId.current === ownerId) accountChanged();
        throw error;
      }
    };
    return {
      market: since => read(api.stock(ownerId, since)),
      detail: ticker => read(api.stockDetail(ownerId, ticker)),
      news: before => read(api.stockNews(ownerId, before)),
      trade: input => api.tradeStock(input, ownerId),
    };
  }, [demo, ownerId, previewStockClient, accountChanged]);
  const profileDirectory = demo
    ? Object.keys(previewScores).map(username => ({ id: username === previewUser.username ? previewUser.id : username, username,
      displayName: gameId === "commute" && (username !== previewUser.username || previewProfile.displayName === username)
        ? previewName(username) : username === previewUser.username ? previewProfile.displayName : username,
      photoVersion: username === previewUser.username ? previewProfile.photoVersion : null,
      photoUrl: username === previewUser.username ? previewProfile.photoUrl : null,
      tag: username === previewUser.username ? previewShop.tag : null }))
    : data ? [...data.players.filter(player => player.id !== data.user.id), data.user] : [];
  const tab = tabs.find((t) => t.path === path)?.path ?? (path === ACHIEVEMENTS_PATH ? "/games" : undefined);
  /** Claims go through mutate so a concurrent poll cannot overwrite the new balance. */
  const serverAchievements: AchievementClient = {
    load: () => api.achievements(ownerId!),
    claim: async claims => {
      let receipt!: AchievementsResponse;
      await mutate(async () => { receipt = await api.claimAchievement(ownerId!, claims.length === 1 ? claims[0]! : { claims }); return receipt; }, result => {
        setData(current => current && current.user.id === ownerId ? { ...current, user: { ...current.user, gold: result.gold } } : current);
      });
      void refresh();
      return receipt;
    },
  };
  const adminLoaded = {
    state: adminDemo ? previewAdminState : me && adminData?.owner === me.id ? adminData.state : null,
    loading: adminLoading, error: adminError, onReload: () => void reloadAdmin(), preview: adminDemo,
  };
  const pausedTarget = vaultReportId ? "vault" : quizOpen ? "quiz" : play;
  const offNow = isSwitchGame(pausedTarget) && !!view?.gamesOff.includes(pausedTarget);
  const stayKey = pausedTarget && me ? `${me.id}:${pausedTarget}` : "";
  if (stay.current.key !== stayKey) stay.current = { key: stayKey, seenOn: false, refused: false };
  if (stayKey && view && !offNow) stay.current.seenOn = true;
  const pausedGame = isSwitchGame(pausedTarget) && offNow && (!stay.current.seenOn || stay.current.refused) ? pausedTarget : null;
  const wide = useDesktop();
  const olympicsOpen = isOlympicsPath(path);
  // Sub-pages have their own back button instead of the tab bar. Validate
  // links against the same destinations after the account and role are known.
  const subPage = !!play || kujiOpen || olympicsOpen || !!visitedId || !!broughtTo(path) ||
    !!vaultReportId || quizOpen || !!gameId || !!stockId || [
      "/chat", ROOM_PATH, VISITS_PATH, COMMUTE_LOCATION_PATH, REPORTED_PATH, "/attendance",
      "/notifications", NOTICES_PATH, "/stock", "/stock/news", "/shop/lotto", "/shop/speetto",
      "/shop/slot", "/shop/tag", "/shop/tag/inventory", "/play/catchmind/gallery", DOLLS_PATH,
    ].includes(path);
  const unknownLink = !demo && !!data && !tab && !subPage && path !== "/login";
  useEffect(() => {
    if (route !== currentRoute()) return;
    if (adminBlocked || mysteryBlocked || unknownLink) {
      window.location.replace(demo ? "#/preview" : "#/");
      toast(adminBlocked ? "접근 권한이 없어 홈으로 이동했어요." : mysteryBlocked
        ? "종료된 게임이라 홈으로 이동했어요." : "유효하지 않은 링크라 홈으로 이동했어요.", { hold: 3500, wrap: true });
    } else if (adminMoved) window.location.replace(demo ? "#/preview/games" : "#/games");
  }, [adminBlocked, mysteryBlocked, unknownLink, adminMoved, demo, route]);
  // Game pages keep their own back/exit controls even in full-screen play. 출석 체크 is laid out as one of them.
  const desktopGame = wide && me && view && !pausedGame && (gameId || (olympicsOpen && "olympics") || (play !== "snack" && play) || (path === "/attendance" && "attendance") ||
    (vaultReportId && "vault") || (quizOpen && "quiz") || (path === DOLLS_PATH && "claw") ||
    (path === "/play/catchmind/gallery" && "catchmind") || (kujiOpen && "kuji") ||
    ((stockId || path === "/stock" || path === "/stock/news") && "stock") ||
    ((path === "/shop/tag" || path === "/shop/tag/inventory") && "tag") ||
    path.match(/^\/shop\/(slot|lotto|speetto)$/)?.[1]);
  const roomExit = useRef<((navigate: () => void) => void) | null>(null);
  const headerGo = (to: string) => {
    if (to === path) window.scrollTo({ top: 0, behavior: reduced() ? "instant" : "smooth" });
    else if (roomExit.current) roomExit.current(() => go(to));
    else go(to);
  };
  const pc = wide && view && me && !pausedGame && (!adminAllowed || path !== "/games") &&
    (tab || path === "/chat" || path === "/notifications" || path === NOTICES_PATH || play === "snack" ||
      path === ROOM_PATH || path === VISITS_PATH || visitedId || path.startsWith(ROOM_PATH + "/dolls/"))
    ? { data: view, demo, go, mystery: FEATURES.mystery } : undefined;
  const activeTab = tab ?? (desktopGame === "kuji" || path.startsWith("/shop/") ? "/shop" :
    desktopGame === "attendance" ? undefined : desktopGame || play === "snack" ? "/games" : undefined);
  const pcSide = pc && <SideCards {...pc} section={path}/>;
  // Reserve the desktop frame before bootstrap tells us who signed in.
  const desktopBoot = wide && !demo && loading;
  const skeleton = desktopBoot || pc ? <DesktopSkeleton event={view ? !!view.olympics : undefined} /> : <Skeleton />;
  let content: React.ReactNode;
  if (!demo && loading) content = skeleton;
  else if (!demo && !data && visitedId && invited && !bootError) content = createPortal(<Invited onLogin={() => setInvited(false)} />, document.body);
  else if (!demo && !data)
    content = (
      <>
        {bootError && (
          <div className="bootstrap-error">
            <p role="alert">{bootError}</p>
            <button className="text-button" onClick={() => void refresh()}>
              다시 연결하기
            </button>
          </div>
        )}
        <Login
          online={online}
          onLogin={(username, password) =>
            mutate(
              async () => {
                await api.login(username, password);
                return api.bootstrap();
              },
              (next) => {
                applyBootstrap(next);
                // Keep the original hash through sign-in, including a retry.
                if (currentRoute() === "/" || currentRoute() === "/login") navigate("/");
              },
            )
          }
        />
      </>
    );
  else if (!view || !me) content = null;
  else if (path === COMMUTE_LOCATION_PATH && adminAllowed) content = <CommuteLocation key={me.id} owner={me.id}
    preview={adminDemo ? previewCompany : undefined} onBack={() => go("/games")} onAccountChanged={accountChanged}
    onSave={async point => {
      if (adminDemo) { setPreviewCompany(point); return point; }
      let saved!: CommutePoint;
      await mutate(() => api.saveCommuteLocation(me.id, point), result => { saved = result.location; });
      return saved;
    }} />;
  // A switched-off game is closed to players; the operator can still look in.
  // Keep an existing scorecard readable even while the dice are paused.
  else if (pausedGame && me.role !== "admin" && !(pausedGame === "yacht" && view.yacht.status !== "idle")) content = <GameOff title={switchGameName(pausedGame)} gold={me.gold} onBack={back} />;
  // While it is switched off the results stay open; only new games wait.
  else if (olympicsOpen) content = <Olympics key={`${demo}:${me.id}`} user={me} path={path} demo={demo} paused={view.gamesOff.includes("olympics")} go={go}
    onLeave={() => { const from = pathOf(cameFrom() ?? "/"); go(isTab(from) ? from : "/"); }} transact={transactFreeThrow} onSettled={() => void refresh()}
    onSummary={olympics => { if (demo) setPreviewOlympic(olympics); else setData(current => current?.user.id === me.id ? { ...current, olympics } : current); }} />;
  else if (kujiOpen) content = <Kuji onBack={() => go("/shop")} />;
  else if (play === "snack") content = <SnackController onHome={home} key={me.id} user={me} onBack={back} demo={demo}
    preview={adminDemo ? null : previewSnack} onPreview={setPreviewSnack} onAccountChanged={accountChanged}
    onRefresh={() => void refresh()} transact={async action => {
      let receipt!: SnackResponse;
      await mutate(action, next => {
        receipt = next;
        setData(current => current?.user.id === me.id ? { ...current, snack: next.summary } : current);
      });
      return receipt;
    }} />;
  else if (path === "/play/catchmind/gallery") content = <CatchmindGallery key={me.id} demo={demo} gold={me.gold} userId={me.id} onBack={() => go("/play/catchmind")} />;
  else if (play === "catchmind") content = <Catchmind user={me} demo={demo} onBack={back} />;
  else if (path === DOLLS_PATH) content = <DollBook admin={me.role === "admin"} onBack={() => go(pathOf(cameFrom() ?? "/") === ROOM_PATH ? ROOM_PATH : "/play/claw")} onPlay={() => go("/play/claw")} onShow={doll => go(bringPath(doll))} />;
  else if (play === "claw") content = <Claw user={me} onBook={() => go(DOLLS_PATH)} onShow={doll => go(bringPath(doll))} onBack={() => pathOf(cameFrom() ?? "/") === ROOM_PATH ? go(ROOM_PATH) : back()} />;
  // The rooms fill the whole window, wider than the app's column. The same RoomSound stays around all three.
  else if (visitedId) content = createPortal(<RoomSound key={me.id}><VisitRoom displayName={me.displayName} onChat={() => go("/chat")} key={`${me.id}:${visitedId}`} userId={me.id} roomId={visitedId} canWrite={me.role === "player"} onList={() => go(VISITS_PATH)} onHome={() => go(ROOM_PATH)}
    onMine={() => window.location.replace(`#${ROOM_PATH}`)} onAccountChanged={() => void refresh()} /></RoomSound>, document.body);
  else if (path === VISITS_PATH && !demo) content = createPortal(<RoomSound key={me.id}><Visits displayName={me.displayName} userId={me.id} onVisit={roomId => go(visitPath(roomId))} onHome={() => go(ROOM_PATH)}
    onAccountChanged={() => void refresh()} /></RoomSound>, document.body);
  else if (path === ROOM_PATH || broughtTo(path)) content = createPortal(<RoomSound key={me.id}><MyRoom exitGuard={roomExit} displayName={me.displayName} onChat={() => go("/chat")} gold={me.gold} onSpent={() => void refresh()} onBack={back} market={stockClient.market} onClaw={() => go("/play/claw")} onBook={() => go(DOLLS_PATH)} bring={broughtTo(path)} onVisits={demo ? undefined : () => go(VISITS_PATH)}
    onVisit={id => go(visitPath(id))} onAccountChanged={accountChanged}
    collection={demo ? { kind: "preview", ...previewClaw.collection } : { kind: "account", userId: me.id }} /></RoomSound>, document.body);
  else if (play === "bungeo") content = <BungeoGame key={me.id} userId={me.id} nickname={me.displayName} preview={demo} onBack={back} />;
  else if (play === "freethrow") content = <FreeThrow key={me.id} user={me} demo={demo} onBack={back} transact={transactFreeThrow} onRevealed={() => void refresh()}
    onSummary={freethrow => setData(current => current?.user.id === me.id ? { ...current, freethrow } : current)}
    onPreviewChange={(summary, gold, score, ledger) => setPreviewFreeThrow({ summary, gold, score, ledger })} />;
  else if (play === "santa") content = <Santa key={me.id} user={me} demo={demo} onBack={back} transact={transactFreeThrow} onRevealed={() => void refresh()}
    onSummary={santa => setData(current => current?.user.id === me.id ? { ...current, santa } : current)}
    onPreviewChange={(summary, gold, score, ledger) => setPreviewSanta({ summary, gold, score, ledger })} />;
  else if (play === "subway") content = <Subway key={me.id} user={me} demo={demo} onBack={back} transact={transactFreeThrow} onRevealed={() => void refresh()}
    onSummary={subway => setData(current => current?.user.id === me.id ? { ...current, subway } : current)}
    onPreviewChange={(summary, gold, ledger) => setPreviewSubway({ summary, gold, ledger })} />;
  else if (play === "escape") content = <EscapeGame key={demo ? "public" : me.id}
    account={demo ? undefined : me.id} gameTitle={demo ? undefined : switchGameName("escape")} onBack={back} onAccountChanged={accountChanged} />;
  // Saves are kept per player, and the preview's apart from them all.
  else if (play === "mystery") content = <Mystery key={demo ? "preview" : me.id} ownerKey={demo ? "preview" : me.id} demo={demo}
    viewer={{ username: me.username, displayName: me.displayName }} onBack={back} onRewarded={() => void refresh()} />;
  else if (play === "vault" || vaultReportId) content = <Vault key={me.id} user={me} onBack={back} demo={demo}
    reportId={vaultReportId}
    preview={previewVault} onPreview={setPreviewVault} onRefresh={() => void refresh()}
    onEnter={async (roundId, amount) => {
      let receipt!: VaultResponse;
      await mutate(() => api.vaultEnter(me.id, roundId, amount), next => {
        receipt = next;
        setData(current => current?.user.id === next.viewerId
          ? { ...current, vault: next.summary, user: { ...current.user, gold: next.gold } } : current);
      });
      void refresh();
      return receipt;
    }} />;
  else if (quizOpen) content = <Quiz key={me.id} user={me} onBack={back} demo={demo} solving={quizSolving} resultId={quizResultId}
    go={go} leave={to => window.location.replace(`#${demo ? "/preview" : ""}${to}`)}
    preview={previewQuiz} onPreview={setPreviewQuiz} onRefresh={() => void refresh()}
    transact={async action => {
      let receipt!: QuizResponse;
      await mutate(action, next => {
        receipt = next;
        setData(current => current?.user.id === next.viewerId
          ? { ...current, quiz: next.summary, user: { ...current.user, gold: next.gold } } : current);
      });
      return receipt;
    }} />;
  else if (play === "bingo") content = <Bingo key={me.id} user={me} onAccountChanged={accountChanged} demo={demo} previewConfig={demo ? previewAdminStateRef.current.bingo : undefined} onBack={back} onScored={() => void refresh()}
    onSummary={bingo => setData(current => current?.user.id === me.id ? { ...current, bingo } : current)}
    onPreviewChange={(summary, score, ledger) => setPreviewBingoState({ summary, score, ledger })} />;
  else if (play === "yacht" || play === "yacht-single") content = <Yacht key={`${play}:${me.id}`} single={play === "yacht-single"} user={me} demo={demo} onBack={back} onScored={() => void refresh()}
    previewEnabled={adminDemo ? previewAdminState.switches[play] : undefined} onSinglePreviewChange={setPreviewSingleLedger}
    onSummary={yacht => setData(current => current?.user.id === me.id ? { ...current, yacht } : current)}
    onPreviewChange={(summary, score, ledger) => { if (!adminDemo) setPreviewYachtState({ summary, score, ledger }); }} />;
  else if (play === "toilet") content = <Toilet key={me.id} user={me} onAccountChanged={accountChanged} demo={demo} onBack={back} onScored={() => void refresh()}
    onSummary={toilet => setData(current => current?.user.id === me.id ? { ...current, toilet } : current)}
    onPreviewChange={(summary, score, ledger) => setPreviewToiletState({ summary, score, ledger })} />;
  else if (play === "curling" || play === "penalty") {
    const game = play, Screen = game === "curling" ? Curling : Penalty;
    content = <Screen key={me.id} user={me} demo={demo} onBack={back} transact={transactFreeThrow} onRevealed={() => void refresh()}
      onSummary={summary => setData(current => current?.user.id === me.id ? { ...current, arcade: { ...current.arcade, [game]: summary } } : current)}
      onPreviewChange={(summary, gold, score, ledger) => setPreviewArcade(current => ({ ...current, [game]: { summary, gold, score, ledger } }))} />;
  }
  else if (gameId && demo) {
    content = <PreviewPrediction key={path} id={gameId} scene={commuteScene} me={me} back={back}
      onAchievements={() => go(ACHIEVEMENTS_PATH)} rules={adminDemo ? previewAdminState.games.find(game => game.id === gameId)?.rules : undefined} />;
  } else if (gameId && data) {
    const game = data.games.find((g) => g.id === gameId);
    const owner = data.user.id;
    // Commit the receipt immediately, even if the following balance refresh is interrupted.
    const updateRound = async (submit: () => Promise<GameResponse>) => {
      try {
        await mutate(submit, ({ game: next }) => setData(current => current?.user.id === owner ? { ...current,
          games: current.games.map(row => row.id === next.id && row.roundDate === next.roundDate ? next : row) } : current));
      } finally {
        if (activeUserId.current === owner) void refresh();
      }
    };
    content = game ? (
      <PredictionGame
        key={`${data.user.id}-${gameId}-${game.roundDate}`}
        game={game}
        user={data.user}
        serverTime={new Date(
          Date.now() + serverClockOffset.current,
        ).toISOString()}
        onBack={back}
        onAchievements={() => go(ACHIEVEMENTS_PATH)}
        onCheckLocation={async point => {
          if (activeUserId.current !== owner) throw new ApiFailure(409, "로그인한 계정이 바뀌었어요. 다시 열어 주세요.");
          try { return await api.checkLocation(game.roundDate, point, owner); }
          catch (cause) {
            if (isAccountChanged(cause) || cause instanceof ApiFailure && cause.status === 401) accountChanged();
            throw cause;
          }
        }}
        onCommute={input => updateRound(() => api.commute(game.roundDate, input, owner))}
        onLeave={() => updateRound(() => api.leave(gameId, game.roundDate, owner))}
        onSave={(value, hint, author) => mutate(async () => {
          await (author ? api.answer(gameId, value, hint, game.roundDate, data.user.id) : api.predict(gameId, value, game.roundDate, data.user.id));
          return api.bootstrap();
        }, applyBootstrap)}
        onPhotoUpload={async image => {
          const owner = data.user.id;
          let receipt!: LuckPhotoResponse;
          await mutate(async () => {
            if (activeUserId.current !== owner) throw new ApiFailure(409, "로그인한 계정이 바뀌었어요. 다시 시도해 주세요.");
            receipt = await api.uploadLuckPhoto(game.roundDate, image, owner);
            return receipt;
          }, result => setData(current => current?.user.id === owner ? { ...current,
            games: current.games.map(value => value.id === "luck" && value.roundDate === game.roundDate ? { ...value, photo: result.photo } : value) } : current));
          await refresh();
          return receipt.photo;
        }}
        onReveal={() => updateRound(() => api.reveal(gameId, game.roundDate, owner))}
        onWake={() => mutate(async () => {
          await api.wake(game.roundDate, data.user.id);
          return api.bootstrap();
        }, applyBootstrap)}
      />
    ) : (
      <div className="empty-state">
        게임을 찾을 수 없어요.
        <button className="text-button" onClick={home}>
          홈으로 돌아가기
        </button>
      </div>
    );
  } else if (pc && path === "/games") {
    content = <DesktopGames {...pc} achievements={() => go(ACHIEVEMENTS_PATH)}/>;
  } else if (path === "/games" || path === ACHIEVEMENTS_PATH) {
    const achievementsOpen = path === ACHIEVEMENTS_PATH;
    content = (
      <div className="games-tab">
        <TabHeader title="게임" gold={me.gold} />
        <div className="games-toggle">
          <Segmented panelId="games-panel" label="게임 또는 도전과제" value={achievementsOpen ? "achievements" : "games"}
            options={[{ value: "games", label: "게임" }, { value: "achievements", label: "도전과제" }]}
            onChange={next => go(next === "achievements" ? ACHIEVEMENTS_PATH : "/games")} />
        </div>
        <div {...segmentPanel("games-panel", achievementsOpen ? "achievements" : "games")}>
          {achievementsOpen
            ? <Suspense fallback={<p className="subtle-note" role="status">도전과제를 불러오는 중…</p>}>
                <Achievements key={demo ? "preview" : me.id} viewerId={me.id} client={demo ? previewAchievements : serverAchievements} />
              </Suspense>
            : adminAllowed ? <AdminGames key={adminDemo ? "preview-admin" : me.id} view={view} go={go} mystery={FEATURES.mystery} {...adminLoaded}
              onSaveGame={saveAdminGame} onSaveClaw={saveAdminClaw} onSaveBingo={saveAdminBingo} onSaveSwitch={saveAdminSwitch} onSaveOperation={saveAdminOperation}
              onSaveHoliday={saveAdminHoliday} onSetStockAi={setStockAi} onHideStockNews={hideStockNews} />
            : <PlayTab data={view} go={go} mystery={FEATURES.mystery} />}
        </div>
      </div>
    );
  }
  else if (path === "/ranking")
    content = (
      <Ranking pcSide={pcSide} go={go} key={demo ? "preview" : me.id}
        me={view.displayName}
        viewerId={me.id}
        gold={me.gold}
        players={view.players}
        serverTime={demo ? undefined : new Date(Date.now() + serverClockOffset.current).toISOString()}
        lastWeek={demo ? previewLastWeek : null}
        demo={demo}
      />
    );
  else if (path === "/notifications" || path === NOTICES_PATH)
    content = <Notifications key={me.id} onRead={markNotificationsRead} demo={demo} viewerId={me.id} onBack={back} go={go} tab={path === NOTICES_PATH ? "notices" : "notifications"}
      noticesRead={noticesRead} onNoticesRead={markNoticesRead}
      admin={adminAllowed ? <>{!demo && <AdminPhotos userId={me.id} onOpen={() => go(REPORTED_PATH)} />}<AdminNotice onSend={sendNotice} /></> : undefined} />;
  else if (path === REPORTED_PATH && adminAllowed) content = createPortal(<ReportedPhotos key={me.id} userId={me.id} onBack={() => go(NOTICES_PATH)} onAccountChanged={accountChanged} />, document.body);
  else if (path === "/chat")
    content = <Chat pcSide={pcSide} key={me.id} user={me} demo={demo} onBack={back} onAccountChanged={accountChanged} />;
  else if (path === "/attendance")
    content = (
      <Attendance attendanceKey={view.attendanceKey} gold={me.gold} onBack={back} />
    );
  else if (path === "/profile")
    content = (
      <Profile pcSide={pcSide} players={view.players} key={demo ? "preview" : me.id}
        pushUserId={demo ? undefined : me.id}
        username={view.username}
        displayName={view.displayName}
        attendanceKey={view.attendanceKey}
        gold={me.gold}
        weeklyScore={me.weeklyScore}
        ledger={demo ? [...previewShop.ledger, ...previewCatchmind.ledger, ...previewClaw.ledger, ...previewFreeThrow.ledger, ...previewSanta.ledger, ...previewSubway.ledger, ...previewExtras.flatMap(extra => extra.ledger), ...(previewVault?.ledger ?? []), ...(previewQuiz?.ledger ?? []), ...previewBingoState.ledger, ...previewSingleLedger, ...previewYachtState.ledger, ...previewToiletState.ledger, ...previewStock.ledger, ...previewLedger(previewAttendance.attendance)].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : (data?.ledger ?? [])}
        others={view.players.map((p) => p.username).filter((u) => u !== view.username)}
        go={go}
        userId={me.id}
        achievements={demo ? previewAchievements : serverAchievements}
        onDisplayNameChange={async displayName => {
          if (demo) {
            const result = normalizeNickname(displayName);
            if ("error" in result) throw new Error(result.error);
            if (Object.keys(previewScores).some(username => username !== previewUser.username && username.toLowerCase() === result.value.toLowerCase())) throw new Error("이미 사용 중인 닉네임이에요.");
            setPreviewProfile(current => ({ ...current, displayName: result.value }));
          } else await changeProfile(owner => api.updateProfile(displayName, owner));
        }}
        onPasswordChange={demo ? undefined : async (currentPassword, newPassword) => {
          const owner = me.id;
          await mutate(async () => {
            if (activeUserId.current !== owner) throw new ApiFailure(409, "로그인한 계정이 바뀌었어요. 다시 시도해 주세요.");
            return api.changePassword({ currentPassword, newPassword, expectedUserId: owner });
          }, () => {});
        }}
        onPhotoChange={async photo => {
          if (demo) setPreviewProfile(current => ({ ...current, photoVersion: ++previewPhotoCounter.current, photoUrl: photo }));
          else await changeProfile(owner => api.uploadProfilePhoto(photo, owner));
        }}
        onPhotoDelete={async () => {
          if (demo) setPreviewProfile(current => ({ ...current, photoVersion: null, photoUrl: null }));
          else await changeProfile(api.deleteProfilePhoto);
        }}
        onCharacterChange={async (character) => {
          if (demo) { choosePreviewCharacter(view.username, character); return; }
          await mutate(async () => {
            await api.character(character, me.id);
            clearLegacyCharacter(view.username);
            return api.bootstrap();
          }, applyBootstrap);
        }}
        onFontSizeChange={demo ? undefined : () => { void api.achievementEvent(me.id, { event: "font_size" }).then(() => refresh(), () => undefined); }}
        onLogin={demo ? () => navigate("/login") : undefined}
        onLogout={
          signedIn
            ? () =>
                mutate(api.logout, () => {
                  activeUserId.current = null;
                  setData(null);
                  navigate("/login");
                })
            : undefined
        }
      />
    );
  else if (path === "/stock")
    content = <StockMarket key={me.id} client={stockClient} orders={demo ? previewStockOrders : stockOrders} account={demo ? "preview" : me.id} gold={me.gold} onBack={back} go={go}
      onTraded={() => { if (!demo) void refresh(); }} onAccountChanged={() => { if (!demo) void refresh(); }} />;
  else if (path === "/stock/news")
    content = <StockNews key={me.id} client={stockClient} onBack={() => go("/stock")} go={go} />;
  else if (stockId)
    content = <StockDetail key={`${me.id}:${stockId}`} client={stockClient} orders={demo ? previewStockOrders : stockOrders} account={demo ? "preview" : me.id} ticker={stockId} onBack={() => go("/stock")}
      onTraded={() => { if (!demo) void refresh(); }} onAccountChanged={() => { if (!demo) void refresh(); }} />;
  else if (path === "/shop") content = <ShopMain pcSide={pcSide} go={go} gold={me.gold} kuji={view.kuji}
    admin={adminAllowed ? <AdminShop key={adminDemo ? "preview-admin" : me.id} {...adminLoaded} onSaveSwitch={saveAdminSwitch} onSaveOperation={saveAdminOperation} /> : undefined} />;
  else if (path === "/shop/lotto")
    content = <Lotto gold={me.gold} onBack={() => go("/shop")} />;
  else if (path === "/shop/speetto")
    content = <Speetto gold={me.gold} onBack={() => go("/shop")} />;
  else if (path === "/shop/slot")
    content = <Slot onBack={() => go("/shop")} />;
  else if (path === "/shop/tag" || path === "/shop/tag/inventory")
    content = <NicknameTagShop key={path} username={view.username} displayName={view.displayName} inventory={path === "/shop/tag/inventory"}
      onBack={() => go(path === "/shop/tag/inventory" ? "/profile" : "/shop")} />;
  else if (pc) content = <DesktopHome {...pc}/>;
  else content = <Home data={view} go={go} unreadNotices={unreadNoticeCount(noticesRead)} mystery={FEATURES.mystery} />;
  const showTabs = !!view && !!me && !subPage && !pc;
  if (pc && (path === "/notifications" || path === NOTICES_PATH)) content = (
    <div className="pc-main-grid pc-news"><div>{content}</div><aside className="pc-rail">{pcSide}</aside></div>
  );
  const screenRef = useRef<HTMLDivElement>(null);
  useStatusBarColor(screenRef, `${path}|${loading}|${!!data}`);
  return (
    <ProfileDirectoryProvider profiles={profileDirectory} preview={demo}>
    <CharacterProvider characters={characterMap} preview={demo}>
      <AttendanceProvider value={attendanceContext}>
    <ClawProvider onAccountChanged={accountChanged} key={demo ? adminDemo ? "preview-admin" : "preview-player" : data?.user.id ?? "anonymous"}
      preview={demo} adminPreview={adminDemo} previewConfig={adminDemo ? previewAdminState.claw : undefined}
      accountKey={demo ? adminDemo ? "preview-admin" : "preview-player" : data?.user.id ?? "anonymous"}
      gold={me?.gold ?? 0} transact={transactClaw}
      onServerRead={claw => {
        setData(current => current ? { ...current, claw } : current);
        // Recover a failed post-play balance read on the next entry/visibility
        // or refill event, without adding a polling loop to the machine.
        if (bootError) void refresh();
      }}
      onPreviewChange={(summary, gold, score, ledger, collection) => setPreviewClaw({ summary, gold, score, ledger, collection })}>
    <CatchmindProvider key={demo ? "preview" : `${data?.user.id ?? "anonymous"}:${catchmindEpoch}`}
      preview={demo} accountKey={demo ? "preview" : data?.user.id ?? "anonymous"}
      viewer={{ id: me?.id ?? "anonymous", username: me?.username ?? "", displayName: me?.displayName ?? "", photoVersion: me?.photoVersion ?? null, character: me?.character ?? defaultCharacter(me?.username ?? "") }}
      transact={transactCatchmind}
      onAccountChanged={() => {
        catchmindReadKey.current = "";
        if (!demo) {
          // Keep recovery pending if this read fails or a write defers it. Any
          // later authoritative bootstrap may renew the same account safely.
          catchmindReauthPending.current = true;
          void refresh();
        }
      }}
      onServerRead={state => {
        const key = `${data?.user.id}:${state.round?.id}:${state.round?.status}:${state.round?.wrongCount}:${state.turn?.id}`;
        if (key !== catchmindReadKey.current) { catchmindReadKey.current = key; void refresh(); }
      }}
      onPreviewChange={(summary, gold, score, ledger) => setPreviewCatchmind({ summary, gold, score, ledger: [...ledger] })}>
    <ShopProvider onAccountChanged={accountChanged} key={demo ? "preview" : data?.user.id ?? "anonymous"}
      preview={demo} accountKey={demo ? "preview" : data?.user.id ?? "anonymous"} off={view?.gamesOff}
      previewGoldBonus={previewAttendance.goldBonus}
      previewGameGold={demo ? previewCatchmind.gold + previewClaw.gold + previewFreeThrow.gold + previewSanta.gold + previewSubway.gold + previewExtraGold + previewStock.gold + previewAchievementGold : 0}
      previewAttendanceDate={previewAttendance.attendance.today}
      initial={{ gold: demo ? previewGold : me?.gold ?? 0, inventory: data?.inventory ?? { lottoTickets: 0, speettoTickets: 0, tagTickets: 0 },
        free: data?.dailyFree, freeLimits: data?.dailyFreeLimits, canPurchase: !!me && me.role === "player", serverTime: data?.serverTime ?? new Date().toISOString() }}
      transact={transactShop}
      onServerRead={state => {
        if (data) markViewedLottoDraw(data.user.id, path, "lotto" in state ? state.lotto.todayDraw : null, state.serverTime);
        if (data && (state.gold !== data.user.gold || state.inventory.lottoTickets !== data.inventory.lottoTickets || state.inventory.speettoTickets !== data.inventory.speettoTickets
          || state.inventory.tagTickets !== data.inventory.tagTickets
          || "kuji" in state && (state.kuji.boardId !== data.kuji.boardId || state.kuji.remaining !== data.kuji.remaining || state.kuji.nextPrice !== data.kuji.nextPrice))) void refresh();
      }}
      onPreviewChange={(state, ledger, score, lottoNotice, tag) => {
        markViewedLottoDraw(adminDemo ? "preview-admin" : previewUser.id, path, "lotto" in state ? state.lotto.todayDraw : null, state.serverTime);
        setPreviewShop({ gold: state.gold - previewAttendance.goldBonus - previewCatchmind.gold - previewClaw.gold - previewFreeThrow.gold - previewSanta.gold - previewSubway.gold - previewExtraGold - previewStock.gold - previewAchievementGoldRef.current, ledger: [...ledger], score, lottoNotice, tag });
      }}>
    <LaunchGiftProvider preview={demo} role={me?.role} state={data?.launchGift ?? { available: false, claimed: false }}
      serverTime={new Date(Date.now() + (demo ? 0 : serverClockOffset.current)).toISOString()}
      path={path} suspended={stockNoticeOpen || stockBlocked} claim={claimLaunchGift}>
      {me && !pc && !desktopGame && !desktopBoot && <DesktopBrand />}
      <main className={`app-shell ${pc || desktopBoot ? "pc-shell" : desktopGame ? "pc-shell pc-game" : showTabs ? "with-tabs" : ""}`}
        data-game={desktopGame || undefined}>
        {desktopBoot && <DesktopHeaderSkeleton />}
        {(pc || desktopGame) && me && <ScreenLoadBoundary route={route} online={online} onHome={home}>
          <Suspense fallback={<DesktopHeaderSkeleton />}>
            <DesktopHeader key={me.id} active={activeTab} path={path}
              go={headerGo}
              username={me.username} gold={me.gold} notices={unreadNoticeCount(noticesRead)}
              news={demo ? previewNotificationSummary(me.id) : data!.notifications} viewerId={me.id} demo={demo}/>
          </Suspense>
        </ScreenLoadBoundary>}
        {!online && (
          <div className="connection-banner" role="status">
            오프라인이에요. 게임 저장은 연결 후 가능해요.
          </div>
        )}
        {data && bootError && (
          <div className="connection-banner" role="status">
            최신 정보를 불러오지 못했어요.{" "}
            <button onClick={() => void refresh()}>다시 시도</button>
          </div>
        )}
        {/* Only between games: opening the page again in the middle of one would lose it. */}
        {updateReady && online && !!view && !!me && !subPage && (
          <div className="connection-banner" role="status">
            새 버전이 나왔어요.{" "}
            <button onClick={applyAppUpdate}>새로고침</button>
          </div>
        )}
        <NotificationToast notifications={data?.notifications.recent ?? []} userId={data?.user.id ?? null} preview={demo} go={headerGo}
          serverTime={new Date(Date.now() + (demo ? 0 : serverClockOffset.current)).toISOString()} />
        <div className="screen" ref={screenRef} data-route={route}>
          <ScreenLoadBoundary route={route} online={online} onHome={home}>
            <DesktopGameInfo.Provider value={desktopGame ? gameInfo(desktopGame, path) : undefined}>
              <Suspense fallback={skeleton}><Arrival path={path} passage={passage} screen={screenRef}>{content}</Arrival></Suspense>
            </DesktopGameInfo.Provider>
          </ScreenLoadBoundary>
        </div>
        {/* Stays mounted while signed in, so returning from a sub-page never
            re-inserts (and visibly shifts) the bar; sub-pages only hide it. */}
        {!!view && !!me && <TabBar active={tab ?? "/"} hidden={!showTabs}
          onNavigate={to => { if (to === path) window.scrollTo({ top: 0, behavior: reduced() ? "instant" : "smooth" }); else go(to); }} />}
        {stockNoticeOpen && <StockNotice onClose={() => setStockNoticeOpen(false)} />}
        {!demo && path === "/" && !stockNoticeOpen && me?.role === "player" && !!data?.rankResults?.length && <RankResultDialog results={data.rankResults}
          onClose={() => closeRankResults(data.rankResults)} onRanking={() => { closeRankResults(data.rankResults); go("/ranking"); }} />}
      </main>
    </LaunchGiftProvider>
    </ShopProvider>
    </CatchmindProvider>
    </ClawProvider>
      </AttendanceProvider>
    </CharacterProvider>
    </ProfileDirectoryProvider>
  );
}
