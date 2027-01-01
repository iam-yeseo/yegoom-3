import { CATCHMIND_ROUND } from './ledger-source';
import { advancePosts, knownPosts, postsRoute, readPosts } from './posts';
import { isPostId } from '../shared/posts';
import { AccountError, accountsRoute } from './accounts';
import { AdminAccessError } from './admin-grant';
import type { AttendanceState, BootstrapResponse, BootstrapSummary, GameId, GameState, GameResult, GameHistoryRound, User, LedgerEntry, NicknameTagView } from '../shared/types';
import { attendanceCycleDay, attendancePayout, attendanceReward, attendanceSince, attendanceTickets, CATCHMIND_RULES } from '../shared/balance';
import { predictionPlaces, predictionPointsForRules, predictionRulesAt, storedPredictionRules } from '../shared/game-settings';
import type { AdminState } from '../shared/admin';
import type { PredictionRules } from '../shared/types';
import { ConsoleError, cancelPlanned, loadConsole, readConsole, readConsoleHistory, saveConsole } from './console';
import { publicValues } from '../shared/console-fields';
import { rulesForRound, roundSnapshotWrites } from './game-settings';
import { defaultCharacter, isArtKey, type ArtKey } from '../shared/characters';
import { DUMMY_HASH, hashPassword, hashToken, randomToken, verifyPassword } from './crypto';
import { PASSWORD_RULES, validNewPassword } from '../shared/password';
import { GAME_IDS, GAME_RULES, isGameId, kstDate, kstTime, kstTimestamp, TIME_ZONE, validValue, valueDifference, weekStart } from './rules';
import { readDailyShopState, readKujiSummary, readLottoNotice, settleDueLotto, ShopError, shopRoute } from './shop';
import { RankingError, readRanking, readRankingHistory } from './ranking';
import { equipTag, evolveTag, tagShopRoute, discardTag } from './nickname-tags';
import type { NicknameTagGrade } from '../shared/nickname-tags';
import { CatchmindError, catchmindRoute, readCatchmindGallery, readCatchmindImage, readCatchmindSummary } from './catchmind';
import { FreeThrowError, finishFreeThrowSet, getFreeThrowState, getFreeThrowSummary, startFreeThrowSet } from './freethrow';
import { SantaError, finishSantaRun, getSantaState, getSantaSummary, startSantaRun } from './santa';
import { SubwayError, finishSubwayRun, getSubwayState, getSubwaySummary, startSubwayRun } from './subway';
import { MysteryError, actMystery, getMysterySeason, getMysteryState, keepMystery, startMysteryRun } from './mystery';
import { EscapeError, playEscape } from './escape';
import { allowGuestStart, newGuest, readGuest } from './escape-guest';
import { OlympicsError, finishOlympicGame, getOlympicDay, getOlympicsState, readOlympicsSummary, saveOlympicGame, settleOlympics, startOlympicGame } from './olympics';
import { ArcadeError, finishArcadeSet, getArcadeState, getArcadeSummaries, startArcadeSet } from './arcade';
import { BingoError, bingoRoute, readBingoSummary } from './bingo';
import { openaiBingoWords } from './bingo-ai';
import { yachtSingleRoute } from './yacht-single';
import { YachtError, readYachtSummary, yachtRoute } from './yacht';
import { ToiletError, readToiletSummary, toiletRoute } from './toilet';
import { BungeoError, bungeoRoute } from './bungeo';
import { ChatError, readChat, readChatPhoto, reactToChat, sendChat } from './chat';
import { CHAT_OFF_MESSAGE, CHAT_RULES } from '../shared/chat';
import type { ReportKind } from '../shared/reports';
import { ROOM_PHOTO } from '../shared/myroom';
import { advanceVault, readVaultSummary, VaultError, vaultRoute } from './vault';
import { settleDayBest } from './day-best';
import { advanceQuiz, quizArchive, QuizError, quizRoute, readQuizSummary } from './quiz';
import { buyDome, dollsOnShow, RoomError, roomRoute, saveRoom } from './myroom';
import { readReportedPhotos, readRoomPhoto, reportRoomPhoto, settlePhoto, uploadRoomPhoto } from './myroom-photos';
import { guestbookBadge, leaveNote, readGuestbook, removeNote, reportNote } from './guestbook';
import { readReports, settleReport, tellOperators } from './reports';
import { readVisits, visitRoom } from './myroom-visits';
import { advanceSnack, readSnackSummary, SnackError, snackRoute } from './snack';
import { refillQuiz } from './quiz-ai';
import { soloWindows } from './solo-hours';
import { GameSwitchError, isGameOff, readGamesOff, saveGameSwitch } from './game-switches';
import { GAME_OFF_MESSAGE, SHOP_OFF_MESSAGE, REST_MESSAGE, blockedWhileOff, isSwitchGame, restsOn } from '../shared/game-switches';
import { ClawError, getClawCollection, getClawState, getClawSummary, purchaseClawCoins, playClaw } from './claw';
import { LaunchGiftError, getLaunchGiftState, claimLaunchGift } from './launch-gift';
import { ProfileError, updateProfile, uploadProfilePhoto, deleteProfilePhoto, readProfilePhoto } from './profile';
import { PhotoError } from './photos';
import { PROFILE_PHOTO, LUCK_PHOTO } from '../shared/profile';
import { LuckPhotoError, uploadLuckPhoto, readLuckPhoto, luckPhotoUrl } from './luck-photos';
import { notificationsRoute, peekNotifications, readNotificationSummary, NotificationError, notify } from './notifications';
import { pushAction, pushConfig, pushSettings, type PushEnv } from './push';
import { dispatchPush } from './push-delivery';
import { isNoticeId, parseNoticesRead } from '../shared/notices';
import { expiredLoginAttempts, maintainDatabase } from './maintenance';
import { AchievementError, achievementScopesFor, claimAchievement, readAchievements, recordAchievementEvent, syncAchievements, syncAchievementsFor } from './achievements';
import { RankResultError, markRankResultsSeen, readRankResults, settleDueRankingRewards } from './ranking-rewards';
import { scoreGameDate } from '../shared/ranking-periods';
import { CommuteError, adminCommuteLocation, checkArrival, confirmArrival } from './commute';
import { StockError, commuteBaseline, addMarketHoliday, advanceStocks, readAdminStockNews, readMarketHolidays, readStockDetail, readStockHome, readStockMarket, readStockNews, removeMarketHoliday, runStockCron, setStockNewsHidden, stockCronDue, stockPricesMoved, stockSecret, tradeStock } from './stocks';
import { aiWriters, isAiProvider, openaiWriter, readAiStatus, saveAiSettings } from './stock-ai';
import { BINGO_RULES, FEATURES, PLAY_RULES, isArcadeGame, nextOpenAt, playClosed, restReason, scoreCounts } from '../shared/balance';
import { weeklyScores } from './weekly-scores';

export interface Env extends PushEnv { DB: D1Database; ASSETS: Fetcher; STOCK_SEED_SECRET?: string; ANTHROPIC_API_KEY?: string; OPENAI_API_KEY?: string }
interface UserRow { id: string; username: string; display_name: string; password_hash: string; role: 'player' | 'admin'; active: number; character: ArtKey | null; photo_version: number | null; notices_read_json?: string | null; rank_hidden: number; chat_off: number; temp_password_until: number | null }
interface RoundRow { leave_at: number | null; arrival_method: 'gps' | 'manual' | null; answer: string | null; hint: string; reveal_at: number | null; revealed_at: number | null; settings_json: string | null }
interface PredictionRow { player_id: string; username: string; display_name: string; value: string; character: ArtKey | null; photo_version: number | null }
interface ProfileRow { id: string; username: string; display_name: string; role: 'player' | 'admin'; active: number; character: ArtKey | null; photo_version: number | null }
interface BootstrapProfile extends ProfileRow { rank_hidden: number; gold: number; weeklyScore: number; lottoTickets: number; speettoTickets: number; tagTickets: number; tag_grade: NicknameTagGrade | null; tag_text: string | null }
interface UnsettledRound extends RoundRow { game_id: GameId; round_date: string }
class HttpError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
const SESSION_AGE_SECONDS = 90 * 24 * 60 * 60;
const COOKIE_NAME = 'yegoom_session';
const json = (data: unknown, status = 200, headers?: HeadersInit) => {
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Content-Type', 'application/json; charset=utf-8');
  responseHeaders.set('Cache-Control', 'no-store');
  responseHeaders.set('X-Content-Type-Options', 'nosniff');
  return new Response(JSON.stringify(data), { status, headers: responseHeaders });
};
function cookie(request: Request, token: string, maxAge: number): string {
  const host = new URL(request.url).hostname;
  const secure = host !== 'localhost' && host !== '127.0.0.1' && host !== '[::1]';
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}
function sessionToken(request: Request): string | null {
  const match = request.headers.get('Cookie')?.split(';').map(value => value.trim()).find(value => value.startsWith(`${COOKIE_NAME}=`));
  const token = match?.slice(COOKIE_NAME.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
}
function requireSameOrigin(request: Request): void {
  const origin = request.headers.get('Origin');
  if (origin !== new URL(request.url).origin || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    throw new HttpError(403, 'ORIGIN_REJECTED', '이 페이지에서 다시 시도해 주세요.');
  }
}
async function body(request: Request, maxBytes = 4096): Promise<Record<string, unknown>> {
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) throw new HttpError(415, 'INVALID_CONTENT_TYPE', 'JSON 요청만 사용할 수 있어요.');
  if (Number(request.headers.get('Content-Length') || 0) > maxBytes) throw new HttpError(413, 'BODY_TOO_LARGE', '입력 내용이 너무 길어요.');
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, 'INVALID_BODY', '입력 내용을 확인해 주세요.');
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    length += part.value.byteLength;
    if (length > maxBytes) { await reader.cancel(); throw new HttpError(413, 'BODY_TOO_LARGE', '입력 내용이 너무 길어요.'); }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value as Record<string, unknown>;
  } catch { throw new HttpError(400, 'INVALID_BODY', '입력 내용을 확인해 주세요.'); }
}
async function requireUser(request: Request, env: Env, now: number): Promise<UserRow> {
  const token = sessionToken(request);
  if (!token) throw new HttpError(401, 'UNAUTHENTICATED', '로그인이 필요해요.');
  const user = await env.DB.prepare(`SELECT u.*, (SELECT version FROM console_version WHERE id = 1) AS console_version
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`).bind(await hashToken(token), now).first<UserRow & { console_version: number }>();
  if (!user) throw new HttpError(401, 'UNAUTHENTICATED', '다시 로그인해 주세요.');
  await loadConsole(env.DB, user.console_version);
  return user;
}
/** The equipped tag joined on the same row; no extra query. */
const tagOf = (row: { tag_grade: NicknameTagGrade | null; tag_text: string | null } | null | undefined): NicknameTagView | null =>
  row?.tag_grade && row.tag_text ? { grade: row.tag_grade, text: row.tag_text } : null;
