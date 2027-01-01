import type { SnackResponse } from "../shared/snack";
import type { YachtInput, YachtPollResponse, YachtResponse } from "../shared/yacht";
import type { VaultResponse } from "../shared/vault";
import type { QuizResponse } from "../shared/quiz";
import type { BungeoRequest, BungeoView } from "../shared/bungeo-api";
import type {
  ApiError,
  AuthResponse,
  BootstrapResponse, BootstrapSummary,
  GameId,
  CommutePoint,
  GameResponse,
  HistoryResponse,
  AttendanceState,
  AttendanceClaimResponse,
  ShopState, KujiResponse, KujiPurchaseInput, LottoResponse, LottoPurchaseInput,
  SpeettoResponse, SpeettoPurchaseInput, SpeettoRevealInput, SlotResponse, SlotSpinInput,
  CatchmindAction, CatchmindInput, CatchmindResponse, CatchmindPollResponse, CatchmindGalleryResponse,
  ClawCollection, ClawResponse, ClawPlayInput, ClawCoinInput, FreeThrowSetInput, FreeThrowFinishInput, FreeThrowFinishResponse, FreeThrowState,
  ArcadeFinishInput, ArcadeFinishResponse, ArcadeStartInput, ArcadeState, BingoAction, BingoCreateInput, BingoInput, BingoPollResponse, BingoResponse, ToiletAction, ToiletPollResponse, ToiletPushInput, ToiletResponse,
  SantaFinishInput, SantaFinishResponse, SantaRunInput, SantaState,
  SubwayFinishInput, SubwayFinishResponse, SubwayRunInput, SubwayState,
  LaunchGiftResponse, LuckPhotoResponse, RoomDomeInput, RoomSaveInput, RoomState, PasswordChangeInput, RankingResponse, TagDrawInput, TagEvolveInput, TagResponse, NotificationPeek, NotificationsResponse,
  AchievementsResponse, AchievementClaimInput, AchievementEventInput } from "../shared/types";
import type { GuestEntry, GuestPage } from "../shared/guestbook";
import type { Report, ReportAction, ReportKind, ReportReason } from "../shared/reports";
import type { PhotoReport, ReportedPhoto, VisitAnswer, VisitList } from "../shared/myroom";
import type { NoticesReadResponse } from "../shared/notices";
import type { OpsPost, PostInput } from "../shared/posts";
import type { ChatReaction, ChatReceipt, ChatSendInput, ChatUpdate } from "../shared/chat";
import { BINGO_RULES, type ArcadeGame } from "../shared/balance";
import type { RankingPeriod } from "../shared/ranking-periods";
import type { RankResult, RankResultKey } from "../shared/ranking-rewards";
import type { StockDetailView, StockMarketView, StockNewsPage, StockTradeInput, StockTradeResponse, StockUnchanged } from "../shared/stock-types";
import type { ArtKey } from "../shared/characters";
import type { MysteryActInput, MysteryKeepInput, MysteryStartInput, MysteryState, MysteryWriteResponse, SeasonState } from "../shared/mystery/types";
import type { AccountRecords, AccountsResponse } from "../shared/accounts";
import type { AdminState } from "../shared/admin";
import type { ConsoleHistory, ConsoleSave } from "../shared/console";
import type { SwitchId } from "../shared/game-switches";
import type { OlympicDayResult, OlympicFinishResponse, OlympicStartInput, OlympicStartResponse, OlympicsState } from "../shared/olympics/types";
import type { PushPreferences, PushSettingsResponse, PushSubscriptionInput } from "../shared/push";

export class ApiFailure extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}
/** Fired when the server refuses a play because the operator switched that game off. */
export const GAME_PAUSED_EVENT = "yegoom:game-paused";
function failure(status: number, body: unknown): ApiFailure {
  const error = (body as ApiError | null)?.error;
  if (error?.code === "GAME_PAUSED") window.dispatchEvent(new Event(GAME_PAUSED_EVENT));
  return new ApiFailure(status, error?.message ?? "요청을 처리하지 못했어요. 다시 시도해 주세요.", error?.code ?? "INVALID_RESPONSE");
}
/** The request never left this device (it was offline), so nothing was saved. */
export const notSent = (error: unknown): boolean => error instanceof ApiFailure && error.code === "OFFLINE";
export const accountChanged = (error: unknown): boolean => error instanceof ApiFailure && error.code === "ACCOUNT_CHANGED";
/** The server evaluated the request and refused it: nothing was saved. A lost
 * response, a server error or a missing or changed session proves nothing
 * about a receipt saved for the original account. */
// A disabled game rejects requests before looking up existing receipts.
export const refusedByServer = (error: unknown, retry = false): boolean =>
  error instanceof ApiFailure && error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status)
  && !accountChanged(error) && error.code !== "INVALID_RESPONSE" && !(retry && error.code === "GAME_PAUSED");
/** Not refused, but not kept either: it never left this device, nobody is signed in any more, or somebody else
 * is, or it was one too many. Anything else that went wrong says nothing about it. */
export const nothingKept = (error: unknown): boolean =>
  notSent(error) || accountChanged(error) || (error instanceof ApiFailure && (error.status === 401 || error.status === 429));
