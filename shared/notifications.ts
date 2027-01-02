/** Notification payloads and their wording, shared by the Worker, the bell, the
 * notification centre, the toast and the preview. The Worker stores only the
 * numbers and who it is about, so a name or nickname tag that changes later
 * still reads correctly, and every screen words a notification the same way. */
export const NOTIFICATION_RULES = {
  /** A notification this new still pops up as a toast when it arrives. */
  toastMs: 10 * 60_000,
  /** Rows carried in bootstrap for the toast; the centre pages the rest. */
  recentLimit: 5,
  /** Rows in the PC bell's preview. */
  peekLimit: 5,
  pageSize: 20,
  /** Older notifications are deleted by the nightly housekeeping. */
  retentionDays: 30,
  /** The badge stops counting here, so a long absence stays cheap to read. */
  unreadCap: 99,
  titleMax: 40, bodyMax: 200,
} as const;

import { subjectParticle } from './stock-news-templates';
import { ACHIEVEMENT_BY_KEY, ACHIEVEMENTS_PATH } from './achievements';
import { GAME_RULES, PREDICTION_IDS } from './balance';
import type { GameId } from './types';
import { isLastVault, vaultClosingTime } from './vault';
import { quizOpensAt, quizPeople, quizRulesOf, quizTime } from './quiz';

export type NotificationKind = 'lotto' | 'speetto' | 'rank' | 'game' | 'stock' | 'admin' | 'achievement';

export type NotificationPayload =
  | { kind: 'lotto'; rank: number; prize: number }
  | { kind: 'speetto'; prize: number }
  | { kind: 'rank'; period: 'week' | 'month'; place: number; gold: number }
  | { kind: 'game'; game: string; title: string; answer: string }
  /** bingo: a word to call; bingo-lead: a new game to open. */
  | { kind: 'turn'; game: 'catchmind' | 'bingo' | 'bingo-lead' | 'toilet' | 'yacht' }
  /** 변기 폭파 burst: the actor is who it burst on; points are the reader's. */
  | { kind: 'toilet'; half: 'am' | 'pm'; points: number }
  | { kind: 'vault'; event: 'open'; roundId: string; total: number; carry: number; carries: number; closesAt: string }
  | { kind: 'vault'; event: 'result'; roundId: string }
  | { kind: 'quiz'; event: 'open'; roundId: string; total: number; carry: number; score: number; closesAt: string }
  /** answer: the right option, 1–5. gold: the reader's share, 0 when wrong or late. */
  | { kind: 'quiz'; event: 'result'; roundId: string; answer: number; winners: number; total: number; gold: number }
  | { kind: 'snack'; roundDate: string }
  /** 제1회 예굼 올림픽. medals: the reader's gold, silver and bronze of that evening. */
  | { kind: 'olympics'; event: 'open' }
  | { kind: 'olympics'; event: 'ceremony'; date: string; medals: [number, number, number]; gold: number }
  | { kind: 'olympics'; event: 'final'; champions: string[]; place: number | null; gold: number }
  | { kind: 'olympics'; event: 'tag'; text: string }
  /** An operator has taken the photo in the reader's own room down. */
  | { kind: 'room'; event: 'photo' }
  | { kind: 'stock'; event: 'delisted' | 'whale'; ticker: string; name: string; detail: string }
  /** post: the 공지 it tells about (shared/posts.ts). */
  | { kind: 'admin'; title: string; body: string; post?: string }
  /** Titles may change. The gold amount belongs to the original unlock. */
  | { kind: 'achievement'; key: string; periodKey: string; reward?: number };

export interface AppNotification {
  id: number;
  /** Whose news it is, when it is about a player. */
  actorId: string | null;
  payload: NotificationPayload;
  createdAt: string;
  /** Newer than the reader's watermark when the list was read. */
  unread: boolean;
}
export interface NotificationSummary {
  unread: number;
  /** Newest first; the toast picks the ones that just arrived. */
  recent: AppNotification[];
}
/** The PC bell's preview: the newest few of any kind or age, as they stand.
 * Reading it marks nothing read. */
export interface NotificationPeek {
  notifications: AppNotification[];
}
export interface NotificationsResponse {
  notifications: AppNotification[];
  nextBefore: string | null;
  unread: number;
  serverTime: string;
}

const gold = (value: number) => `${value.toLocaleString('ko-KR')}G`;
/** 을/를 after a company name, by the final syllable's batchim. */
function objectParticle(name: string): string {
  const code = name.charCodeAt(name.length - 1) - 0xAC00;
  return code >= 0 && code < 11172 && code % 28 !== 0 ? '을' : '를';
}
/** The same wording the game screens use: `07:12:30` reads as `7시 12분 30초`. */
function answerText(game: string, answer: string): string {
  if (game === 'luck') return `${answer}점`;
  const match = /^(\d{2}):(\d{2}):(\d{2})$/.exec(answer);
  return match ? `${Number(match[1])}시 ${match[2]}분 ${match[3]}초` : answer;
}