const EQUIPPED_TAG_JOIN = 'LEFT JOIN nickname_tags t ON t.user_id = u.id AND t.equipped = 1';
function userView(user: UserRow, balance: { gold: number; weeklyScore: number; photo_version: number | null; tag_grade: NicknameTagGrade | null; tag_text: string | null } | null | undefined): User {
  return { id: user.id, username: user.username, displayName: user.display_name, role: user.role,
    gold: balance?.gold ?? 0, weeklyScore: balance?.weeklyScore ?? 0, character: user.character,
    photoVersion: balance?.photo_version ?? null, tag: tagOf(balance),
    ...(user.chat_off ? { chatOff: true as const } : {}), ...(user.temp_password_until != null ? { mustChangePassword: true as const } : {}) };
}
async function publicUser(db: D1Database, user: UserRow, now: Date): Promise<User> {
  const balance = await db.prepare(`SELECT COALESCE(b.gold, 0) AS gold,
      COALESCE((SELECT SUM(amount) FROM ledger WHERE currency = 'score' AND week_start = ? AND user_id = u.id), 0) AS weeklyScore,
      CASE WHEN p.user_id IS NOT NULL THEN u.photo_version ELSE NULL END AS photo_version,
      t.grade AS tag_grade, t.text AS tag_text
    FROM users u LEFT JOIN user_balances b ON b.user_id = u.id LEFT JOIN user_photos p ON p.user_id = u.id ${EQUIPPED_TAG_JOIN}
    WHERE u.id = ?`).bind(weekStart(now), user.id).first<Pick<BootstrapProfile, 'gold' | 'weeklyScore' | 'photo_version' | 'tag_grade' | 'tag_text'>>();
  return userView(user, balance);
}
async function consumeLoginLimit(db: D1Database, username: string, ip: string, now: number): Promise<void> {
  // Wrong passwords from one address count against that address and its tries at this name. The name on its own has a far
  // higher ceiling: at ten tries, anyone who knew a name could keep its owner out; with none, many addresses could guess forever.
  const [ipBucket, pairBucket, userBucket] = await Promise.all([hashToken(`ip:${ip}`), hashToken(`user:${username}:ip:${ip}`), hashToken(`user:${username}`)]);
  const limits = [30, 10, 100], admitted = 'EXISTS (SELECT 1 FROM login_attempts WHERE bucket = ? AND attempts <= 30 AND expires_at > ?)';
  const increment = (bucket: string, limit: number, admission: string, bindings: (number | string)[]) =>
    db.prepare(`INSERT INTO login_attempts (bucket, attempts, expires_at) SELECT ?, 1, ? WHERE ${admission}
      ON CONFLICT(bucket) DO UPDATE SET attempts = CASE WHEN expires_at <= ? THEN 1 ELSE attempts + 1 END,
        expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END
      WHERE expires_at <= ? OR attempts <= ? RETURNING attempts`)
      .bind(bucket, now + 15 * 60_000, ...bindings, now, now, now, limit);
  const results = await db.batch([
    increment(ipBucket, limits[0]!, '1', []),
    increment(pairBucket, limits[1]!, admitted, [ipBucket, now]),
    increment(userBucket, limits[2]!, admitted, [ipBucket, now]),
  ]);
  const exceeded = results.some((result, index) => !result.results.length
    || Number((result.results[0] as { attempts: number }).attempts) > limits[index]!);
  if (exceeded) throw new HttpError(429, 'TOO_MANY_ATTEMPTS', '로그인 시도가 많아요. 15분 뒤 다시 시도해 주세요.');
}
async function login(request: Request, env: Env, now: Date): Promise<Response> {
  const input = await body(request);
  const username = typeof input.username === 'string' ? input.username.trim().toLowerCase() : '';
  if (!/^[a-z0-9_-]{2,32}$/.test(username) || typeof input.password !== 'string' || input.password.length < 1 || input.password.length > 128) throw new HttpError(400, 'INVALID_CREDENTIALS', '아이디와 비밀번호를 확인해 주세요.');
  const address = request.headers.get('CF-Connecting-IP') ?? 'local';
  await consumeLoginLimit(env.DB, username, address, now.getTime());
  const user = await env.DB.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').bind(username).first<UserRow>();
  const passwordValid = await verifyPassword(input.password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !passwordValid) throw new HttpError(401, 'INVALID_CREDENTIALS', '아이디와 비밀번호를 확인해 주세요.');
  // Only somebody who knows the password learns why it does not open.
  if (!user.active) throw new HttpError(403, 'ACCOUNT_SUSPENDED', '이용이 멈춘 계정이에요. 운영자에게 물어봐 주세요.');
  if (user.temp_password_until != null && user.temp_password_until <= now.getTime()) throw new HttpError(403, 'TEMPORARY_PASSWORD_EXPIRED', '임시 비밀번호를 쓸 수 있는 시간이 지났어요. 운영자에게 다시 받아 주세요.');
  const token = randomToken();
  const previousToken = sessionToken(request);
  const sessionWrites = await env.DB.batch([
    // Expired records are swept in the bounded daily maintenance job.
    env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(previousToken ? await hashToken(previousToken) : ''),
    // The right password clears this address's count for the name. The name's own count stays: other addresses may still be guessing.
    env.DB.prepare('DELETE FROM login_attempts WHERE bucket = ?').bind(await hashToken(`user:${username}:ip:${address}`)),
    // Recheck the verified credential snapshot atomically: a password reset, role
    // change or deactivation during the KDF must not mint a fresh session.
    env.DB.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
      SELECT ?, id, ?, ? FROM users WHERE id = ? AND password_hash = ? AND role = ? AND active = 1`)
      .bind(await hashToken(token), now.getTime() + SESSION_AGE_SECONDS * 1000, now.getTime(), user.id, user.password_hash, user.role),
  ]);
  if (sessionWrites[2]!.meta.changes !== 1) throw new HttpError(401, 'INVALID_CREDENTIALS', '아이디와 비밀번호를 확인해 주세요.');
  return json({ user: await publicUser(env.DB, user, now) }, 200, { 'Set-Cookie': cookie(request, token, SESSION_AGE_SECONDS) });
}
async function changePassword(request: Request, env: Env, user: UserRow): Promise<Response> {
  const input = await body(request, PASSWORD_RULES.bodyMaxBytes);
  if (input.expectedUserId !== undefined && input.expectedUserId !== user.id) {
    throw new HttpError(409, 'ACCOUNT_CHANGED', '로그인한 계정이 바뀌었어요. 화면을 새로고침해 주세요.');
  }
  if (typeof input.currentPassword !== 'string' || input.currentPassword.length < 1
    || input.currentPassword.length > PASSWORD_RULES.maxLength
    || new TextEncoder().encode(input.currentPassword).byteLength > PASSWORD_RULES.maxBytes) {
    throw new HttpError(400, 'INVALID_CURRENT_PASSWORD', '현재 비밀번호를 확인해 주세요.');
  }
  if (!validNewPassword(input.newPassword)) {
    throw new HttpError(400, 'INVALID_NEW_PASSWORD', `새 비밀번호는 ${PASSWORD_RULES.minLength}~${PASSWORD_RULES.maxLength}자로 입력해 주세요.`);
  }
  if (input.currentPassword === input.newPassword) {
    throw new HttpError(400, 'PASSWORD_UNCHANGED', '새 비밀번호는 현재 비밀번호와 다르게 입력해 주세요.');
  }
  const bucket = await hashToken(`password:${user.id}`);
  const attemptedAt = Date.now();
  // Reserve a verification slot before the KDF, including concurrent requests.
  // Failed verification retains it; only a committed change clears the bucket.
  const attempts = await env.DB.prepare(`INSERT INTO login_attempts (bucket, attempts, expires_at) VALUES (?, 1, ?)
    ON CONFLICT(bucket) DO UPDATE SET attempts = CASE WHEN expires_at <= ? THEN 1 ELSE attempts + 1 END,
      expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END
    WHERE expires_at <= ? OR attempts <= ? RETURNING attempts`)
    .bind(bucket, attemptedAt + PASSWORD_RULES.windowMs, attemptedAt, attemptedAt, attemptedAt, PASSWORD_RULES.attempts).first<number>('attempts');
  if (attempts === null || attempts > PASSWORD_RULES.attempts) {
    throw new HttpError(429, 'TOO_MANY_PASSWORD_ATTEMPTS', '비밀번호 확인 시도가 많아요. 15분 뒤 다시 시도해 주세요.');
  }
  if (!await verifyPassword(input.currentPassword, user.password_hash)) {
    // This is a failed confirmation, not an expired login session.
    throw new HttpError(400, 'CURRENT_PASSWORD_INCORRECT', '현재 비밀번호가 맞지 않아요.');
  }
  const passwordHash = await hashPassword(input.newPassword);
  const token = randomToken();
  const [tokenHash, previousTokenHash] = await Promise.all([hashToken(token), hashToken(sessionToken(request)!)]);
  const committedAt = Date.now();
  const writes = await env.DB.batch([
    env.DB.prepare(`UPDATE users SET password_hash = ?, temp_password_until = NULL WHERE id = ? AND password_hash = ? AND active = 1
      AND EXISTS (SELECT 1 FROM sessions WHERE token_hash = ? AND user_id = users.id AND expires_at > ?) RETURNING id`)
      .bind(passwordHash, user.id, user.password_hash, previousTokenHash, committedAt),
    // users_revoke_sessions runs inside the UPDATE. changes() observes the
    // outer UPDATE, so a losing compare-and-swap cannot create a new session.
    env.DB.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
      SELECT ?, ?, ?, ? WHERE changes() = 1`)
      .bind(tokenHash, user.id, committedAt + SESSION_AGE_SECONDS * 1000, committedAt),
    env.DB.prepare('DELETE FROM login_attempts WHERE bucket = ? AND changes() = 1').bind(bucket),
  ]);
  // D1 meta.changes also includes the trigger's deletes; RETURNING identifies
  // the one user actually updated, independently of their old session count.
  if (writes[0]!.results.length !== 1 || writes[1]!.meta.changes !== 1) {
    throw new HttpError(409, 'PASSWORD_CHANGE_CONFLICT', '계정 상태가 바뀌었어요. 다시 로그인해 주세요.');
  }
  return json({ ok: true }, 200, { 'Set-Cookie': cookie(request, token, SESSION_AGE_SECONDS) });
}

/** An answer that went public after the day closed (23:50) still shows its
 * result, but its prediction points never count toward score or ranking. */
const answerCounts = (round: { round_date: string; revealed_at: number | null; reveal_at: number | null }) =>
  scoreCounts(round.round_date, round.revealed_at ?? round.reveal_at ?? Number.POSITIVE_INFINITY);

async function roundResults(db: D1Database, id: GameId, date: string, answer: string, rules: PredictionRules, counted: boolean): Promise<GameResult[]> {
  const rows = (await db.prepare(`SELECT p.player_id, u.username, u.display_name, p.value, u.character,
    CASE WHEN EXISTS (SELECT 1 FROM user_photos WHERE user_id = u.id) THEN u.photo_version ELSE NULL END AS photo_version
    FROM predictions p JOIN users u ON u.id = p.player_id
    WHERE p.game_id = ? AND p.round_date = ? AND u.role = 'player' AND u.username != ?
    ORDER BY p.updated_at, p.player_id`).bind(id, date, GAME_RULES[id].author).all<PredictionRow>()).results;
  return calculateResults(rows, id, answer, rules, counted);
}
function calculateResults(rows: PredictionRow[], id: GameId, answer: string, rules: PredictionRules, counted: boolean): GameResult[] {
  const differences = rows.map(row => valueDifference(id, row.value, answer));
  const places = predictionPlaces(rules, differences);
  return rows.map((row, index) => {
    const difference = differences[index]!, { place, score: bonus, gold: placeGold } = places[index]!;
    const participationGold = rules.participationGold, placeScore = counted ? bonus : 0;
    return { playerId: row.player_id, username: row.username, displayName: row.display_name, character: row.character ?? defaultCharacter(row.username), photoVersion: row.photo_version,
      value: row.value, difference, score: counted ? predictionPointsForRules(rules, difference) + placeScore : 0, place, isFirst: place === 1,
      participationGold, placeScore, placeGold, gold: participationGold + placeGold };
  }).sort((left, right) => left.difference - right.difference);
}

/** A round's own rules. Only rounds from before the snapshots (and ones nobody joined yet) fall back to those of its day. */
const rulesOf = (id: GameId, date: string, saved: string | null) =>
  saved ? storedPredictionRules(id, saved) : predictionRulesAt(id, kstTimestamp(date, '00:00:00'));

/** Published answers and predictions are immutable. Each round's payouts and
 * completion marker commit together; references also make concurrent calls safe.
 * Scan past rounds too, since the first visit after a reveal may be on a new day. */