function invalidResponse(): never {
  throw new ApiFailure(0, "응답을 확인하지 못했어요. 다시 확인해 주세요.", "INVALID_RESPONSE");
}
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!navigator.onLine)
    throw new ApiFailure(
      0,
      "인터넷 연결을 확인해 주세요. 입력한 내용은 아직 저장되지 않았어요.",
      "OFFLINE",
    );
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiFailure(0, "연결하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw failure(response.status, body);
  // Fetch can resolve as soon as the headers arrive, then lose the body.
  // All endpoints here return objects. A broken 200 cannot settle a receipt.
  if (!body || typeof body !== "object" || Array.isArray(body)) invalidResponse();
  return body as T;
}
/** How long a request waits when the server should answer at once. */
export const ANSWER_LIMIT_MS = 12_000;
/** A drawing is up to about 400KB of text: leave a slow line (55kbps) time to send it. */
const DRAWING_LIMIT_MS = 60_000;
const READ_LATE = "연결이 늦어지고 있어요. 다시 불러올게요.";
const WRITE_LATE = "응답이 늦어 결과를 받지 못했어요. 지금 화면을 확인해 주세요.";
const CONFIRM_LATE = "응답이 늦어 결과를 받지 못했어요. 처리 결과를 다시 확인해 주세요.";
/** A phone that slept or changed networks can leave fetch waiting for the
 * headers or the body forever, without an error. Give up after `limit`.
 * The server may have done the work: read again after a write that ends here,
 * or send the same request again when it has a `requestId` (Catchmind).
 * Purchases keep their own receipts and are not bounded. */