/** `name` turns an account id into a display name; it is only called for
 * notifications that are about a player. */
export function notificationText(notification: AppNotification, name: (userId: string) => string):
{ title: string; body: string; link: string | null; emoji: string } {
  const payload = notification.payload;
  // An unknown account (a deleted player, say) simply drops the subject.
  const who = notification.actorId ? `${name(notification.actorId)}이 `.replace(/^이 $/, '') : '';
  switch (payload.kind) {
    case 'lotto':
      return { title: `${who}데일리 로또 ${payload.rank}등에 당첨됐어요`, body: `+${gold(payload.prize)}`,
        link: '#/shop/lotto', emoji: '🎉' };
    case 'speetto':
      return { title: `${who}스피또에 당첨됐어요`, body: `+${gold(payload.prize)}`,
        link: '#/shop/speetto', emoji: '🎉' };
    case 'rank':
      return { title: `${payload.period === 'week' ? '주간' : '월간'} 랭킹 ${payload.place}위 보상이 들어왔어요`,
        body: `+${gold(payload.gold)}`, link: '#/ranking', emoji: '🏆' };
    case 'game':
      return { title: `${PREDICTION_IDS.some(id => id === payload.game) ? GAME_RULES[payload.game as GameId].title : payload.title} 정답이 공개됐어요`, body: `정답은 ${answerText(payload.game, payload.answer)}`,
        link: `#/game/${payload.game}`, emoji: '🎯' };
    case 'turn':
      if (payload.game === 'bingo') return { title: '빙고 플러스 · 내 차례예요', body: '지울 단어를 고르고 확정해 주세요.', link: '#/play/bingo', emoji: '🎱' };
      if (payload.game === 'toilet') return { title: '변기 폭파 내 차례예요', body: '변기 앞에 줄 설 차례예요. 볼일을 보고 물을 내려 주세요.', link: '#/play/toilet', emoji: '🚽' };
      if (payload.game === 'yacht') return { title: '야추다이스 · 내 차례예요', body: '주사위를 굴려 족보 한 칸에 점수를 기록해 주세요.', link: '#/play/yacht', emoji: '🎲' };
      if (payload.game === 'bingo-lead') return { title: '빙고 플러스 · 리더 차례예요', body: '주제를 정해서 새 빙고판을 열어 주세요.', link: '#/play/bingo', emoji: '🎱' };
      return { title: '캐치마인드 내 차례예요', body: '그림을 그릴 차례가 돌아왔어요.',
        link: '#/play/catchmind', emoji: '✏️' };
    case 'toilet': {
      const round = payload.half === 'am' ? '오전' : '오후';
      const loser = notification.actorId ? name(notification.actorId) : '';
      return payload.points < 0
        ? { title: `${round} 변기가 내 차례에 터졌어요`, body: `${payload.points}점`, link: '#/play/toilet', emoji: '💥' }
        : { title: `${round} 변기가 터졌어요`, body: `${loser ? `${loser} 차례에 펑! ` : ''}살아남아서 +${payload.points}점`, link: '#/play/toilet', emoji: '🧻' };
    }
    case 'vault': {
      if (payload.event === 'result') return { title: '금고 털기 사건 보고서가 도착했어요', body: '과연 다들 얼마를 챙겼을까요?', link: `#/play/vault/${payload.roundId}`, emoji: '📋' };
      const closes = vaultClosingTime(payload.closesAt);
      if (isLastVault({ carries: payload.carries, opensAt: notification.createdAt })) return { title: '황금 금고가 열렸어요!', body: `${payload.carries === 3 ? '세' : payload.carries} 번 쌓인 ${gold(payload.carry)}까지 총 ${gold(payload.total)}! 이번에 남기면 사라져요. ${closes}까지 털이범을 모집해요.`,
        link: '#/play/vault', emoji: '💰' };
      return { title: '금고 털이범을 모집해요!', body: `금고에 ${gold(payload.total)}가 들어 있어요. ${closes}까지 몰래 골라 주세요.`,
        link: '#/play/vault', emoji: '💰' };
    }
    case 'quiz': {
      if (payload.event === 'open') return { title: `벼락퀴즈가 열렸어요! 상금 ${gold(payload.total)}`,
        body: `${payload.carry ? `지난 문제의 ${gold(payload.carry)}까지 얹혔어요. ` : ''}${quizTime(payload.closesAt)}까지, 풀 시간은 ${quizRulesOf({ opensAt: notification.createdAt }).solveMs / 1000}초!`, link: '#/play/quiz', emoji: '⚡' };
      const link = `#/play/quiz/${payload.roundId}`;
      if (payload.gold) return { title: `벼락퀴즈 정답! ${gold(payload.gold)}를 받았어요`,
        body: payload.winners === 1 ? '혼자 맞혀서 상금을 통째로 가져왔어요.' : `${quizPeople(payload.winners)}이 ${gold(payload.total)}를 나눴어요.`, link, emoji: '⚡' };
      return { title: '벼락퀴즈 결과가 나왔어요', body: `정답은 ${payload.answer}번이에요. ${payload.winners ? '해설도 확인해 보세요.'
        : quizRulesOf({ opensAt: quizOpensAt(payload.roundId) }).carry ? `아무도 못 맞혀서 ${gold(payload.total)}가 다음 문제로 넘어갔어요.` : '아무도 못 맞혀서 상금은 사라졌어요.'}`, link, emoji: '⚡' };
    }
    case 'snack':
      return { title: '예기요 · 문 앞에 야식이 도착했어요', body: '배달 봉투를 열어 보세요.', link: '#/play/snack', emoji: '🛵' };
    case 'olympics': {
      const emoji = payload.event === 'open' ? '🔥' : payload.event === 'final' ? '🏆' : payload.event === 'tag' ? '🏷️' : '🏅';
      if (payload.event === 'open') return { title: '제1회 예굼 올림픽이 시작됐어요', body: '여덟 종목을 지금 할 수 있어요.', link: '#/olympics', emoji };
      if (payload.event === 'tag') return { title: `전용 태그 '${payload.text}'${subjectParticle(payload.text)} 왔어요`, body: '별명 태그 화면에서 달 수 있어요.', link: '#/olympics/final', emoji };
      if (payload.event === 'final') {
        const names = payload.champions.map(name).join(', ');
        return { title: `${names}${subjectParticle(names)} 올림픽에서 ${payload.champions.length > 1 ? '공동 우승' : '우승'}했어요!`,
          body: payload.place && payload.gold ? `최종 ${payload.place}위 보상 ${gold(payload.gold)}` : '최종 순위를 확인해 보세요.', link: '#/olympics/final', emoji };
      }
      const won = payload.medals.map((count, index) => (count ? `${['금', '은', '동'][index]} ${count}개` : '')).filter(Boolean).join(', ');
      return { title: `${Number(payload.date.slice(5, 7))}월 ${Number(payload.date.slice(8))}일 시상 결과가 나왔어요`,
        body: `${won || '여덟 종목 결과를 확인해 보세요'}${payload.gold ? ` · 받은 골드 ${gold(payload.gold)}` : ''}`, link: `#/olympics/day/${payload.date}`, emoji };
    }
    case 'room':
      return { title: '마이룸 액자의 사진을 내렸어요', body: '다른 플레이어가 불편할 수 있는 사진이라 운영자가 내렸어요. 방과 다른 전시는 그대로 보여요.', link: '#/myroom', emoji: '🖼️' };
    case 'stock':
      return payload.event === 'delisted'
        ? { title: `${payload.name}${subjectParticle(payload.name)} 상장폐지됐어요`, body: payload.detail, link: '#/stock', emoji: '📉' }
        : { title: `익명의 큰손이 ${payload.name}${objectParticle(payload.name)} 움직였어요`, body: payload.detail, link: '#/stock', emoji: '🐋' };
    case 'admin':
      return { title: payload.title, body: payload.body, link: payload.post ? '#/notifications/notices' : null, emoji: '📣' };
    case 'achievement': {
      const definition = ACHIEVEMENT_BY_KEY.get(payload.key);
      const reward = payload.reward ?? definition?.reward;
      return { title: `도전과제 달성! ${definition?.title ?? payload.key}`,
        body: reward === undefined ? '눌러서 보상 받기' : `눌러서 ${gold(reward)} 받기`, link: `#${ACHIEVEMENTS_PATH}`, emoji: '🏅' };
    }
    // A kind this build no longer knows: a notice from a game that has since closed.
    default:
      return { title: '지난 알림이에요', body: '지금은 내용을 볼 수 없어요.', link: null, emoji: '🔔' };
  }
}

/** Only news worth interrupting someone for pops up: a prize another player
 * just won, a vault or quiz opening or result, a delivery, an administrator's notice and my own newly achieved challenge.
 * Everything else — a revealed answer, a market event, a reward or a turn that
 * is already mine — waits in the centre behind the bell. */
const TOAST_KINDS: ReadonlySet<NotificationPayload['kind']> = new Set(['lotto', 'speetto', 'admin', 'achievement', 'vault', 'quiz', 'snack', 'olympics']);
export function isToastWorthy(notification: AppNotification, viewerId: string, serverNow: number): boolean {
  const age = serverNow - Date.parse(notification.createdAt);
  const kind = notification.payload.kind;
  if (!TOAST_KINDS.has(kind) || age < 0 || age >= NOTIFICATION_RULES.toastMs) return false;
  return kind === 'achievement' ? notification.actorId === viewerId : notification.actorId !== viewerId;
}

/** Shown next to the bell; the cap keeps a long absence readable. */
export function unreadLabel(unread: number): string {
  return unread > NOTIFICATION_RULES.unreadCap ? `${NOTIFICATION_RULES.unreadCap}+` : String(unread);
}