async function settlePublishedRounds(db: D1Database, now: Date): Promise<void> {
  const rounds = (await db.prepare(`SELECT r.game_id, r.round_date, r.answer, r.hint, r.reveal_at, r.revealed_at, r.settings_json
    FROM game_rounds r WHERE r.settled_at IS NULL AND r.leave_at IS NULL AND r.answer IS NOT NULL
    AND (r.revealed_at IS NOT NULL OR r.reveal_at <= ?) ORDER BY r.round_date, r.game_id`)
    .bind(now.getTime()).all<UnsettledRound>()).results;
  if (!rounds.length) return;
  // JSON keys keep the captured round set stable without exceeding D1's bound
  // parameter limit after a long absence. No per-round database calls are needed.
  const predictions = (await db.prepare(`SELECT p.game_id, p.round_date, p.player_id, p.value,
      u.username, u.display_name, u.character, NULL AS photo_version
    FROM predictions p JOIN users u ON u.id = p.player_id
    WHERE (p.game_id, p.round_date) IN (
      SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?)
    ) AND u.role = 'player' ORDER BY p.updated_at, p.player_id`)
    .bind(JSON.stringify(rounds.map(round => [round.game_id, round.round_date])))
    .all<PredictionRow & { game_id: GameId; round_date: string }>()).results;
  const byRound = new Map<string, PredictionRow[]>();
  for (const prediction of predictions) {
    if (prediction.username.toLowerCase() === GAME_RULES[prediction.game_id].author) continue;
    const key = `${prediction.game_id}:${prediction.round_date}`;
    const rows = byRound.get(key) ?? [];
    rows.push(prediction); byRound.set(key, rows);
  }
  const writes: D1PreparedStatement[] = [];
  for (const round of rounds) {
    const rules = rulesOf(round.game_id, round.round_date, round.settings_json);
    // Settlement needs amounts, not photo metadata; result displays load their
    // current profile metadata independently after payment has committed.
    const results = calculateResults(byRound.get(`${round.game_id}:${round.round_date}`) ?? [], round.game_id, round.answer!, rules, answerCounts(round));
    const gameWeek = weekStart(new Date(kstTimestamp(round.round_date, '00:00:00')));
    for (const result of results) {
      for (const [kind, currency, amount, reason] of [
        ['score', 'score', result.score, `${GAME_RULES[round.game_id].title} 예측 점수`],
        ['first', 'gold', result.placeGold, `${GAME_RULES[round.game_id].title} ${result.place}등`],
      ] as const) {
        if (amount === 0) continue;
        writes.push(db.prepare(`INSERT OR IGNORE INTO ledger
          (id, user_id, currency, amount, reason, reference, created_at, week_start)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
          .bind(crypto.randomUUID(), result.playerId, currency, amount, reason,
            `${kind}:${round.game_id}:${round.round_date}:${result.playerId}`, now.toISOString(), currency === 'score' ? gameWeek : null));
      }
    }
    writes.push(db.prepare('UPDATE game_rounds SET settled_at = ? WHERE game_id = ? AND round_date = ? AND settled_at IS NULL')
      .bind(now.getTime(), round.game_id, round.round_date));
    // Everyone hears that the answer is out, once per round.
    writes.push(notify(db, { kind: 'game', audience: 'all',
      payload: { kind: 'game', game: round.game_id, title: GAME_RULES[round.game_id].title, answer: round.answer! },
      reference: `notification:game:${round.game_id}:${round.round_date}`, createdAt: now.toISOString() }));
  }
  // One D1 binding call for the whole batch: rewards and completion markers
  // commit together, including rollbacks and concurrent idempotent retries.
  await db.batch(writes);
  // A revealed answer can complete a daily achievement for each predictor.
  await syncAchievementsFor(db, predictions.map(prediction => prediction.player_id), now, ['prediction']);
}

async function readHistory(db: D1Database, user: UserRow, id: GameId, now: Date): Promise<GameHistoryRound[]> {
  const rounds = (await db.prepare(`SELECT round_date, answer, settings_json, reveal_at, revealed_at, arrival_method FROM game_rounds
    WHERE game_id = ? AND round_date < ? AND answer IS NOT NULL
    AND (revealed_at IS NOT NULL OR reveal_at <= ?) ORDER BY round_date DESC LIMIT 3`)
    .bind(id, kstDate(now), now.getTime()).all<Pick<RoundRow, 'arrival_method' | 'settings_json' | 'reveal_at' | 'revealed_at'> & { round_date: string; answer: string }>()).results;
  // Evidence photos are kept for the day only (nightly housekeeping deletes
  // older ones), so history carries no photo.
  return Promise.all(rounds.map(async round => {
    const rules = rulesOf(id, round.round_date, round.settings_json);
    return { roundDate: round.round_date, answer: round.answer,
      ...(id === 'commute' && { arrivalMethod: round.arrival_method }),
      results: await roundResults(db, id, round.round_date, round.answer, rules, answerCounts(round)) };
  }));
}

/** Current rounds share their roster and predictions. In bootstrap the roster is
 * also the viewer/standings query, so photos and names are not read per game. */
async function readGames(db: D1Database, user: UserRow, ids: readonly GameId[], now: Date,
  sharedProfiles?: Promise<ProfileRow[]>): Promise<GameState[]> {
  const date = kstDate(now);
  const [rounds, predictions, profiles] = await Promise.all([
    db.prepare(`WITH selected(game_id) AS (VALUES ${ids.map(() => '(?)').join(', ')})
      SELECT s.game_id, r.answer, r.hint, r.reveal_at, r.revealed_at, r.leave_at, r.arrival_method, r.settings_json,
        EXISTS (SELECT 1 FROM game_switches WHERE game_id = s.game_id AND enabled = 0) AS off,
        CASE WHEN s.game_id = 'luck' THEN (SELECT version FROM luck_photos WHERE round_date = ?) END AS luck_photo_version
      FROM selected s LEFT JOIN game_rounds r ON r.game_id = s.game_id AND r.round_date = ?`)
      .bind(...ids, date, date)
      .all<RoundRow & { game_id: GameId; luck_photo_version: number | null; off: number }>(),
    db.prepare(`SELECT p.game_id, p.player_id, p.value, u.username, u.display_name, u.role, u.character,
        CASE WHEN photo.user_id IS NOT NULL THEN u.photo_version ELSE NULL END AS photo_version
      FROM predictions p JOIN users u ON u.id = p.player_id LEFT JOIN user_photos photo ON photo.user_id = u.id
      WHERE p.game_id IN (${ids.map(() => '?').join(', ')}) AND p.round_date = ? ORDER BY p.updated_at, p.player_id`)
      .bind(...ids, date).all<PredictionRow & { game_id: GameId; role: 'player' | 'admin' }>(),
    sharedProfiles ?? db.prepare(`SELECT u.id, u.username, u.display_name, u.role, u.active, u.character,
        CASE WHEN p.user_id IS NOT NULL THEN u.photo_version ELSE NULL END AS photo_version
      FROM users u LEFT JOIN user_photos p ON p.user_id = u.id
      WHERE (u.active = 1 AND u.role = 'player') OR u.username IN (${ids.map(() => '?').join(', ')})
      ORDER BY u.username`).bind(...ids.map(id => GAME_RULES[id].author)).all<ProfileRow>().then(result => result.results),
  ]);
  return Promise.all(ids.map(async (id): Promise<GameState> => {
    const identity = GAME_RULES[id];
    const round = rounds.results.find(row => row.game_id === id)!;
    // Switched off, a round somebody has joined still goes on for its author; it only takes no new prediction.
    const rules = { ...rulesOf(id, date, round.settings_json), ...(!round.settings_json && round.off ? { enabled: false } : {}) };
    const revealed = round.answer != null && (round.revealed_at != null || (round.reveal_at != null && round.reveal_at <= now.getTime()));
    const dayOff = round.leave_at != null ? 'leave' : restReason(id, date);
    const author = user.role === 'player' && user.username === identity.author;
    const canSetAnswer = !dayOff && rules.enabled && author && !revealed
      && (id !== 'commute' || round.answer == null);
    const closed = dayOff || !rules.enabled || round.off || revealed || now.getTime() >= kstTimestamp(date, rules.deadline);
    const gamePredictions = predictions.results.filter(row => row.game_id === id);
    const submitted = new Set(gamePredictions.map(row => row.player_id));
    return {
      participants: profiles.filter(player => player.active === 1 && player.role === 'player' && player.username.toLowerCase() !== identity.author)
        .map(player => ({ playerId: player.id, username: player.username, displayName: player.display_name,
          photoVersion: player.photo_version, submitted: submitted.has(player.id) })),
      id, title: identity.title, authorUsername: identity.author,
      authorDisplayName: profiles.find(player => player.username.toLowerCase() === identity.author)?.display_name ?? identity.author,
      rules, photo: !dayOff && id === 'luck' && (revealed || author) && round.luck_photo_version != null
        ? { url: luckPhotoUrl(date, round.luck_photo_version), version: round.luck_photo_version } : null,
      deadline: rules.deadline, roundDate: date,
      phase: revealed ? 'revealed' : closed ? 'closed' : 'open', hint: round.hint ?? '',
      prediction: gamePredictions.find(row => row.player_id === user.id)?.value ?? null,
      answer: revealed || author ? round.answer ?? null : null,
      ...(id !== 'commute' || author || revealed ? { answerEntered: round.answer != null } : {}),
      ...(id === 'commute' && (author || revealed) && { arrivalMethod: round.arrival_method }),
      ...(id === 'commute' && revealed && {
        revealedAt: new Date((round.revealed_at ?? round.reveal_at)!).toISOString(),
        commuteBaseline: await commuteBaseline(db, date, now.getTime()),
      }),
      results: revealed ? calculateResults(gamePredictions.filter(row => row.role === 'player' && row.username.toLowerCase() !== identity.author), id, round.answer!, rules, answerCounts({ round_date: date, revealed_at: round.revealed_at, reveal_at: round.reveal_at })) : [],
      canPredict: !closed && !author && user.role === 'player',
      canEditAnswer: canSetAnswer,
      canTakeLeave: id !== 'wake' && canSetAnswer,
      canReveal: !dayOff && rules.enabled && id !== 'wake' && author && !revealed && round.answer != null,
      dayOff: dayOff ? { reason: dayOff, nextOpenAt: new Date(nextOpenAt(id, date)).toISOString() } : null,
    };
  }));
}
async function readGame(db: D1Database, user: UserRow, id: GameId, now: Date): Promise<GameState> {
  return (await readGames(db, user, [id], now))[0]!;
}
async function weeklyDailyScores(db: D1Database, userId: string, now: Date): Promise<number[]> {
  const monday = weekStart(now);
  // The profile's recent-entry limit must not truncate this week's chart.
  const rows = (await db.prepare(`SELECT l.amount, l.reference, l.created_at, r.round_date AS game_date FROM ledger l
    LEFT JOIN catchmind_rounds r ON r.id = ${CATCHMIND_ROUND}
    WHERE l.user_id = ? AND l.currency = 'score' AND l.week_start = ?`)
    .bind(userId, monday).all<{ amount: number; reference: string; created_at: string; game_date: string | null }>()).results;
  const daily = [0, 0, 0, 0, 0, 0, 0];
  for (const row of rows) {
    const date = scoreGameDate(row.reference, row.created_at, row.game_date);
    const day = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${monday}T00:00:00Z`)) / 86_400_000;
    if (Number.isInteger(day) && day >= 0 && day < daily.length) daily[day]! += row.amount;
  }
  return daily;
}
async function readAttendance(db: D1Database, user: UserRow, now: Date, selectedMonth?: string): Promise<AttendanceState> {
  const today = kstDate(now);
  const month = selectedMonth ?? today.slice(0, 7);
  if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month)) throw new HttpError(400, 'INVALID_MONTH', '조회할 달을 YYYY-MM 형식으로 입력해 주세요.');
  const [recent, history] = await Promise.all([
    db.prepare('SELECT date, streak FROM attendance WHERE user_id = ? AND date >= ? AND date <= ? ORDER BY date DESC LIMIT 2')
      .bind(user.id, attendanceSince(today), today).all<{ date: string; streak: number }>(),
    db.prepare('SELECT date FROM attendance WHERE user_id = ? AND date >= ? AND date <= ? ORDER BY date')
      .bind(user.id, `${month}-01`, `${month}-31`).all<{ date: string }>(),
  ]);
  const claimed = recent.results.find(row => row.date === today);
  const previous = recent.results.find(row => row.date < today);
  const streak = claimed?.streak ?? (previous?.streak ?? 0) + 1;
  const days = history.results.map(row => row.date), { open } = attendancePayout(today);
  return { today, claimed: Boolean(claimed), streak, cycleDay: attendanceCycleDay(streak), reward: attendanceReward(streak),
    canClaim: user.role === 'player' && !claimed && open, resting: !open, month, monthCount: days.length, days };
}