async function bounded<T>(limit: number, message: string, send: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), limit);
  try {
    return await send(controller.signal);
  } catch (error) {
    if (controller.signal.aborted) throw new ApiFailure(0, message, "TIMEOUT");
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
async function clawRequest(path: string, expectedUserId: string, input?: ClawCoinInput | ClawPlayInput): Promise<ClawResponse> {
  const state = await accountRequest<ClawResponse>(expectedUserId, path, input && { method: "POST", body: JSON.stringify(input) });
  if (!Array.isArray(state.board) || typeof state.isAdmin !== "boolean"
    || ![state.version, state.generation, state.serverNow, state.nextPlayAt, state.coins].every(Number.isSafeInteger)) invalidResponse();
  return state;
}
/** Opens a bingo game. The server answers in lines while the AI writes the
 * words: `onProgress(words, of)` is called as they arrive, then the board (or
 * the refusal) comes last. */
function bingoCreate(viewerId: string, input: BingoCreateInput, onProgress: (words: number, of: number) => void): Promise<BingoResponse> {
  // The server gives up on the AI, or on a request it joined, within twice the AI's limit.
  return bounded(BINGO_RULES.ai.timeoutMs * 2 + ANSWER_LIMIT_MS, WRITE_LATE, signal => streamBingoCreate(viewerId, input, onProgress, signal));
}
async function streamBingoCreate(viewerId: string, input: BingoCreateInput, onProgress: (words: number, of: number) => void, signal: AbortSignal): Promise<BingoResponse> {
  if (!navigator.onLine) throw new ApiFailure(0, "인터넷 연결을 확인해 주세요. 입력한 내용은 아직 저장되지 않았어요.", "OFFLINE");
  let response: Response;
  try {
    response = await fetch("/api/bingo/create?stream=1", { method: "POST", signal, credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", "X-Expected-User-Id": viewerId }, body: JSON.stringify({ ...input, expectedUserId: viewerId }) });
  } catch { throw new ApiFailure(0, "서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.", "NETWORK"); }
  if (!response.ok || !response.body || !response.headers.get("Content-Type")?.includes("ndjson")) {
    const body = await response.json().catch(() => null) as (ApiError & BingoResponse) | null;
    if (response.ok && body?.bingo) return body;
    throw failure(response.status, body);
  }
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let buffer = "", done: BingoResponse | null = null;
  const take = (line: string) => {
    if (!line.trim()) return;
    let message: { progress?: number; of?: number; done?: BingoResponse; error?: { status: number; code: string; message: string } };
    // A line cut short by a proxy or a dropped connection is a lost answer, not a crash.
    try { message = JSON.parse(line); } catch { throw new ApiFailure(0, "응답이 끊겼어요. 빙고판을 다시 확인해 주세요.", "NETWORK"); }
    if (message.error) throw new ApiFailure(message.error.status, message.error.message, message.error.code);
    if (message.done) done = message.done;
    else if (typeof message.progress === "number") onProgress(message.progress, message.of ?? 30);
  };
  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>;
    try { chunk = await reader.read(); } catch { throw new ApiFailure(0, "응답이 끊겼어요. 빙고판을 다시 확인해 주세요.", "NETWORK"); }
    buffer += decoder.decode(chunk.value ?? new Uint8Array(), { stream: !chunk.done });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) take(line);
    if (chunk.done) break;
  }
  take(buffer);
  if (!done) throw new ApiFailure(0, "응답이 끊겼어요. 빙고판을 다시 확인해 주세요.", "NETWORK");
  return done;
}
/** Bind the operation to the account whose screen supplied its data. Browser cookies may have changed in another tab. */
function accountRequest<T>(expectedUserId: string, path: string, init?: RequestInit): Promise<T> {
  return request<T>(path, { ...init, headers: { "X-Expected-User-Id": expectedUserId } });
}
/** A photo out of a room in 마이룸. An <img> could not say on whose screen it is asked for, and it is never kept
 * anywhere: whoever may not see it any more does not get it out of a cache either. */
async function roomPhoto(viewerId: string, id: string, signal: AbortSignal): Promise<{ blob: Blob; at: number | null }> {
  let response: Response;
  try {
    response = await fetch(`/api/myroom/photos/${id}`, { signal, credentials: "same-origin", cache: "no-store", headers: { "X-Expected-User-Id": viewerId } });
  } catch { throw new ApiFailure(0, "연결하지 못했어요. 잠시 후 다시 시도해 주세요."); }
  if (!response.ok) throw failure(response.status, await response.json().catch(() => null));
  const at = Date.parse(response.headers.get("Last-Modified") ?? "");
  try { return { blob: await response.blob(), at: Number.isNaN(at) ? null : at }; } catch { return invalidResponse(); }
}
/** Fetch does not tell how much of a body has gone out. A photo does, so its wait can be shown. */
function sendPhoto<T>(expectedUserId: string, path: string, body: string, onProgress: (part: number) => void, signal?: AbortSignal): Promise<T> {
  if (!navigator.onLine) return Promise.reject(new ApiFailure(0, "인터넷 연결을 확인해 주세요.", "OFFLINE"));
  return new Promise((resolve, reject) => {
    const upload = new XMLHttpRequest();
    upload.open("POST", `/api${path}`);
    upload.setRequestHeader("Content-Type", "application/json");
    upload.setRequestHeader("X-Expected-User-Id", expectedUserId);
    upload.timeout = DRAWING_LIMIT_MS;
    upload.upload.onprogress = event => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
    upload.onload = () => {
      let answer: unknown = null;
      try { answer = JSON.parse(upload.responseText); } catch { /* Refused below. */ }
      if (upload.status >= 200 && upload.status < 300 && answer && typeof answer === "object") resolve(answer as T);
      else reject(failure(upload.status, answer));
    };
    upload.onerror = () => reject(new ApiFailure(0, "연결하지 못했어요. 잠시 후 다시 시도해 주세요."));
    upload.ontimeout = () => reject(new ApiFailure(0, WRITE_LATE, "TIMEOUT"));
    upload.onabort = () => reject(new ApiFailure(0, "보내기를 그만뒀어요.", "CANCELLED"));
    signal?.addEventListener("abort", () => upload.abort(), { once: true });
    upload.send(body);
  });
}
export function getBungeo(userId: string) {
  return accountRequest<BungeoView>(userId, "/bungeo");
}
export function postBungeo(userId: string, request: BungeoRequest, keepalive = false) {
  return accountRequest<BungeoView>(userId, "/bungeo", {
    method: "POST", body: JSON.stringify(request), keepalive,
  });
}
export const api = {
  pushSettings: (id: string) => accountRequest<PushSettingsResponse>(id, "/push"),
  updatePushSettings: (id: string, preferences: PushPreferences) =>
    accountRequest<PushSettingsResponse>(id, "/push/settings", { method: "POST", body: JSON.stringify({ preferences }) }),
  subscribePush: (id: string, subscription: PushSubscriptionInput) =>
    accountRequest<PushSettingsResponse>(id, "/push/subscribe", { method: "POST", body: JSON.stringify({ subscription }) }),
  unsubscribePush: (id: string) => accountRequest<PushSettingsResponse>(id, "/push/unsubscribe", { method: "POST", body: "{}" }),
  admin: (owner: string) => accountRequest<AdminState>(owner, "/admin"),
  commuteLocation: (owner: string) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal =>
    accountRequest<{ location: CommutePoint | null }>(owner, "/admin/commute-location", { signal })),
  saveCommuteLocation: (owner: string, point: CommutePoint) => bounded(ANSWER_LIMIT_MS, CONFIRM_LATE, signal =>
    accountRequest<{ location: CommutePoint }>(owner, "/admin/commute-location", { method: "PUT", signal, body: JSON.stringify(point) })),
  saveSettings: (owner: string, input: ConsoleSave) => accountRequest<AdminState>(owner, "/admin/settings", { method: "PUT", body: JSON.stringify({ ...input, expectedUserId: owner }) }),
  cancelSettings: (owner: string, changeId: string) => accountRequest<AdminState>(owner, `/admin/settings/${encodeURIComponent(changeId)}`, { method: "DELETE", body: JSON.stringify({ expectedUserId: owner }) }),
  adminHistory: (owner: string, { before, kind }: { before?: string | null; kind?: string }) =>
    accountRequest<ConsoleHistory>(owner, `/admin/history?${new URLSearchParams({ ...(before ? { before } : {}), ...(kind ? { kind } : {}) })}`),
  accounts: (owner: string) => accountRequest<AccountsResponse>(owner, "/admin/accounts"),
  accountRecords: (owner: string, id: string, { currency, before }: { currency?: string; before?: string | null }) =>
    accountRequest<AccountRecords>(owner, `/admin/accounts/${encodeURIComponent(id)}/records?${new URLSearchParams({ ...(currency ? { currency } : {}), ...(before ? { before } : {}) })}`),
  /** One account, "everyone", or a new one when there is no ID yet. */
  changeAccount: (owner: string, id: string, change: object) =>
    accountRequest<AccountsResponse>(owner, `/admin/accounts${id && `/${encodeURIComponent(id)}`}`, { method: "POST", body: JSON.stringify({ ...change, expectedUserId: owner }) }),
  saveGameSwitch: (game: SwitchId, enabled: boolean, expectedUserId: string) => request<AdminState>(`/admin/game-switches/${game}`, {
    method: "PUT", body: JSON.stringify({ enabled, expectedUserId }) }),
  updateProfile: (displayName: string, expectedUserId: string) => request<AuthResponse>("/me/profile", { method: "PUT", body: JSON.stringify({ displayName, expectedUserId }) }),
  uploadProfilePhoto: (photo: string, expectedUserId: string) => request<AuthResponse>("/me/photo", { method: "PUT", body: JSON.stringify({ photo, expectedUserId }) }),
  deleteProfilePhoto: (expectedUserId: string) => request<AuthResponse>("/me/photo", { method: "DELETE", body: JSON.stringify({ expectedUserId }) }),
  uploadLuckPhoto: (roundDate: string, image: string, owner: string) =>
    accountRequest<LuckPhotoResponse>(owner, "/games/luck/photo", { method: "PUT", body: JSON.stringify({ roundDate, image }) }),
  launchGift: (owner: string) => accountRequest<LaunchGiftResponse>(owner, "/events/launch-gift", { method: "POST", body: JSON.stringify({}) }),
  rankResultsSeen: (results: RankResultKey[], owner: string) =>
    accountRequest<{ results: RankResult[] }>(owner, "/ranking/results/seen", { method: "POST", body: JSON.stringify({ results: results.map(({ period, key }) => ({ period, key })) }) }),
  claw: (owner: string) => clawRequest("/claw", owner),
  /** Dolls won so far, for the shelf in 마이룸. */
  clawCollection: (owner: string) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal =>
    accountRequest<ClawCollection>(owner, "/claw/collection", { signal })),
  // Validate before the provider clears its pending id. A state snapshot
  // alone is not a receipt for this request.
  buyClawCoins: async (input: ClawCoinInput, owner: string) => {
    const state = await clawRequest("/claw/coins", owner, input);
    const receipt = state.purchase;
    if (!receipt || receipt.requestId !== input.requestId || receipt.quantity !== input.quantity
      || !Number.isSafeInteger(receipt.cost) || receipt.cost <= 0) invalidResponse();
    return state;
  },
  playClaw: async (input: ClawPlayInput, owner: string) => {
    const state = await clawRequest("/claw/play", owner, input);
    if (state.result?.requestId !== input.requestId || !Array.isArray(state.result.prizes)) invalidResponse();
    return state;
  },
  freeThrow: (owner: string) => accountRequest<FreeThrowState>(owner, "/freethrow"),
  startFreeThrowSet: (input: FreeThrowSetInput) => accountRequest<FreeThrowState>(input.expectedUserId, "/freethrow/sets", { method: "POST", body: JSON.stringify(input) }),
  finishFreeThrowSet: (input: FreeThrowFinishInput, owner: string) => accountRequest<FreeThrowFinishResponse>(owner, "/freethrow/finish", { method: "POST", body: JSON.stringify(input) }),
  arcade: (game: ArcadeGame, owner: string) => accountRequest<ArcadeState>(owner, `/arcade/${game}`),
  startArcadeSet: (game: ArcadeGame, input: ArcadeStartInput) => accountRequest<ArcadeState>(input.expectedUserId, `/arcade/${game}/sets`, { method: "POST", body: JSON.stringify(input) }),
  finishArcadeSet: (game: ArcadeGame, input: ArcadeFinishInput, owner: string) => accountRequest<ArcadeFinishResponse>(owner, `/arcade/${game}/finish`, { method: "POST", body: JSON.stringify(input) }),
  olympics: (owner: string) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal => accountRequest<OlympicsState>(owner, "/olympics", { signal })),
  olympicDay: (owner: string, date: string) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal =>
    accountRequest<OlympicDayResult>(owner, `/olympics/day?date=${encodeURIComponent(date)}`, { signal })),
  startOlympic: (input: OlympicStartInput) => bounded(ANSWER_LIMIT_MS, CONFIRM_LATE, signal =>
    accountRequest<OlympicStartResponse>(input.expectedUserId, "/olympics/start", { method: "POST", signal, body: JSON.stringify(input) })),
  /** A game left halfway goes on from here, also when the page is on its way out. */
  saveOlympic: (owner: string, attemptId: string, inputs: readonly unknown[]) =>
    accountRequest<{ saved: number }>(owner, "/olympics/save", { method: "POST", keepalive: true, body: JSON.stringify({ attemptId, inputs }) }),
  finishOlympic: (owner: string, attemptId: string, inputs: readonly unknown[]) => bounded(ANSWER_LIMIT_MS, CONFIRM_LATE, signal =>
    accountRequest<OlympicFinishResponse>(owner, "/olympics/finish", { method: "POST", signal, body: JSON.stringify({ attemptId, inputs }) })),
  santa: (owner: string) => accountRequest<SantaState>(owner, "/santa"),
  startSantaRun: (input: SantaRunInput) => accountRequest<SantaState>(input.expectedUserId, "/santa/runs", { method: "POST", body: JSON.stringify(input) }),
  finishSantaRun: (input: SantaFinishInput, owner: string) => accountRequest<SantaFinishResponse>(owner, "/santa/finish", { method: "POST", body: JSON.stringify(input) }),
  subway: (owner: string) => accountRequest<SubwayState>(owner, "/subway"),
  startSubwayRun: (input: SubwayRunInput, owner: string) => accountRequest<SubwayState>(owner, "/subway/runs", { method: "POST", body: JSON.stringify(input) }),
  finishSubwayRun: (input: SubwayFinishInput, owner: string) => accountRequest<SubwayFinishResponse>(owner, "/subway/finish", { method: "POST", body: JSON.stringify(input) }),
  mysterySeason: (expectedUserId: string) => accountRequest<SeasonState>(expectedUserId, "/mystery/season"),
  mystery: (episodeId: string, expectedUserId: string) => accountRequest<MysteryState>(expectedUserId, `/mystery?episode=${encodeURIComponent(episodeId)}`),
  startMysteryRun: (input: MysteryStartInput, expectedUserId: string) => accountRequest<MysteryState>(expectedUserId, "/mystery/runs", { method: "POST", body: JSON.stringify(input) }),
  actMystery: (input: MysteryActInput, expectedUserId: string) => accountRequest<MysteryWriteResponse>(expectedUserId, "/mystery/actions", { method: "POST", body: JSON.stringify(input) }),
  keepMystery: (input: MysteryKeepInput, expectedUserId: string) => accountRequest<MysteryWriteResponse>(expectedUserId, "/mystery/keep", { method: "POST", body: JSON.stringify(input) }),
  vault: (viewerId: string, before?: string) => accountRequest<VaultResponse>(viewerId, `/vault${before ? `?before=${encodeURIComponent(before)}` : ""}`),
  vaultEnter: (viewerId: string, roundId: string, amount: number) => accountRequest<VaultResponse>(viewerId, "/vault/enter", {
    method: "POST", body: JSON.stringify({ roundId, amount }),
  }),
  room: (viewerId: string) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal =>
    accountRequest<RoomState>(viewerId, "/myroom", { signal })),
  saveRoom: (viewerId: string, input: RoomSaveInput) => bounded(ANSWER_LIMIT_MS, WRITE_LATE, signal =>
    accountRequest<RoomState>(viewerId, "/myroom/save", { method: "POST", signal, body: JSON.stringify(input) })),
  roomPhoto: (viewerId: string, id: string) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal => roomPhoto(viewerId, id, signal)),
  sendRoomPhoto: (viewerId: string, input: { requestId: string; lab: boolean; photo: string }, onProgress: (part: number) => void, signal: AbortSignal) =>
    sendPhoto<{ id: string }>(viewerId, "/myroom/photos", JSON.stringify(input), onProgress, signal),
  reportRoomPhoto: (viewerId: string, id: string, reason: PhotoReport) => bounded(ANSWER_LIMIT_MS, WRITE_LATE, signal =>
    accountRequest<{ ok: true }>(viewerId, `/myroom/photos/${id}/report`, { method: "POST", signal, body: JSON.stringify({ reason }) })),
  guestbookBadge: (viewerId: string) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal =>
    accountRequest<{ latest: number | null }>(viewerId, "/myroom/guestbook", { signal })),
  guestbook: (viewerId: string, roomId: string, before?: number) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal =>
    accountRequest<GuestPage>(viewerId, `/myroom/guestbook/${encodeURIComponent(roomId)}${before ? '?before=' + before : ''}`, { signal })),
  leaveNote: (viewerId: string, roomId: string, text: string, requestId: string) => bounded(ANSWER_LIMIT_MS, WRITE_LATE, signal =>
    accountRequest<GuestEntry>(viewerId, `/myroom/guestbook/${encodeURIComponent(roomId)}`, { method: "POST", signal, body: JSON.stringify({ text, requestId }) })),
  removeNote: (viewerId: string, roomId: string, id: number) => bounded(ANSWER_LIMIT_MS, WRITE_LATE, signal =>
    accountRequest<{ ok: true }>(viewerId, `/myroom/guestbook/${encodeURIComponent(roomId)}/${id}/remove`, { method: "POST", signal, body: "{}" })),
  reportNote: (viewerId: string, roomId: string, id: number, reason: ReportReason) => bounded(ANSWER_LIMIT_MS, WRITE_LATE, signal =>
    accountRequest<{ ok: true }>(viewerId, `/myroom/guestbook/${encodeURIComponent(roomId)}/${id}/report`, { method: "POST", signal, body: JSON.stringify({ reason }) })),
  roomVisits: (viewerId: string) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal => accountRequest<VisitList>(viewerId, "/myroom/visits", { signal })),
  visitRoom: (viewerId: string, roomId: string) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal =>
    accountRequest<VisitAnswer>(viewerId, `/myroom/visits/${encodeURIComponent(roomId)}`, { signal })),
  reportedPhotos: (viewerId: string) => accountRequest<{ photos: ReportedPhoto[] }>(viewerId, "/admin/myroom/photos"),
  settlePhoto: (viewerId: string, id: string, remove: boolean) =>
    accountRequest<{ photos: ReportedPhoto[] }>(viewerId, `/admin/myroom/photos/${id}`, { method: "PUT", body: JSON.stringify({ remove, expectedUserId: viewerId }) }),
  reports: (viewerId: string) => accountRequest<{ reports: Report[] }>(viewerId, "/admin/reports"),
  settleReport: (viewerId: string, kind: ReportKind, id: number, action: ReportAction) =>
    accountRequest<{ reports: Report[] }>(viewerId, `/admin/reports/${kind}/${id}`, { method: "PUT", body: JSON.stringify({ action, expectedUserId: viewerId }) }),
  /** The level the room is widened to, for the price that was shown. */
  expandRoom: (viewerId: string, level: number, gold: number) => bounded(ANSWER_LIMIT_MS, WRITE_LATE, signal =>
    accountRequest<RoomState>(viewerId, "/myroom/expand", { method: "POST", signal, body: JSON.stringify({ level, gold }) })),
  /** The glass case, for the price that was shown. The same request is never paid for twice. */
  buyDome: (viewerId: string, requestId: string, gold: number) => bounded(ANSWER_LIMIT_MS, WRITE_LATE, signal =>
    accountRequest<RoomState>(viewerId, "/myroom/dome", { method: "POST", signal, body: JSON.stringify({ requestId, gold } satisfies RoomDomeInput) })),
  snack: (viewerId: string) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal =>
    accountRequest<SnackResponse>(viewerId, "/snack", { signal })),
  snackOrder: (viewerId: string, roundDate: string, cards: number[], request: number) => bounded(ANSWER_LIMIT_MS, WRITE_LATE, signal =>
    accountRequest<SnackResponse>(viewerId, "/snack/order", { method: "POST", signal, body: JSON.stringify({ roundDate, cards, request }) })),
  quiz: (viewerId: string, before?: string) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal =>
    accountRequest<QuizResponse>(viewerId, `/quiz${before ? `?before=${encodeURIComponent(before)}` : ""}`, { signal })),
  quizStart: (viewerId: string, roundId: string) => bounded(ANSWER_LIMIT_MS, WRITE_LATE, signal =>
    accountRequest<QuizResponse>(viewerId, "/quiz/start", { method: "POST", signal, body: JSON.stringify({ roundId }) })),
  quizAnswer: (viewerId: string, roundId: string, answer: number) => bounded(ANSWER_LIMIT_MS, WRITE_LATE, signal =>
    accountRequest<QuizResponse>(viewerId, "/quiz/answer", { method: "POST", signal, body: JSON.stringify({ roundId, answer }) })),
  chat: (viewerId: string, query: string) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal => accountRequest<ChatUpdate>(viewerId, `/chat${query}`, { signal })),
  sendChat: (viewerId: string, input: ChatSendInput, onProgress: (part: number) => void) => input.image
    ? sendPhoto<ChatReceipt>(viewerId, "/chat", JSON.stringify(input), onProgress)
    : bounded(ANSWER_LIMIT_MS, WRITE_LATE, signal => accountRequest<ChatReceipt>(viewerId, "/chat", { method: "POST", signal, body: JSON.stringify(input) })),
  reactToChat: (viewerId: string, id: number, kind: ChatReaction | null) => bounded(ANSWER_LIMIT_MS, WRITE_LATE, signal =>
    accountRequest<ChatReceipt>(viewerId, `/chat/${id}/reaction`, { method: "PUT", signal, body: JSON.stringify({ kind }) })),
  reportChat: (viewerId: string, id: number, reason: ReportReason) => bounded(ANSWER_LIMIT_MS, WRITE_LATE, signal =>
    accountRequest<{ ok: true }>(viewerId, `/chat/${id}/report`, { method: "POST", signal, body: JSON.stringify({ reason }) })),
  bingo: (viewerId: string, since?: number) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal =>
    accountRequest<BingoPollResponse>(viewerId, `/bingo${since === undefined ? "" : `?since=${since}`}`, { signal })),
  bingoCreate,
  bingoAction: (viewerId: string, action: BingoAction, input: BingoInput) => bounded(ANSWER_LIMIT_MS, WRITE_LATE, signal =>
    accountRequest<BingoResponse>(viewerId, `/bingo/${action}`, { method: "POST", signal, body: JSON.stringify({ ...input, expectedUserId: viewerId }) })),
  yacht: (viewerId: string, since?: number) => accountRequest<YachtPollResponse>(viewerId, `/yacht${since === undefined ? "" : `?since=${since}`}`),
  yachtSingle: (viewerId: string) => accountRequest<YachtResponse>(viewerId, "/yacht-single"),
  yachtSingleAction: (viewerId: string, input: YachtInput) => accountRequest<YachtResponse>(viewerId, `/yacht-single/${input.action}`, { method: "POST", body: JSON.stringify(input) }),
  yachtAction: (viewerId: string, input: YachtInput) => accountRequest<YachtResponse>(viewerId, `/yacht/${input.action}`, { method: "POST", body: JSON.stringify(input) }),
  toilet: (since?: string) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal =>
    request<ToiletPollResponse>(`/toilet${since === undefined ? "" : `?since=${encodeURIComponent(since)}`}`, { signal })),
  toiletAction: (action: ToiletAction, input: ToiletPushInput) => bounded(ANSWER_LIMIT_MS, WRITE_LATE, signal =>
    request<ToiletResponse>(`/toilet/${action}`, { method: "POST", signal, body: JSON.stringify(input) })),
  catchmind: (since?: number) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal =>
    request<CatchmindPollResponse>(`/catchmind${since === undefined ? "" : `?since=${since}`}`, { signal })),
  catchmindGallery: (before?: number) => request<CatchmindGalleryResponse>(`/catchmind/gallery${before === undefined ? "" : `?before=${before}`}`),
  /** Only this account's own finished drawings; `roundId` reads the one that hangs in 마이룸. */
  myCatchmindGallery: (owner: string, before?: number, roundId?: string) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal =>
    accountRequest<CatchmindGalleryResponse>(owner, `/catchmind/gallery?mine=1${before === undefined ? "" : `&before=${before}`}${roundId === undefined ? "" : `&roundId=${encodeURIComponent(roundId)}`}`, { signal })),
  catchmindAction: (action: CatchmindAction, input: CatchmindInput) => bounded(action === "publish" ? DRAWING_LIMIT_MS : ANSWER_LIMIT_MS, CONFIRM_LATE, signal =>
    request<CatchmindResponse>(`/catchmind/${action}`, { method: "POST", signal, body: JSON.stringify(input) })),
  attendance: (month: string, owner: string) =>
    accountRequest<{ attendance: AttendanceState }>(owner, `/me/attendance?month=${encodeURIComponent(month)}`),
  claimAttendance: (owner: string) => accountRequest<AttendanceClaimResponse>(owner, "/me/attendance", { method: "POST", body: JSON.stringify({}) }),
  character: (character: ArtKey, owner: string, migrate = false) =>
    accountRequest<AuthResponse>(owner, "/me/character", { method: "PUT", body: JSON.stringify({ character, migrate, ...(migrate ? { expectedUserId: owner } : {}) }) }),
  shop: (expectedUserId: string) => accountRequest<ShopState>(expectedUserId, "/shop"),
  kuji: (expectedUserId: string) => accountRequest<KujiResponse>(expectedUserId, "/shop/kuji"),
  lotto: (expectedUserId: string) => accountRequest<LottoResponse>(expectedUserId, "/shop/lotto"),
  speetto: (expectedUserId: string) => accountRequest<SpeettoResponse>(expectedUserId, "/shop/speetto"),
  slot: (expectedUserId: string) => accountRequest<SlotResponse>(expectedUserId, "/shop/slot"),
  tag: (expectedUserId: string) => accountRequest<TagResponse>(expectedUserId, "/shop/tag"),
  buyKuji: (input: KujiPurchaseInput, expectedUserId: string) => accountRequest<KujiResponse>(expectedUserId, "/shop/kuji", { method: "POST", body: JSON.stringify(input) }),
  buyLotto: (input: LottoPurchaseInput, expectedUserId: string) => accountRequest<LottoResponse>(expectedUserId, "/shop/lotto", { method: "POST", body: JSON.stringify(input) }),
  buySpeetto: (input: SpeettoPurchaseInput, expectedUserId: string) => accountRequest<SpeettoResponse>(expectedUserId, "/shop/speetto", { method: "POST", body: JSON.stringify(input) }),
  spinSlot: (input: SlotSpinInput, expectedUserId: string) => accountRequest<SlotResponse>(expectedUserId, "/shop/slot", { method: "POST", body: JSON.stringify(input) }),
  drawTag: (input: TagDrawInput, expectedUserId: string) => accountRequest<TagResponse>(expectedUserId, "/shop/tag", { method: "POST", body: JSON.stringify(input) }),
  equipTag: (tagId: string | null, expectedUserId: string) => accountRequest<TagResponse>(expectedUserId, "/me/nickname-tag", { method: "PUT", body: JSON.stringify({ tagId }) }),
  discardTag: (tagId: string, expectedUserId: string) => accountRequest<TagResponse>(expectedUserId, "/me/nickname-tag/discard", { method: "POST", body: JSON.stringify({ tagId }) }),
  evolveTag: (input: TagEvolveInput, expectedUserId: string) => accountRequest<TagResponse>(expectedUserId, "/me/nickname-tag/evolve", { method: "POST", body: JSON.stringify(input) }),
  revealSpeetto: (input: SpeettoRevealInput, expectedUserId: string) => accountRequest<SpeettoResponse>(expectedUserId, "/shop/speetto/reveal", { method: "POST", body: JSON.stringify(input) }),
  stock: (owner: string, since?: string) => accountRequest<StockMarketView | StockUnchanged>(owner, `/stock${since ? `?since=${encodeURIComponent(since)}` : ""}`),
  stockDetail: (owner: string, ticker: string) => accountRequest<StockDetailView>(owner, `/stock/${ticker}`),
  stockNews: (owner: string, before?: string) => accountRequest<StockNewsPage>(owner, `/stock/news${before ? `?before=${encodeURIComponent(before)}` : ""}`),
  tradeStock: (input: StockTradeInput, owner: string) => accountRequest<StockTradeResponse>(owner, "/stock/trade", { method: "POST", body: JSON.stringify(input) }),
  addMarketHoliday: (date: string, reason: string, expectedUserId: string) => request<AdminState>("/admin/market-holidays", { method: "POST", body: JSON.stringify({ date, reason, expectedUserId }) }),
  posts: (owner: string) => accountRequest<{ posts: OpsPost[] }>(owner, "/admin/posts"),
  savePost: (owner: string, post: PostInput) => accountRequest<{ posts: OpsPost[] }>(owner, "/admin/posts", { method: "POST", body: JSON.stringify(post) }),
  removePost: (owner: string, id: string) => accountRequest<{ posts: OpsPost[] }>(owner, `/admin/posts/${id}`, { method: "DELETE", body: JSON.stringify({}) }),
  setStockAi: (setting: { enabled?: boolean; provider?: "anthropic" | "openai" }, owner: string) =>
    accountRequest<AdminState>(owner, "/admin/stock/ai", { method: "PUT", body: JSON.stringify(setting) }),
  setStockNewsHidden: (id: string, hidden: boolean, owner: string) =>
    accountRequest<AdminState>(owner, `/admin/stock/news/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ hidden }) }),
  removeMarketHoliday: (date: string, owner: string) =>
    accountRequest<AdminState>(owner, `/admin/market-holidays/${date}`, { method: "DELETE", body: JSON.stringify({}) }),
  history: (id: GameId) => request<HistoryResponse>(`/games/${id}/history`),
  wake: (roundDate: string, owner: string) => accountRequest<GameResponse>(owner, "/games/wake/wake", { method: "POST", body: JSON.stringify({ roundDate }) }),
  checkLocation: (roundDate: string, point: CommutePoint, owner: string) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal =>
    accountRequest<{ inside: boolean }>(owner, "/games/commute/location", { method: "POST", signal, body: JSON.stringify({ roundDate, latitude: point.latitude, longitude: point.longitude }) })),
  commute: (roundDate: string, input: ({ method: "gps" } & CommutePoint) | { method: "manual" }, owner: string) => bounded(ANSWER_LIMIT_MS, CONFIRM_LATE, signal =>
    accountRequest<GameResponse>(owner, "/games/commute/arrive", { method: "POST", signal, body: JSON.stringify(
      input.method === "manual" ? { roundDate, method: "manual" } : { roundDate, method: "gps", latitude: input.latitude, longitude: input.longitude }) })),
  leave: (id: GameId, roundDate: string, owner: string) => bounded(ANSWER_LIMIT_MS, CONFIRM_LATE, signal =>
    accountRequest<GameResponse>(owner, `/games/${id}/leave`, { method: "POST", signal, body: JSON.stringify({ roundDate }) })),
  bootstrapSummary: (owner: string) => bounded(ANSWER_LIMIT_MS, READ_LATE, signal =>
    request<BootstrapSummary | BootstrapResponse>("/bootstrap", { signal, headers: { "X-Bootstrap-Summary-For": owner } })),
  bootstrap: () => bounded(ANSWER_LIMIT_MS, "연결이 늦어지고 있어요. 다시 연결해 주세요.", signal => request<BootstrapResponse>("/bootstrap", { signal })),
  achievements: (owner: string) => accountRequest<AchievementsResponse>(owner, "/achievements"),
  claimAchievement: (owner: string, input: AchievementClaimInput) => accountRequest<AchievementsResponse>(owner, "/achievements/claim", { method: "POST", body: JSON.stringify(input) }),
  achievementEvent: (owner: string, input: AchievementEventInput) => accountRequest<AchievementsResponse>(owner, "/achievements/events", { method: "POST", body: JSON.stringify(input) }),
  readNotices: (owner: string, ids: string[]) => accountRequest<NoticesReadResponse>(owner, "/notices/read", { method: "POST", body: JSON.stringify({ ids }) }),
  notifications: (owner: string, before?: string) =>
    accountRequest<NotificationsResponse>(owner, `/notifications${before ? `?before=${encodeURIComponent(before)}` : ""}`),
  notificationsPeek: (owner: string) => accountRequest<NotificationPeek>(owner, "/notifications?peek=1"),
  ranking: (period: RankingPeriod, owner: string) => accountRequest<RankingResponse>(owner, `/ranking?period=${period}`),
  rankingHistory: (period: RankingPeriod, before: string, owner: string) =>
    accountRequest<Pick<RankingResponse, "history" | "nextBefore">>(owner, `/ranking?period=${period}&before=${encodeURIComponent(before)}&view=history`),
  changePassword: (input: PasswordChangeInput) => request<{ ok: true }>("/me/password", {
    method: "PUT", body: JSON.stringify(input),
  }),
  login: (username: string, password: string) =>
    request<AuthResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  logout: () => request<{ ok: true }>("/auth/logout", { method: "POST" }),
  predict: (id: GameId, value: string, roundDate: string, owner: string) =>
    accountRequest<GameResponse>(owner, `/games/${id}/prediction`, { method: "PUT", body: JSON.stringify({ value, roundDate }) }),
  answer: (id: GameId, value: string, hint: string, roundDate: string, owner: string) =>
    accountRequest<GameResponse>(owner, `/games/${id}/answer`, { method: "PUT", body: JSON.stringify({ value, hint, roundDate }) }),
  reveal: (id: GameId, roundDate: string, owner: string) =>
    accountRequest<GameResponse>(owner, `/games/${id}/reveal`, { method: "POST", body: JSON.stringify({ roundDate }) }),
};