async function claimAttendance(request: Request, env: Env, user: UserRow, now: Date): Promise<Response> {
  if (user.role !== 'player') throw new HttpError(403, 'CANNOT_ATTEND', '플레이어만 출석할 수 있어요.');
  await body(request); // The authenticated user and server KST day are authoritative.
  now = new Date();
  const today = kstDate(now);
  const { open, cycle } = attendancePayout(today);
  if (!open) throw new HttpError(409, 'ATTENDANCE_REST', '오늘은 출석을 쉬는 날이에요. 이어 온 날은 그대로 있어요.');
  const dayStart = kstTimestamp(today, '00:00:00');
  const dayEnd = dayStart + 86_400_000;
  const awardId = crypto.randomUUID();
  const tickets = attendanceTickets(today);
  const writes = await env.DB.batch([
    // Read the last day's streak inside the write, so concurrent claims cannot
    // overwrite a stored streak or create a second attendance for this day.
    env.DB.prepare(`INSERT OR IGNORE INTO attendance (user_id, date, streak, created_at)
      SELECT u.id, ?, COALESCE((SELECT streak + 1 FROM attendance WHERE user_id = u.id AND date >= ? AND date < ? ORDER BY date DESC LIMIT 1), 1), ?
      FROM users u WHERE u.id = ? AND u.role = 'player' AND u.active = 1
      AND unixepoch('now') * 1000 >= ? AND unixepoch('now') * 1000 < ?`)
      .bind(today, attendanceSince(today), today, now.toISOString(), user.id, dayStart, dayEnd),
    env.DB.prepare(`INSERT OR IGNORE INTO ledger
      (id, user_id, currency, amount, reason, reference, created_at)
      SELECT ?, a.user_id, 'gold', g.value, '출석 체크', ?, ?
      FROM attendance a JOIN json_each(?) g ON g.key = (a.streak - 1) % ?
      WHERE a.user_id = ? AND a.date = ? AND changes() = 1 AND g.value > 0`)
      .bind(awardId,
        `attendance:${today}:${user.id}`, now.toISOString(), JSON.stringify(cycle), cycle.length, user.id, today),
    // Both coupons depend on this attempt's new gold award, not changes() from
    // the preceding coupon. A saved/queued retry cannot backfill or pay twice.
    ...([
      ['lotto_ticket', 'lotto', tickets.lottoTickets],
      ['speetto_ticket', 'speetto', tickets.speettoTickets],
    ] as const).filter(([, , amount]) => amount > 0).map(([item, suffix, amount]) => env.DB.prepare(`
      INSERT OR IGNORE INTO inventory_ledger (id, user_id, item, amount, reason, reference, created_at)
      SELECT ?, user_id, ?, ?, '출석 체크', ?, created_at FROM ledger WHERE id = ?`)
      .bind(crypto.randomUUID(), item, amount, `attendance:${today}:${user.id}:${suffix}`, awardId)),
    env.DB.prepare("SELECT unixepoch('now') * 1000 >= ? AND unixepoch('now') * 1000 < ? AS dayOpen")
      .bind(dayStart, dayEnd),
  ]);
  // A claim queued across midnight must not backfill yesterday after a newer
  // day's streak was computed. Retrying uses the new server day instead.
  if (writes[0]!.meta.changes === 0 && !(writes[writes.length - 1]!.results[0] as { dayOpen: number }).dayOpen) {
    throw new HttpError(409, 'DAY_CHANGED', '새로운 하루가 시작됐어요. 화면을 새로고침하고 출석해 주세요.');
  }
  const attendance = await readAttendance(env.DB, user, now);
  if (!attendance.claimed) throw new HttpError(403, 'CANNOT_ATTEND', '플레이어만 출석할 수 있어요.');
  return json({ attendance, user: await publicUser(env.DB, user, now), awarded: writes[0]!.meta.changes > 0 });
}

async function updateCharacter(request: Request, env: Env, user: UserRow, now: Date): Promise<Response> {
  const input = await body(request);
  if (!isArtKey(input.character) || (input.migrate !== undefined && typeof input.migrate !== 'boolean')) {
    throw new HttpError(400, 'INVALID_CHARACTER', '사용할 캐릭터를 확인해 주세요.');
  }
  if (input.migrate === true && input.expectedUserId !== user.id) {
    throw new HttpError(409, 'ACCOUNT_CHANGED', '로그인한 계정이 바뀌었어요. 화면을 새로고침해 주세요.');
  }
  // A stale device's one-time import may only fill an unset choice. Explicit
  // selections may replace it, and multiple players may choose the same art.
  const updated = await env.DB.prepare(`UPDATE users SET character = ?
    WHERE id = ? AND active = 1 AND (? = 0 OR character IS NULL) RETURNING *`)
    .bind(input.character, user.id, input.migrate === true ? 1 : 0).first<UserRow>();
  const current = updated ?? await env.DB.prepare('SELECT * FROM users WHERE id = ? AND active = 1').bind(user.id).first<UserRow>();
  if (!current) throw new HttpError(401, 'UNAUTHENTICATED', '다시 로그인해 주세요.');
  return json({ user: await publicUser(env.DB, current, now) });
}

async function bootstrap(env: Env, user: UserRow, now: Date, includeHistory: boolean): Promise<BootstrapSummary | BootstrapResponse> {
  // Complete payments before reading balances and weekly rankings in parallel.
  await settlePublishedRounds(env.DB, now);
  await settleDueLotto(env.DB, now);
  // Tonight's medals pay gold too.
  await settleOlympics(env.DB, now.getTime());
  const windows = soloWindows(now.getTime());
  const [vault, quiz, snack, gamesOff] = await Promise.all([readVaultSummary(env.DB, user, now), readQuizSummary(env.DB, user, now), readSnackSummary(env.DB, user, now), readGamesOff(env.DB, now)]);
  // Keep inactive authors' names available while excluding them from current
  // participants/standings. Historical result participants are read separately.
  // This week's scores come from the Worker's running totals: summing the ledger here on every poll was most of the read.
  // The room's change counter rides along as a scalar (one index read): the PC home shows the newest messages.
  const profileRows = env.DB.prepare(`SELECT u.id, u.username, u.display_name, u.role, u.active, u.character, u.rank_hidden,
      CASE WHEN p.user_id IS NOT NULL THEN u.photo_version ELSE NULL END AS photo_version,
      COALESCE(b.gold, 0) AS gold, COALESCE(b.lotto_tickets, 0) AS lottoTickets, COALESCE(b.speetto_tickets, 0) AS speettoTickets,
      COALESCE(b.tag_tickets, 0) AS tagTickets,
      t.grade AS tag_grade, t.text AS tag_text, (SELECT COALESCE(MAX(version), 0) FROM chat_messages) AS chatVersion
    FROM users u LEFT JOIN user_photos p ON p.user_id = u.id LEFT JOIN user_balances b ON b.user_id = u.id ${EQUIPPED_TAG_JOIN}
    WHERE (u.role = 'player' AND u.active = 1) OR u.id = ? OR u.username IN (${GAME_IDS.map(() => '?').join(', ')}) ORDER BY u.username`)
    .bind(user.id, ...GAME_IDS.map(id => GAME_RULES[id].author)).all<Omit<BootstrapProfile, 'weeklyScore'> & { chatVersion: number }>();
  const profiles = Promise.all([profileRows, weeklyScores(env.DB, weekStart(now), now.getTime())])
    .then(([result, scores]): BootstrapProfile[] => result.results.map(({ chatVersion: _chatVersion, ...row }) => ({ ...row, weeklyScore: scores.get(row.id) ?? 0 })));
  const [roster, games, ledger, dailyScores, attendance, kuji, catchmind, claw, freethrow, santa, subway, arcade, bingo, yacht, toilet, { kujiNextPrice: _usualPrice, ...dailyFree }, launchGift, notifications, lottoNotice, rankResults, stock, olympics, posts] = await Promise.all([
    profiles,
    readGames(env.DB, user, GAME_IDS, now, profiles),
    includeHistory ? env.DB.prepare('SELECT id, currency, amount, reason, created_at AS createdAt FROM ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').bind(user.id).all<LedgerEntry>() : null,
    includeHistory ? weeklyDailyScores(env.DB, user.id, now) : null,
    readAttendance(env.DB, user, now),
    readKujiSummary(env.DB, now),
    readCatchmindSummary(env.DB),
    getClawSummary(env.DB, user, now.getTime()),
    getFreeThrowSummary(env.DB, user, now.getTime(), windows),
    getSantaSummary(env.DB, user, now.getTime()),
    getSubwaySummary(env.DB, user, now.getTime(), windows),
    getArcadeSummaries(env.DB, user, now.getTime(), windows),
    readBingoSummary(env.DB, user),
    readYachtSummary(env.DB, user, profiles, !gamesOff.includes('yacht')),
    readToiletSummary(env.DB, user, now),
    readDailyShopState(env.DB, user, now),
    getLaunchGiftState(env.DB, user, now),
    readNotificationSummary(env.DB, user.id, now),
    readLottoNotice(env.DB, user.id, now),
    readRankResults(env.DB, user, now),
    // Until the seed secret is configured the market cannot run; the tile says "준비 중".
    FEATURES.stock && env.STOCK_SEED_SECRET ? readStockHome(env.DB, user, now.getTime()) : null,
    readOlympicsSummary(env.DB, user, now.getTime()),
    readPosts(env.DB, now.getTime()),
  ]);
  const viewer = roster.find(player => player.id === user.id);
  const players = roster.filter(player => player.role === 'player' && player.active === 1)
    .sort((left, right) => right.weeklyScore - left.weeklyScore)
    .map(player => ({ id: player.id, username: player.username, displayName: player.display_name,
      character: player.character ?? defaultCharacter(player.username), photoVersion: player.photo_version, weeklyScore: player.weeklyScore, tag: tagOf(player), ...(player.rank_hidden ? { rankHidden: true as const } : {}) }));
  const summary: BootstrapSummary = { user: userView(user, viewer), players, games, attendance,
    inventory: { lottoTickets: viewer?.lottoTickets ?? 0, speettoTickets: viewer?.speettoTickets ?? 0, tagTickets: viewer?.tagTickets ?? 0 }, ...dailyFree,
    kuji, lottoNotice, catchmind, claw, freethrow, santa, subway, arcade, bingo, yacht, vault, quiz, snack, toilet, olympics, launchGift, notifications, noticesRead: parseNoticesRead(user.notices_read_json), posts,
    chatVersion: (await profileRows).results[0]?.chatVersion ?? 0,
    rankResults, stock, gamesOff, settings: publicValues(now.getTime()), serverTime: now.toISOString(), timeZone: TIME_ZONE };
  return ledger && dailyScores ? { ...summary, ledger: ledger.results, dailyScores } : summary;
}
async function rejectGameWrite(db: D1Database, id: GameId, date: string, code: string, message: string): Promise<never> {
  if (kstDate(new Date()) !== date) throw new HttpError(409, 'ROUND_CHANGED', '새로운 하루가 시작됐어요. 화면을 새로고침해 주세요.');
  const rules = await rulesForRound(db, id, date);
  if (!rules.enabled || (rules.off && code === 'PREDICTION_CLOSED')) throw new HttpError(409, 'GAME_OFF', '오늘은 이 게임을 쉬어요.');
  throw new HttpError(409, code, message);
}
async function mutateGame(request: Request, env: Env, user: UserRow, id: GameId, action: string, now: Date): Promise<Response> {
  const input = await body(request);
  now = new Date();
  const date = kstDate(now);
  if (input.roundDate !== date) throw new HttpError(409, 'ROUND_CHANGED', '새로운 하루가 시작됐어요. 화면을 새로고침해 주세요.');
  const identity = GAME_RULES[id];
  const author = user.role === 'player' && user.username === identity.author;
  const rules = await rulesForRound(env.DB, id, date);
  if (restReason(id, date)) throw new HttpError(409, 'GAME_OFF', '오늘은 이 게임을 쉬는 날이에요.');
  if (!rules.enabled) throw new HttpError(409, 'GAME_OFF', '오늘은 이 게임을 쉬어요.');
  const start = kstTimestamp(date, '00:00:00');
  if (id === 'commute' && (action === 'location' || action === 'arrive')) {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    if (!author) throw new HttpError(403, 'NOT_AUTHOR', '출제자만 출근을 확인할 수 있어요.');
    if (action === 'location') return json(await checkArrival(env.DB, date, input));
    await confirmArrival(env.DB, date, input, now);
  } else if (action === 'leave') {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    if (!author || id === 'wake') throw new HttpError(403, 'CANNOT_LEAVE', '오늘의 휴무를 설정할 수 없어요.');
    // Do not undo participation. Clearing a pending answer in this same write
    // also takes it out of settlement, stock and achievement queries.
    const writes = await env.DB.batch([
      ...roundSnapshotWrites(env.DB, id, date, now),
      env.DB.prepare(`UPDATE game_rounds SET leave_at = ?, updated_at = ?, answer = NULL, hint = '', reveal_at = NULL
        WHERE game_id = ? AND round_date = ? AND leave_at IS NULL AND revealed_at IS NULL
          AND (game_id <> 'commute' OR answer IS NULL)
          AND (reveal_at IS NULL OR reveal_at > unixepoch('now') * 1000)
          AND json_extract(settings_json, '$.enabled') = 1
          AND unixepoch('now') * 1000 >= ? AND unixepoch('now') * 1000 < ?`)
        .bind(now.getTime(), now.getTime(), id, date, start, start + 86_400_000),
      ...(id === 'luck' ? [env.DB.prepare('DELETE FROM luck_photos WHERE round_date = ? AND changes() = 1').bind(date)] : []),
    ]);
    if (!writes[2]!.meta.changes) await rejectGameWrite(env.DB, id, date, 'CANNOT_LEAVE', '이미 마친 게임은 휴무로 바꿀 수 없어요.');
  } else if (action === 'prediction') {
    if (request.method !== 'PUT') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    if (user.role !== 'player' || author) throw new HttpError(403, 'CANNOT_PREDICT', '이 게임의 예측에 참여할 수 없어요.');
    if (!validValue(id, input.value)) throw new HttpError(400, 'INVALID_VALUE', id === 'luck' ? '0부터 100 사이의 정수를 입력해 주세요.' : '시간을 00:00:00부터 23:59:59 사이로 입력해 주세요.');
    if (rules.off) throw new HttpError(409, 'GAME_OFF', '오늘은 이 게임을 쉬어요.');
    if (now.getTime() >= kstTimestamp(date, rules.deadline)) throw new HttpError(409, 'PREDICTION_CLOSED', '오늘의 예측이 마감됐어요.');
    // ADMIN_RULES_WRITE_BOUNDARY: snapshots and their first activity commit together.
    const writes = await env.DB.batch([
      ...roundSnapshotWrites(env.DB, id, date, now, true),
      env.DB.prepare(`INSERT INTO predictions (game_id, round_date, player_id, value, updated_at)
        SELECT ?, ?, ?, ?, ? FROM game_rounds WHERE game_id = ? AND round_date = ?
          AND json_extract(settings_json, '$.enabled') = 1 AND leave_at IS NULL AND revealed_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM game_switches s WHERE s.game_id = game_rounds.game_id AND s.enabled = 0)
          AND (reveal_at IS NULL OR reveal_at > unixepoch('now') * 1000)
          AND unixepoch('now') * 1000 >= ? AND unixepoch('now') * 1000 < ?
          AND unixepoch('now') * 1000 < unixepoch(? || 'T' || json_extract(settings_json, '$.deadline') || '+09:00') * 1000
        ON CONFLICT(game_id, round_date, player_id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
        .bind(id, date, user.id, input.value, now.getTime(), id, date, start, start + 86_400_000, date),
      // Read the amount from that same stored snapshot. Zero rewards create no
      // forbidden zero ledger entry; reference UNIQUE still deduplicates edits.
      env.DB.prepare(`INSERT OR IGNORE INTO ledger (id, user_id, currency, amount, reason, reference, created_at)
        SELECT ?, ?, 'gold', json_extract(settings_json, '$.participationGold'), ?, ?, ?
        FROM game_rounds WHERE game_id = ? AND round_date = ? AND changes() = 1
          AND json_extract(settings_json, '$.participationGold') > 0`)
        .bind(crypto.randomUUID(), user.id, `${identity.title} 참여`, `predict:${id}:${date}:${user.id}`, now.toISOString(), id, date),
    ]);
    if (writes[2]!.meta.changes === 0) await rejectGameWrite(env.DB, id, date, 'PREDICTION_CLOSED', '정답이 공개되었거나 예측이 마감됐어요.');
  } else if (action === 'answer') {
    if (request.method !== 'PUT') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    if (!author) throw new HttpError(403, 'NOT_AUTHOR', '출제자만 정답을 입력할 수 있어요.');
    if (id === 'wake') throw new HttpError(400, 'WAKE_ACTION_REQUIRED', '기상했어요 버튼으로 정답을 공개해 주세요.');
    if (id === 'commute') throw new HttpError(400, 'ARRIVAL_REQUIRED', '출근 확정 버튼을 눌러 주세요.');
    if (!validValue(id, input.value)) throw new HttpError(400, 'INVALID_VALUE', '정답 값을 확인해 주세요.');
    if (input.hint !== undefined && (typeof input.hint !== 'string' || input.hint.length > 200)) throw new HttpError(400, 'INVALID_HINT', '힌트는 200자 이내로 입력해 주세요.');
    if (id === 'luck' && !await env.DB.prepare('SELECT 1 FROM luck_photos WHERE round_date = ?').bind(date).first()) {
      throw new HttpError(400, 'PHOTO_REQUIRED', '증거 사진을 먼저 올려 주세요.');
    }
    // ADMIN_RULES_WRITE_BOUNDARY: answer time and rules are resolved inside SQL.
    const writes = await env.DB.batch([
      ...roundSnapshotWrites(env.DB, id, date, now),
      // An answer first entered after its reveal time is public at once: record
      // when it really went public, so one entered after the day closed (23:50)
      // cannot score as if it had been revealed on time.
      env.DB.prepare(`UPDATE game_rounds SET answer = ?, hint = ?,
          reveal_at = unixepoch(? || 'T' || CASE WHEN game_id = 'luck' THEN json_extract(settings_json, '$.revealTime') ELSE ? END || '+09:00') * 1000,
          revealed_at = CASE WHEN unixepoch(? || 'T' || CASE WHEN game_id = 'luck' THEN json_extract(settings_json, '$.revealTime') ELSE ? END || '+09:00') * 1000 <= unixepoch('now') * 1000 THEN ? END,
          updated_at = ?
        WHERE game_id = ? AND round_date = ? AND json_extract(settings_json, '$.enabled') = 1
          AND leave_at IS NULL AND (? != 'luck' OR EXISTS (SELECT 1 FROM luck_photos WHERE round_date = ?))
          AND unixepoch('now') * 1000 >= ? AND unixepoch('now') * 1000 < ?
          AND revealed_at IS NULL AND (reveal_at IS NULL OR reveal_at > unixepoch('now') * 1000)`)
        .bind(input.value, id === 'luck' ? (input.hint ?? '') : '', date, input.value, date, input.value, now.getTime(), now.getTime(), id, date, id, date, start, start + 86_400_000),
    ]);
    if (writes[2]!.meta.changes === 0) await rejectGameWrite(env.DB, id, date, 'ALREADY_REVEALED', '공개된 정답은 수정할 수 없어요.');
  } else if (action === 'reveal') {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    if (!author) throw new HttpError(403, 'NOT_AUTHOR', '출제자만 정답을 공개할 수 있어요.');
    if (id === 'wake') throw new HttpError(400, 'WAKE_ACTION_REQUIRED', '기상했어요 버튼으로 정답을 공개해 주세요.');
    // ADMIN_RULES_WRITE_BOUNDARY: reveal cannot create a missing round.
    const writes = await env.DB.batch([
      roundSnapshotWrites(env.DB, id, date, now)[1]!,
      env.DB.prepare(`UPDATE game_rounds SET revealed_at = ?, updated_at = ?
        WHERE game_id = ? AND round_date = ? AND answer IS NOT NULL AND leave_at IS NULL AND revealed_at IS NULL
          AND json_extract(settings_json, '$.enabled') = 1
          AND (reveal_at IS NULL OR reveal_at > unixepoch('now') * 1000)
          AND unixepoch('now') * 1000 >= ? AND unixepoch('now') * 1000 < ?`)
        .bind(now.getTime(), now.getTime(), id, date, start, start + 86_400_000),
    ]);
    if (writes[1]!.meta.changes === 0) await rejectGameWrite(env.DB, id, date, 'CANNOT_REVEAL', '정답을 먼저 입력하거나 공개 상태를 확인해 주세요.');
  } else if (action === 'wake' && id === 'wake') {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    if (!author) throw new HttpError(403, 'NOT_AUTHOR', '출제자만 기상 시각을 입력할 수 있어요.');
    // ADMIN_RULES_WRITE_BOUNDARY: the first server time and its rules win together.
    const writes = await env.DB.batch([
      ...roundSnapshotWrites(env.DB, id, date, now),
      env.DB.prepare(`UPDATE game_rounds SET answer = ?, revealed_at = ?, updated_at = ?
        WHERE game_id = ? AND round_date = ? AND answer IS NULL AND revealed_at IS NULL
          AND json_extract(settings_json, '$.enabled') = 1
          AND unixepoch('now') * 1000 >= ? AND unixepoch('now') * 1000 < ?`)
        .bind(kstTime(now), now.getTime(), now.getTime(), id, date, start, start + 86_400_000),
    ]);
    if (!writes[2]!.meta.changes) {
      const answered = await env.DB.prepare('SELECT answer FROM game_rounds WHERE game_id = ? AND round_date = ?').bind(id, date).first<string>('answer');
      if (answered === null) await rejectGameWrite(env.DB, id, date, 'CANNOT_WAKE', '기상 시각을 저장하지 못했어요. 다시 시도해 주세요.');
    }
  } else throw new HttpError(404, 'NOT_FOUND', '요청한 게임 기능이 없어요.');
  const refreshedAt = new Date();
  await settlePublishedRounds(env.DB, refreshedAt);
  // A result published during market hours moves its stock now (§7-2). The game
  // write has already committed; a stock failure is retried by the next read.
  if (FEATURES.stock && env.STOCK_SEED_SECRET) {
    await advanceStocks(env.DB, env.STOCK_SEED_SECRET, refreshedAt.getTime()).catch(error => {
      console.error('Stock game event failed', error instanceof Error ? error.name : 'UnknownError');
    });
  }
  return json({ game: await readGame(env.DB, user, id, refreshedAt) });
}
async function adminState(env: Env, now: Date): Promise<AdminState> {
  const db = env.DB;
  const [state, marketHolidays, ai, news] = await Promise.all([readConsole(db, now.getTime()), readMarketHolidays(db, now.getTime()),
    readAiStatus(db, kstDate(now), { anthropic: !!env.ANTHROPIC_API_KEY, openai: !!env.OPENAI_API_KEY }), readAdminStockNews(db, now.getTime())]);
  return { ...state, today: kstDate(now), marketHolidays, stock: { ai, news } };
}
async function api(request: Request, env: Env, context: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const now = new Date();
  if (!['GET', 'HEAD'].includes(request.method)) requireSameOrigin(request);
  if (url.pathname === '/api/health' && request.method === 'GET') return json({ ok: true });
  // A public game never reads an arcade session or accepts a client-selected audience.
  if (url.pathname === '/api/escape/public') {
    const input = await escapeInput(request);
    const known = await readGuest(env.DB, request.headers.get('Cookie'), env.STOCK_SEED_SECRET);
    if (input && !known) throw new HttpError(409, 'NO_GUEST', '쿠키를 허용한 뒤 페이지를 새로고침해 주세요.');
    if (input?.type === 'start' && input.id === null
      && !await allowGuestStart(env.DB, request.headers.get('CF-Connecting-IP') ?? 'local', now.getTime()))
      throw new HttpError(429, 'TOO_MANY_STARTS', '같은 인터넷에서 새 게임을 너무 많이 시작했어요. 한 시간 뒤에 다시 시도해 주세요.');
    const guest = known ?? await newGuest(env.STOCK_SEED_SECRET);
    const result = await playEscape(env.DB, { audience: 'public', owner: guest.owner }, input, Date.now(), url.searchParams.get('episode'));
    return json(result, 200, !guest.issue ? undefined : { 'Set-Cookie':
      `escape_guest=${guest.issue}; Path=/api/escape; HttpOnly; SameSite=Strict; Max-Age=31536000${url.protocol === 'https:' ? '; Secure' : ''}` });
  }
  // The operator's spreadsheet reads the questions already closed, without signing in.
  if (url.pathname === '/api/quiz/archive.csv' && request.method === 'GET') {
    return new Response(await quizArchive(env.DB, now.getTime()), { headers: { 'Content-Type': 'text/csv; charset=utf-8',
      'Cache-Control': 'public, max-age=600', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff' } });
  }
  if (url.pathname === '/api/auth/login' && request.method === 'POST') return login(request, env, now);
  if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
    const token = sessionToken(request);
    if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await hashToken(token)).run();
    return json({ ok: true }, 200, { 'Set-Cookie': cookie(request, '', 0) });
  }
  const user = await requireUser(request, env, now.getTime());
  // Somebody who came in with a temporary password chooses their own before anything else.
  if (user.temp_password_until != null && url.pathname !== '/api/me/password')
    throw new HttpError(403, 'PASSWORD_CHANGE_REQUIRED', '새 비밀번호를 정한 뒤에 시작할 수 있어요.');
  const expectedUserId = request.headers.get('X-Expected-User-Id');
  const needsAccount = (request.method === 'POST' && (
    url.pathname.startsWith('/api/shop/') || url.pathname.startsWith('/api/me/nickname-tag/') || url.pathname === '/api/mystery/runs' || url.pathname === '/api/escape/arcade' || url.pathname === '/api/vault/enter' || url.pathname.startsWith('/api/quiz/') || url.pathname === '/api/snack/order' || url.pathname.startsWith('/api/myroom/') || url.pathname.startsWith('/api/olympics/') || url.pathname === '/api/bungeo' || url.pathname === '/api/chat'
  )) || (request.method === 'PUT' && (url.pathname === '/api/me/nickname-tag' || url.pathname.startsWith('/api/chat/')));
  const action = pushAction(url.pathname);
  if ((needsAccount || action || expectedUserId !== null) && expectedUserId !== user.id) {
    throw new HttpError(409, 'ACCOUNT_CHANGED', '현재 로그인한 계정을 확인하려면 화면을 새로고침해 주세요.');
  }
  if (url.pathname === '/api/escape/arcade') {
    const input = await escapeInput(request);
    return json(await playEscape(env.DB, { audience: 'arcade', owner: user.id, displayName: user.display_name,
      admin: user.role === 'admin' }, input, Date.now(), url.searchParams.get('episode')));
  }
  if (action) {
    if (request.method !== (action === 'read' ? 'GET' : 'POST')) throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return json(await pushSettings(env.DB, user.id, await hashToken(sessionToken(request)!), pushConfig(env),
      action, action === 'read' ? {} : await body(request, 6144), now));
  }
  const response = await authenticatedApi(request, env, url, user, now);
  // Location checks never represent participation or trigger reward scans.
  if (url.pathname === '/api/games/commute/location') return response;
  // Experimental shop activity cannot unlock achievements or trigger scans.
  if (url.pathname === '/api/bungeo') return response;
  // Neither can talking, and a message sends no notification.
  if (url.pathname.startsWith('/api/chat')) return response;
  // Any successful player write may have completed an achievement, of the
  // activity that write belongs to: only that activity's facts are read. The
  // check runs after the response has gone out, so the write itself is not
  // slowed by it; the unlock notice reaches the player with their next
  // refresh. It never fails the request.
  const write = !['GET', 'HEAD'].includes(request.method);
  if (write && user.role === 'player' && response.ok && !url.pathname.startsWith('/api/achievements')) {
    context.waitUntil(syncAchievements(env.DB, user.id, new Date(), url.pathname === '/api/me/password' ? ['password'] : [], achievementScopesFor(url.pathname)).catch(error => {
      console.error('Achievement sync failed', error instanceof Error ? error.name : 'UnknownError');
    }).then(() => dispatchPush(env)));
  } else if (pushConfig(env) && response.ok && (write || /^\/api\/(bootstrap|notifications|achievements|shop|games|stock|vault|quiz|snack|olympics)(\/|$)/.test(url.pathname))) {
    // These reads can post a settlement, achievement or other new inbox entry.
    // The high-frequency multiplayer polls do not need a queue lookup.
    context.waitUntil(dispatchPush(env));
  }
  return response;
}
function escapeInput(request: Request) {
  if (request.method === 'GET') return null;
  if (request.method === 'POST') return body(request, 1024);
  throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
}
async function authenticatedApi(request: Request, env: Env, url: URL, user: UserRow, now: Date): Promise<Response> {
  if (url.pathname === '/api/admin' || url.pathname.startsWith('/api/admin/')) {
    if (user.role !== 'admin') throw new HttpError(403, 'ADMIN_ONLY', '운영자만 사용할 수 있어요.');
    if (url.pathname === '/api/admin' && request.method === 'GET') return json(await adminState(env, now));
    const admin = { id: user.id, role: user.role, sessionHash: await hashToken(sessionToken(request)!) };
    if (url.pathname === '/api/admin/commute-location') {
      if (!['GET', 'PUT'].includes(request.method)) throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
      const input = request.method === 'PUT' ? await body(request) : undefined;
      if (input?.expectedUserId !== undefined && input.expectedUserId !== user.id) throw new HttpError(409, 'ACCOUNT_CHANGED', '로그인한 계정이 바뀌었어요.');
      return json({ location: await adminCommuteLocation(env.DB, admin, input) });
    }
    const change = async (method = 'PUT') => {
      if (request.method !== method) throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
      const input = await body(request, 64 * 1024);
      if (input.expectedUserId !== undefined && input.expectedUserId !== user.id) throw new HttpError(409, 'ACCOUNT_CHANGED', '로그인한 계정이 바뀌었어요. 화면을 새로고침해 주세요.');
      return input;
    };
    if (url.pathname === '/api/admin/settings') {
      await saveConsole(env.DB, admin, await change(), Date.now());
      return json(await adminState(env, new Date()));
    }
    const planned = /^\/api\/admin\/settings\/([\w-]{1,64})$/.exec(url.pathname);
    if (planned) {
      await change('DELETE');
      await cancelPlanned(env.DB, admin, planned[1]!, Date.now());
      return json(await adminState(env, new Date()));
    }
    if (url.pathname === '/api/admin/history' && request.method === 'GET') {
      return json(await readConsoleHistory(env.DB, { before: url.searchParams.get('before'), kind: url.searchParams.get('kind') }));
    }
    const switchMatch = /^\/api\/admin\/game-switches\/([a-z-]{1,32})$/.exec(url.pathname);
    if (switchMatch) {
      await saveGameSwitch(env.DB, admin, switchMatch[1], await change(), new Date());
      return json(await adminState(env, new Date()));
    }
    if (url.pathname === '/api/admin/accounts' || url.pathname.startsWith('/api/admin/accounts/')) {
      return json(await accountsRoute(env.DB, admin, url.pathname.slice('/api/admin/accounts'.length), request.method, url.searchParams, () => change('POST'), now));
    }
    const postMatch = /^\/api\/admin\/posts(?:\/([\w-]{1,90}))?$/.exec(url.pathname);
    if (postMatch) return json(await postsRoute(env.DB, admin, postMatch[1] ?? '', request.method, change));
    if (url.pathname === '/api/admin/stock/ai') {
      if (request.method !== 'PUT') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
      const input = await body(request);
      const enabled = input.enabled, provider = input.provider;
      if ((enabled !== undefined && typeof enabled !== 'boolean') || (provider !== undefined && !isAiProvider(provider)) || (enabled === undefined && provider === undefined)) {
        throw new HttpError(400, 'INVALID_SETTING', 'AI 뉴스 설정을 확인해 주세요.');
      }
      await saveAiSettings(env.DB, admin, { enabled: enabled as boolean | undefined, provider: provider as 'anthropic' | 'openai' | undefined }, Date.now());
      return json(await adminState(env, new Date()));
    }
    const newsMatch = /^\/api\/admin\/stock\/news\/([^/]{1,300})$/.exec(url.pathname);
    if (newsMatch) {
      if (request.method !== 'PUT') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
      const input = await body(request);
      if (typeof input.hidden !== 'boolean') throw new HttpError(400, 'INVALID_SETTING', '숨김 설정을 확인해 주세요.');
      let newsId: string;
      try { newsId = decodeURIComponent(newsMatch[1]!); } catch { throw new HttpError(400, 'INVALID_SETTING', '뉴스를 확인해 주세요.'); }
      await setStockNewsHidden(env.DB, admin, newsId, input.hidden, Date.now());
      return json(await adminState(env, new Date()));
    }
    if (url.pathname === '/api/admin/myroom/photos') {
      if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
      return json(await readReportedPhotos(env.DB));
    }
    const reportedMatch = /^\/api\/admin\/myroom\/photos\/([\w-]{1,128})$/.exec(url.pathname);
    if (reportedMatch) {
      return json(await settlePhoto(env.DB, admin, reportedMatch[1]!, await change(), new Date()));
    }
    if (url.pathname === '/api/admin/reports') {
      if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
      return json({ reports: await readReports(env.DB, now.getTime()) });
    }
    const reportMatch = /^\/api\/admin\/reports\/(chat|guestbook)\/(\d{1,15})$/.exec(url.pathname);
    if (reportMatch) return json({ reports: await settleReport(env.DB, admin, reportMatch[1] as ReportKind, Number(reportMatch[2]), await change(), Date.now()) });
    const holidayMatch = /^\/api\/admin\/market-holidays(?:\/(\d{4}-\d{2}-\d{2}))?$/.exec(url.pathname);
    if (holidayMatch) {
      if (request.method === 'POST' && !holidayMatch[1]) {
        const input = await body(request);
        if (input.expectedUserId !== undefined && input.expectedUserId !== user.id) throw new HttpError(409, 'ACCOUNT_CHANGED', '로그인한 계정이 바뀌었어요. 화면을 새로고침해 주세요.');
        await addMarketHoliday(env.DB, admin, input, Date.now());
      } else if (request.method === 'DELETE' && holidayMatch[1]) await removeMarketHoliday(env.DB, admin, holidayMatch[1], Date.now());
      else throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
      return json(await adminState(env, new Date()));
    }
    throw new HttpError(404, 'NOT_FOUND', '요청한 운영 기능이 없어요.');
  }
  // A game the operator switched off takes no new play from players. Reading
  // it stays possible, and a set or run already under way can still be closed.
  const bungeo = url.pathname === '/api/bungeo' && request.method === 'POST' ? await body(request, 64 * 1024) : undefined;
  const paused = user.role === 'admin' || bungeo?.op === 'sync' ? null : blockedWhileOff(url.pathname, request.method);
  if (paused && restsOn(paused, kstDate(now))) throw new HttpError(409, 'GAME_RESTING', REST_MESSAGE);
  if (paused && await isGameOff(env.DB, paused)) throw new HttpError(409, 'GAME_PAUSED', isSwitchGame(paused) ? GAME_OFF_MESSAGE : SHOP_OFF_MESSAGE);
  if (url.pathname === '/api/bungeo') {
    if (request.method !== 'GET' && request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return json(await bungeoRoute(env.DB, user, bungeo));
  }
  if (url.pathname === '/api/chat') {
    if (request.method === 'GET') return json(await readChat(env.DB, user, url.searchParams, now.getTime()));
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    if (user.chat_off) throw new HttpError(403, 'CHAT_READ_ONLY', CHAT_OFF_MESSAGE);
    const input = await body(request, Math.ceil(CHAT_RULES.photo.maxBytes / 3) * 4 + 4096);
    return json(await sendChat(env.DB, user, input));
  }
  const chatMatch = /^\/api\/chat\/(\d{1,15})\/(photo|reaction|report)$/.exec(url.pathname);
  if (chatMatch) {
    const id = Number(chatMatch[1]);
    if (request.method === 'GET' && chatMatch[2] === 'photo') return readChatPhoto(env.DB, id, now.getTime(), user.role === 'admin');
    if (request.method === 'POST' && chatMatch[2] === 'report') return json(await tellOperators(env.DB, user, 'chat', id, await body(request, 1024), now.getTime()));
    if (user.chat_off) throw new HttpError(403, 'CHAT_READ_ONLY', CHAT_OFF_MESSAGE);
    if (request.method === 'PUT' && chatMatch[2] === 'reaction') return json(await reactToChat(env.DB, user, id, await body(request)));
    throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
  }
  if (url.pathname === '/api/me/password') {
    if (request.method !== 'PUT') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return changePassword(request, env, user);
  }
  if (url.pathname === '/api/auth/me' && request.method === 'GET') return json({ user: await publicUser(env.DB, user, now) });
  if (url.pathname === '/api/bootstrap' && request.method === 'GET') return json(await bootstrap(env, user, now, request.headers.get("X-Bootstrap-Summary-For") !== user.id));
  if (url.pathname === '/api/me/profile' || url.pathname === '/api/me/photo') {
    if (request.method !== 'PUT' && !(url.pathname.endsWith('/photo') && request.method === 'DELETE')) {
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    }
    const input = request.method === 'DELETE' && !request.body ? {} : await body(request,
      url.pathname.endsWith('/photo') ? Math.ceil(PROFILE_PHOTO.maxBytes / 3) * 4 + 4096 : 4096);
    // A different tab can replace the session cookie before this tab refreshes.
    if (input.expectedUserId !== undefined && input.expectedUserId !== user.id) throw new HttpError(409, 'ACCOUNT_CHANGED', '로그인한 계정이 바뀌었어요. 화면을 새로고침해 주세요.');
    if (url.pathname.endsWith('/profile')) await updateProfile(env.DB, user, input);
    else if (request.method === 'PUT') await uploadProfilePhoto(env.DB, user, input, new Date());
    else await deleteProfilePhoto(env.DB, user, new Date());
    const current = await env.DB.prepare('SELECT * FROM users WHERE id = ? AND active = 1').bind(user.id).first<UserRow>();
    if (!current) throw new HttpError(401, 'UNAUTHENTICATED', '다시 로그인해 주세요.');
    return json({ user: await publicUser(env.DB, current, new Date()) });
  }
  const profilePhotoMatch = /^\/api\/users\/([^/]+)\/photo$/.exec(url.pathname);
  if (profilePhotoMatch) {
    if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return readProfilePhoto(env.DB, user, profilePhotoMatch[1]!, url.searchParams.get('v'));
  }
  if (url.pathname === '/api/games/luck/photo') {
    if (request.method !== 'PUT') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    const input = await body(request, Math.ceil(LUCK_PHOTO.maxBytes / 3) * 4 + 4096);
    return json(await uploadLuckPhoto(env.DB, user, input, new Date()));
  }
  const luckPhotoMatch = /^\/api\/games\/luck\/rounds\/([^/]+)\/photo$/.exec(url.pathname);
  if (luckPhotoMatch) {
    if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return readLuckPhoto(env.DB, user, luckPhotoMatch[1]!, url.searchParams.get('v'), now);
  }
  if (url.pathname === '/api/events/launch-gift') {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    if (user.role !== 'player') throw new HttpError(403, 'CANNOT_CLAIM_GIFT', '플레이어만 런칭 선물을 받을 수 있어요.');
    await body(request);
    return json(await claimLaunchGift(env.DB, user, new Date()));
  }
  if (url.pathname === '/api/claw/collection') {
    if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    const [collection, shown] = await Promise.all([getClawCollection(env.DB, user), dollsOnShow(env.DB, user)]);
    return json({ ...collection, shown });
  }
  if (url.pathname === '/api/claw') {
    if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return json(await getClawState(env.DB, user, now.getTime()));
  }
  if (url.pathname === '/api/claw/coins' || url.pathname === '/api/claw/play') {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    if (url.pathname.endsWith('/coins') && user.role !== 'player') throw new HttpError(403, 'CANNOT_PLAY', '플레이어만 횟수를 살 수 있어요.');
    const input = await body(request);
    return json(await (url.pathname.endsWith('/coins')
      ? purchaseClawCoins(env.DB, user, input, Date.now())
      : playClaw(env.DB, user, input, Date.now())));
  }
  if (url.pathname === '/api/freethrow') {
    if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return json(await getFreeThrowState(env.DB, user, now.getTime()));
  }
  if (url.pathname === '/api/freethrow/sets' || url.pathname === '/api/freethrow/finish') {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    // A 30-second set can hold over a hundred balls; the usual 4KB body limit is too small for it.
    const input = await body(request, 16 * 1024);
    return json(await (url.pathname.endsWith('/sets')
      ? startFreeThrowSet(env.DB, user, input, now.getTime())
      : finishFreeThrowSet(env.DB, user, input, now.getTime())));
  }
  if (url.pathname === '/api/santa') {
    if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return json(await getSantaState(env.DB, user, now.getTime()));
  }
  if (url.pathname === '/api/santa/runs' || url.pathname === '/api/santa/finish') {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    const input = await body(request);
    return json(await (url.pathname.endsWith('/runs')
      ? startSantaRun(env.DB, user, input, now.getTime())
      : finishSantaRun(env.DB, user, input, now.getTime())));
  }
  if (url.pathname === '/api/subway') {
    if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return json(await getSubwayState(env.DB, user, now.getTime()));
  }
  if (url.pathname === '/api/subway/runs' || url.pathname === '/api/subway/finish') {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    // A run records every move of the brake handle; the usual 4KB body limit is too small for a busy one.
    const input = await body(request, 32 * 1024);
    return json(await (url.pathname.endsWith('/runs')
      ? startSubwayRun(env.DB, user, input, now.getTime())
      : finishSubwayRun(env.DB, user, input, now.getTime())));
  }
  if (url.pathname === '/api/mystery' || url.pathname.startsWith('/api/mystery/')) {
    // Closed until the game is released: the preview plays without the server.
    if (!FEATURES.mystery) throw new HttpError(404, 'NOT_FOUND', '아직 열리지 않은 게임이에요.');
    if (url.pathname === '/api/mystery' || url.pathname === '/api/mystery/season') {
      if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
      return json(url.pathname.endsWith('/season') ? await getMysterySeason(env.DB, user) : await getMysteryState(env.DB, user, url.searchParams.get('episode'), now.getTime()));
    }
    const write = { '/api/mystery/runs': startMysteryRun, '/api/mystery/actions': actMystery, '/api/mystery/keep': keepMystery }[url.pathname];
    if (write) {
      if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
      return json(await write(env.DB, user, await body(request), now.getTime()));
    }
  }
  if (url.pathname === '/api/olympics' || url.pathname === '/api/olympics/day') {
    if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return json(await (url.pathname.endsWith('/day') ? getOlympicDay(env.DB, url.searchParams.get('date'), now.getTime()) : getOlympicsState(env.DB, user, now.getTime())));
  }
  const olympicsWrite = { '/api/olympics/start': startOlympicGame, '/api/olympics/save': saveOlympicGame, '/api/olympics/finish': finishOlympicGame }[url.pathname];
  if (olympicsWrite) {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    // A 100m run records every tap and a free throw every ball; the usual 4KB body limit is too small.
    return json(await olympicsWrite(env.DB, user, await body(request, 32 * 1024), now.getTime()));
  }
  const arcadeMatch = /^\/api\/arcade\/([a-z]+)(?:\/(sets|finish))?$/.exec(url.pathname);
  if (arcadeMatch && isArcadeGame(arcadeMatch[1])) {
    const game = arcadeMatch[1];
    if (!arcadeMatch[2]) {
      if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
      return json(await getArcadeState(env.DB, game, user, now.getTime()));
    }
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    const input = await body(request);
    return json(await (arcadeMatch[2] === 'sets'
      ? startArcadeSet(env.DB, game, user, input, now.getTime())
      : finishArcadeSet(env.DB, game, user, input, now.getTime())));
  }
  if (url.pathname === '/api/vault' || url.pathname === '/api/vault/enter') {
    const action = url.pathname === '/api/vault/enter' ? 'enter' : undefined;
    const input = request.method === 'POST' ? await body(request) : undefined;
    return json(await vaultRoute(env.DB, user, action, request.method, input, new Date(), url.searchParams.get('before')));
  }
  if (url.pathname === '/api/snack' || url.pathname === '/api/snack/order') {
    const order = url.pathname === '/api/snack/order';
    if (request.method !== (order ? 'POST' : 'GET')) throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    const input = order ? await body(request, 1024) : undefined;
    return json(await snackRoute(env.DB, user, input, new Date()));
  }
  if (url.pathname === '/api/myroom' || url.pathname === '/api/myroom/expand') {
    const expand = url.pathname === '/api/myroom/expand';
    if (request.method !== (expand ? 'POST' : 'GET')) throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return json(await roomRoute(env.DB, user, expand ? await body(request, 1024) : undefined, now));
  }
  if (url.pathname === '/api/myroom/dome') {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return json(await buyDome(env.DB, user, await body(request, 1024), now));
  }
  if (url.pathname === '/api/myroom/save') {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    // A full room is about 5KB of text.
    return json(await saveRoom(env.DB, user, await body(request, 32_768), now));
  }
  if (url.pathname === '/api/myroom/photos') {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return json(await uploadRoomPhoto(env.DB, user, await body(request, Math.ceil(ROOM_PHOTO.maxBytes / 3) * 4 + 4096), now.getTime()));
  }
  const roomPhotoMatch = /^\/api\/myroom\/photos\/([\w-]{1,128})(\/report)?$/.exec(url.pathname);
  if (roomPhotoMatch) {
    if (request.method !== (roomPhotoMatch[2] ? 'POST' : 'GET')) throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    if (roomPhotoMatch[2]) return json(await reportRoomPhoto(env.DB, user, roomPhotoMatch[1]!, await body(request, 1024), now.getTime()));
    return readRoomPhoto(env.DB, user, roomPhotoMatch[1]!);
  }
  if (url.pathname === '/api/myroom/guestbook') {
    if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return json(await guestbookBadge(env.DB, user));
  }
  const book = /^\/api\/myroom\/guestbook\/([\w-]{1,64})(?:\/(\d{1,15})\/(remove|report))?$/.exec(url.pathname);
  if (book) {
    const [, room, entry, act] = book;
    if (!entry && request.method === 'GET') return json(await readGuestbook(env.DB, user, room, url.searchParams.get('before')));
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    if (act === 'report') return json(await reportNote(env.DB, user, room, Number(entry), await body(request, 1024), now.getTime()));
    return json(entry ? await removeNote(env.DB, user, room, Number(entry))
      : await leaveNote(env.DB, user, room, await body(request, 1024), now.getTime()));
  }
  const visitMatch = /^\/api\/myroom\/visits(?:\/([\w-]{1,64}))?$/.exec(url.pathname);
  if (visitMatch) {
    if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return json(visitMatch[1] ? await visitRoom(env.DB, user, visitMatch[1]) : await readVisits(env.DB, user));
  }
  const quizMatch = /^\/api\/quiz(?:\/(start|answer))?$/.exec(url.pathname);
  if (quizMatch) {
    const input = request.method === 'POST' ? await body(request) : undefined;
    return json(await quizRoute(env.DB, user, quizMatch[1], request.method, input, new Date(), url.searchParams.get('before')));
  }
  const bingoMatch = /^\/api\/bingo(?:\/([a-z]+))?$/.exec(url.pathname);
  if (bingoMatch) {
    const sinceText = url.searchParams.get('since');
    const since = sinceText !== null && /^\d+$/.test(sinceText) ? Number(sinceText) : undefined;
    const input = request.method === 'POST' ? await body(request) : undefined;
    // Reject a stale owner before the streaming response sends its 200 headers.
    if (input?.expectedUserId !== undefined && input.expectedUserId !== user.id) throw new HttpError(409, 'ACCOUNT_CHANGED', '로그인한 계정이 바뀌었어요. 다시 열어 주세요.');
    const makeWords = openaiBingoWords(env.DB, env.OPENAI_API_KEY, kstDate(now));
    if (bingoMatch[1] === 'create' && request.method === 'POST' && url.searchParams.get('stream') === '1') {
      // Opening a game waits on the AI for several seconds. The answer is sent
      // as lines of JSON: {"progress": n, "of": 30} as words arrive, then one
      // {"done": <board>} or {"error": {...}}. The status is 200 either way.
      // The open response body keeps the request alive until the last line is
      // written, so this is not handed to waitUntil (which a caller may await
      // before it starts reading the body).
      const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
      const writer = writable.getWriter(), encoder = new TextEncoder();
      const send = (line: unknown) => writer.write(encoder.encode(`${JSON.stringify(line)}\n`)).catch(() => undefined);
      void (async () => {
        try {
          await send({ done: await bingoRoute(env.DB, user, 'create', 'POST', input, now, (topic, count, _, reservationId) => {
            void send({ progress: 0, of: count });
            return makeWords(topic, count, words => { void send({ progress: words, of: count }); }, reservationId);
          }) });
        } catch (error) {
          if (error instanceof BingoError) await send({ error: { status: error.status, code: error.code, message: error.message } });
          else {
            console.error('Bingo create failed', error instanceof Error ? error.name : 'UnknownError');
            await send({ error: { status: 500, code: 'INTERNAL_ERROR', message: '잠시 문제가 생겼어요. 다시 시도해 주세요.' } });
          }
        } finally { await writer.close().catch(() => undefined); }
      })();
      return new Response(readable, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    }
    return json(await bingoRoute(env.DB, user, bingoMatch[1], request.method, input, now, makeWords, since));
  }
  const singleMatch = /^\/api\/yacht-single(?:\/([a-z]+))?$/.exec(url.pathname);
  if (singleMatch) {
    const input = request.method === 'POST' ? await body(request) : undefined;
    return json(await yachtSingleRoute(env.DB, user, singleMatch[1], request.method, input, now));
  }
  const yachtMatch = /^\/api\/yacht(?:\/([a-z]+))?$/.exec(url.pathname);
  if (yachtMatch) {
    const sinceText = url.searchParams.get('since');
    const since = sinceText !== null && /^\d+$/.test(sinceText) ? Number(sinceText) : undefined;
    const input = request.method === 'POST' ? await body(request) : undefined;
    return json(await yachtRoute(env.DB, user, yachtMatch[1], request.method, input, now, since));
  }
  const toiletMatch = /^\/api\/toilet(?:\/([a-z]+))?$/.exec(url.pathname);
  if (toiletMatch) {
    const sinceText = url.searchParams.get('since');
    const since = sinceText !== null && /^[0-9a-z:-]{1,40}$/.test(sinceText) ? sinceText : undefined;
    const input = request.method === 'POST' ? await body(request) : undefined;
    return json(await toiletRoute(env.DB, user, toiletMatch[1], request.method, input, now, since));
  }
  if (url.pathname === '/api/me/attendance') {
    if (request.method === 'GET') return json({ attendance: await readAttendance(env.DB, user, now, url.searchParams.get('month') ?? undefined) });
    if (request.method === 'POST') return claimAttendance(request, env, user, now);
    throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
  }
  if (url.pathname === '/api/me/character') {
    if (request.method === 'PUT') return updateCharacter(request, env, user, now);
    throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
  }
  if (url.pathname === '/api/catchmind/gallery') {
    if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    const positiveInteger = (value: string | null, fallback: number) => {
      if (value === null) return fallback;
      if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
        throw new HttpError(400, 'INVALID_PAGE', '갤러리 페이지를 확인해 주세요.');
      }
      return Number(value);
    };
    const before = positiveInteger(url.searchParams.get('before'), Number.MAX_SAFE_INTEGER);
    const limit = positiveInteger(url.searchParams.get('limit'), CATCHMIND_RULES.galleryPageSize);
    if (limit > CATCHMIND_RULES.galleryPageSize) throw new HttpError(400, 'INVALID_PAGE', '한 번에 불러올 그림 수를 확인해 주세요.');
    if (url.searchParams.get('mine') === '1') {
      return json(await readCatchmindGallery(env.DB, before, limit, { drawerId: user.id, roundId: url.searchParams.get('roundId') }));
    }
    return json(await readCatchmindGallery(env.DB, before, limit));
  }
  if (url.pathname === '/api/notifications') {
    // The PC bell looks at the newest few without opening the centre.
    if (request.method === 'GET' && url.searchParams.get('peek') === '1') return json(await peekNotifications(env.DB, user.id));
    const page = await notificationsRoute(env.DB, user, request.method, url.searchParams.get('before'), now);
    // Opening the centre (its first page) is itself an achievement.
    if (!url.searchParams.get('before') && user.role === 'player') await syncAchievements(env.DB, user.id, now, [], ['profile']).catch(() => undefined);
    return json(page);
  }
  if (url.pathname === '/api/notices/read') {
    // A notice (shared/notices.ts) is read once it has been opened; the ids are kept on the reader's row.
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    const ids = (await body(request)).ids;
    if (!Array.isArray(ids) || !ids.length || ids.length > 50 || !ids.every(id => isNoticeId(id) || isPostId(id))) throw new HttpError(400, 'INVALID_NOTICE', '공지를 확인해 주세요.');
    const posts = new Set(await knownPosts(env.DB, ids.filter(isPostId), now.getTime())), opened = ids.filter(id => isNoticeId(id) || posts.has(id));
    // One statement merges the new ids into the stored list, so two devices opening different notices both count.
    const row = await env.DB.prepare(`UPDATE users SET notices_read_json = (SELECT json_group_array(value) FROM (
        SELECT value FROM json_each(COALESCE(users.notices_read_json, '[]')) UNION SELECT value FROM json_each(?)))
      WHERE id = ? RETURNING notices_read_json`).bind(JSON.stringify(opened), user.id).first<{ notices_read_json: string | null }>();
    return json({ noticesRead: parseNoticesRead(row?.notices_read_json) });
  }
  if (url.pathname === '/api/achievements') {
    if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return json(await readAchievements(env.DB, user, now));
  }
  if (url.pathname === '/api/achievements/claim' || url.pathname === '/api/achievements/events') {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    const input = await body(request, 8192);
    return json(await (url.pathname.endsWith('/claim') ? claimAchievement(env.DB, user, input, new Date()) : recordAchievementEvent(env.DB, user, input, new Date())));
  }
  if (url.pathname === '/api/ranking/results/seen') {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return json(await markRankResultsSeen(env.DB, user, await body(request), new Date()));
  }
  if (url.pathname === '/api/ranking') {
    if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    const period = url.searchParams.get('period');
    const before = url.searchParams.get('before');
    return json(url.searchParams.get('view') === 'history'
      ? await readRankingHistory(env.DB, user, period, before, now)
      : await readRanking(env.DB, user, period, before, now));
  }
  const catchmindImageMatch = /^\/api\/catchmind\/rounds\/([^/]+)\/image$/.exec(url.pathname);
  if (catchmindImageMatch) {
    if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return readCatchmindImage(env.DB, user, catchmindImageMatch[1]!);
  }
  const catchmindMatch = /^\/api\/catchmind(?:\/([^/]+))?$/.exec(url.pathname);
  if (catchmindMatch) {
    if (request.method === 'POST' && user.role !== 'player') throw new HttpError(403, 'CANNOT_PLAY', '플레이어만 캐치마인드에 참여할 수 있어요.');
    const maxBytes = catchmindMatch[1] === 'publish' ? Math.ceil(CATCHMIND_RULES.maxImageBytes / 3) * 4 + 4096 : 4096;
    const input = request.method === 'POST' ? await body(request, maxBytes) : undefined;
    const rawSince = request.method === 'GET' && !catchmindMatch[1] ? url.searchParams.get('since') : null;
    if (rawSince !== null && (!/^\d{1,16}$/.test(rawSince) || !Number.isSafeInteger(Number(rawSince)))) {
      throw new HttpError(400, 'INVALID_VERSION', '판 버전을 확인해 주세요.');
    }
    const result = await catchmindRoute(env.DB, user, catchmindMatch[1], request.method, input, new Date(), rawSince === null ? undefined : Number(rawSince));
    // A guess that ends the round (the answer, or the tenth miss) can complete
    // the drawer's achievement too; the guesser's own check runs after every write.
    if (catchmindMatch[1] === 'guess' && 'catchmind' in result) {
      const round = result.catchmind.round;
      if (round?.status === 'ended' && round.drawer.id !== user.id) await syncAchievementsFor(env.DB, [round.drawer.id], new Date(), ['catchmind']);
    }
    return json(result);
  }
  if (url.pathname === '/api/stock' || url.pathname.startsWith('/api/stock/')) {
    const secret = stockSecret(env.STOCK_SEED_SECRET);
    if (url.pathname === '/api/stock/trade') {
      if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
      return json(await tradeStock(env.DB, secret, user, await body(request), Date.now()));
    }
    if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    if (url.pathname === '/api/stock') {
      const since = url.searchParams.get('since');
      const known = since && since.length <= 64 ? since : undefined;
      const view = await readStockMarket(env.DB, secret, user, now.getTime(), known);
      // Moved prices may have brought a limit move or a delisting on a stock
      // the player holds: those are achievements too. A full answer for news,
      // gold or holdings alone (prices unchanged) brings none of them.
      if (!('unchanged' in view) && user.role === 'player' && stockPricesMoved(known, view.version)) await syncAchievements(env.DB, user.id, now, [], ['stock-market']).catch(() => undefined);
      return json(view);
    }
    if (url.pathname === '/api/stock/news') return json(await readStockNews(env.DB, secret, user, url.searchParams.get('before'), now.getTime()));
    const stockMatch = /^\/api\/stock\/([A-Z]{4})$/.exec(url.pathname);
    if (stockMatch) return json(await readStockDetail(env.DB, secret, user, stockMatch[1]!, now.getTime()));
    throw new HttpError(404, 'NOT_FOUND', '요청한 기능을 찾을 수 없어요.');
  }
  if (url.pathname === '/api/shop/tag') {
    const input = request.method === 'POST' ? await body(request) : undefined;
    return json(await tagShopRoute(env.DB, user, request.method, input, new Date()));
  }
  if (url.pathname === '/api/me/nickname-tag/discard') {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return json(await discardTag(env.DB, user, await body(request), new Date()));
  }
  if (url.pathname === '/api/me/nickname-tag/evolve') {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return json(await evolveTag(env.DB, user, await body(request), new Date()));
  }
  if (url.pathname === '/api/me/nickname-tag') {
    if (request.method !== 'PUT') throw new HttpError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');
    return json(await equipTag(env.DB, user, await body(request), new Date()));
  }
  if (url.pathname === '/api/shop' || url.pathname.startsWith('/api/shop/')) {
    if (request.method === 'POST' && user.role !== 'player') throw new HttpError(403, 'CANNOT_PURCHASE', '플레이어만 구매할 수 있어요.');
    const input = request.method === 'POST' ? await body(request) : undefined;
    return json(await shopRoute(env.DB, user, url.pathname, request.method, input, new Date()));
  }
  const gameReadMatch = /^\/api\/games\/([^/]+)(?:\/(history))?$/.exec(url.pathname);
  if (gameReadMatch && isGameId(gameReadMatch[1]!) && request.method === 'GET') {
    await settlePublishedRounds(env.DB, now);
    return gameReadMatch[2] === 'history'
      ? json({ history: await readHistory(env.DB, user, gameReadMatch[1], now) })
      : json({ game: await readGame(env.DB, user, gameReadMatch[1], now) });
  }
  const gameMatch = /^\/api\/games\/([^/]+)\/([^/]+)$/.exec(url.pathname);
  if (gameMatch && isGameId(gameMatch[1]!)) return mutateGame(request, env, user, gameMatch[1]!, gameMatch[2]!, now);
  throw new HttpError(404, 'NOT_FOUND', '요청한 기능을 찾을 수 없어요.');
}
/** Post predictions and overnight snack scores before ranking, so a round
 * revealed late on the last day counts even if nobody opened the app after it.
 * Errors are logged with their message and rethrown so the invocation reports
 * an exception instead of a silent success. */
async function settleRankingsAfterGames(db: D1Database, at: Date): Promise<void> {
  try {
    await Promise.all([settlePublishedRounds(db, at), advanceSnack(db, at)]);
    await settleDueRankingRewards(db, at);
  } catch (error) {
    console.error('Ranking reward settlement failed', error instanceof Error ? `${error.name}: ${error.message}` : 'UnknownError');
    throw error;
  }
}

export default {
  /** One Cron every 10 minutes: daily housekeeping at 00:00 KST, ranking
   * payouts still owed, and the stock market's ticks while it is open. */
  async scheduled(event: ScheduledController, env: Env, context: ExecutionContext) {
    const at = new Date(event.scheduledTime);
    await loadConsole(env.DB);
    if (kstTime(at) < '00:10:00') context.waitUntil(maintainDatabase(env.DB, at));
    else context.waitUntil(expiredLoginAttempts(env.DB, at).run());
    // Every run, not only the first after midnight: a failed or missed payout
    // is retried ten minutes later, and a quiet run is one indexed read.
    const settlements: Promise<unknown>[] = [settleRankingsAfterGames(env.DB, at)];
    // Every whole hour falls on this cron. Later ticks repair a missed opening or payout.
    settlements.push(advanceVault(env.DB, at));
    settlements.push(settleDayBest(env.DB, at));
    // A question opens and closes on this ten-minute mark. New ones are written after that.
    settlements.push(advanceQuiz(env.DB, at));
    // 22:00 falls on this cron too. A missed evening is given by the next run or the next visitor.
    settlements.push(settleOlympics(env.DB, at.getTime()));
    settlements.push(advancePosts(env.DB, at.getTime()));
    if (env.OPENAI_API_KEY) context.waitUntil(refillQuiz(env.DB, openaiWriter(env.OPENAI_API_KEY), at));
    if (FEATURES.stock && env.STOCK_SEED_SECRET && stockCronDue(at.getTime())) {
      const writers = aiWriters({ anthropic: env.ANTHROPIC_API_KEY, openai: env.OPENAI_API_KEY });
      settlements.push(runStockCron(env.DB, env.STOCK_SEED_SECRET, writers, at.getTime()).then(() => undefined, error => {
        console.error('Stock tick failed', error instanceof Error ? error.name : 'UnknownError');
      }));
    }
    for (const job of settlements) context.waitUntil(job);
    if (pushConfig(env)) context.waitUntil(Promise.allSettled(settlements).then(() => dispatchPush(env)));
  },
  async fetch(request: Request, env: Env, context: ExecutionContext): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path !== '/api' && !path.startsWith('/api/')) {
      // Serve SPA fallbacks only for document visits. A missing hashed bundle must
      // never inherit /assets/*'s one-year immutable caching policy for index.html.
      const asset = await env.ASSETS.fetch(request);
      if (asset.status !== 404) return asset;
      if (path.startsWith('/assets/')) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
      if ((request.method === 'GET' || request.method === 'HEAD') && request.headers.get('Accept')?.includes('text/html')
        && !path.startsWith('/escape/')) {
        return env.ASSETS.fetch(new Request(new URL('/', request.url), request));
      }
      return asset;
    }
    try { return await api(request, env, context); }
    catch (error) {
      if (error instanceof HttpError || error instanceof CommuteError || error instanceof RankingError || error instanceof NotificationError || error instanceof AchievementError || error instanceof ConsoleError || error instanceof AccountError || error instanceof AdminAccessError || error instanceof GameSwitchError || error instanceof ShopError || error instanceof CatchmindError || error instanceof ClawError || error instanceof FreeThrowError || error instanceof SantaError || error instanceof SubwayError || error instanceof MysteryError || error instanceof EscapeError || error instanceof ArcadeError || error instanceof OlympicsError || error instanceof BingoError || error instanceof BungeoError || error instanceof ChatError || error instanceof YachtError || error instanceof VaultError || error instanceof QuizError || error instanceof SnackError || error instanceof RoomError || error instanceof ToiletError || error instanceof LaunchGiftError || error instanceof RankResultError || error instanceof ProfileError || error instanceof PhotoError || error instanceof LuckPhotoError || error instanceof StockError) return json({ error: { code: error.code, message: error.message } }, error.status, error.status === 429 ? { 'Retry-After': error.code === 'GUESTBOOK_BUSY' ? '60' : '900' } : undefined);
      console.error('API request failed', error instanceof Error ? error.name : 'UnknownError');
      return json({ error: { code: 'INTERNAL_ERROR', message: '잠시 문제가 생겼어요. 다시 시도해 주세요.' } }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
