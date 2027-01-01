import { ADMIN_GRANT_SQL, grantBindings, AdminAccessError, type AdminGrant } from './admin-grant';
import { auditRow } from './console';
import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { reserveAiCall, settleAiCall } from './ai-budget';
import { AI_RULES } from '../shared/balance';
import { STOCKS, stockInfo, type Ticker } from '../shared/stocks';
import { kstDateOf, kstTimestamp, tradesOn } from '../shared/market-calendar';
import { advanceMarket, dayItems, offMarket, pendingTicks, type DayItem, type NewsRecord, type PendingEvent, type StockRow } from '../shared/stock-market';
import { seededRandom } from '../shared/stock-engine';
import { HAPPENINGS, LIMIT_TEMPLATES, NEWS_TEMPLATES, subjectParticle } from '../shared/stock-news-templates';
import { PHASES } from '../shared/stock-lifecycle';

/** AI news (docs/plan-stock.md §8). The server decides every event first; the AI
 * only writes its headline and body. Anything missing, refused, malformed, over
 * budget or switched off falls back to the template article. */
export interface AiUsage { input: number; output: number; cacheWrite: number; cacheRead: number }
export interface AiResult { text: string | null; refused: boolean; fallback: boolean; usage: AiUsage | null }
export type AiWriter = (request: { system: string; prompt: string; schema: Record<string, unknown>; maxTokens: number; timeoutMs: number }) => Promise<AiResult>;
/** The engine the administrator picked: Claude (Anthropic) or OpenAI. */
export type AiProvider = 'anthropic' | 'openai';
export type AiWriters = Partial<Record<AiProvider, AiWriter>>;
export const isAiProvider = (value: unknown): value is AiProvider => value === 'anthropic' || value === 'openai';
export function aiWriters(keys: { anthropic?: string; openai?: string }): AiWriters {
  return { ...(keys.anthropic ? { anthropic: anthropicWriter(keys.anthropic) } : {}), ...(keys.openai ? { openai: openaiWriter(keys.openai) } : {}) };
}

/** OpenAI writer: Chat Completions with a strict JSON schema, medium reasoning
 * effort and automatic prompt caching (the stable system prompt comes first). */
export function openaiWriter(apiKey: string): AiWriter {
  const client = new OpenAI({ apiKey, maxRetries: 0 });
  return async ({ system, prompt, schema, maxTokens, timeoutMs }) => {
    const response = await client.chat.completions.create({
      model: AI_RULES.openai.model,
      max_completion_tokens: maxTokens,
      reasoning_effort: AI_RULES.openai.reasoningEffort,
      messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
      response_format: { type: 'json_schema', json_schema: { name: 'stock_news', strict: true, schema } },
      // The SDK's timeout ends at the headers; the signal bounds the body too.
    }, { timeout: timeoutMs, signal: AbortSignal.timeout(timeoutMs) });
    const cached = response.usage?.prompt_tokens_details?.cached_tokens ?? 0;
    const usage: AiUsage | null = response.usage ? { input: response.usage.prompt_tokens - cached, output: response.usage.completion_tokens, cacheWrite: 0, cacheRead: cached } : null;
    const message = response.choices[0]?.message;
    if (!message || message.refusal) return { text: null, refused: true, fallback: false, usage };
    return { text: message.content, refused: false, fallback: false, usage };
  };
}

/** The real writer: Claude Opus 5.5, medium effort, structured JSON output, the
 * server-side refusal fallback, and a cached stable system prompt. */
export function anthropicWriter(apiKey: string): AiWriter {
  const client = new Anthropic({ apiKey, maxRetries: 0 });
  return async ({ system, prompt, schema, maxTokens, timeoutMs }) => {
    const response = await client.beta.messages.create({
      model: AI_RULES.model,
      max_tokens: maxTokens,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: prompt }],
      output_config: { effort: AI_RULES.effort, format: { type: 'json_schema', schema } },
    }, { timeout: timeoutMs, signal: AbortSignal.timeout(timeoutMs) });
    const usage: AiUsage = { input: response.usage.input_tokens, output: response.usage.output_tokens,
      cacheWrite: response.usage.cache_creation_input_tokens ?? 0, cacheRead: response.usage.cache_read_input_tokens ?? 0 };
    const fallback = response.model !== AI_RULES.model;
    if (response.stop_reason === 'refusal') return { text: null, refused: true, fallback, usage };
    const text = response.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('');
    return { text, refused: false, fallback, usage };
  };
}

const priceOf = (provider: AiProvider, fallback = false) =>
  provider === 'openai' ? AI_RULES.openai.microUsdPerToken : fallback ? AI_RULES.fallbackMicroUsdPerToken : AI_RULES.microUsdPerToken;
export function costMicroUsd(usage: AiUsage, fallback = false, provider: AiProvider = 'anthropic'): number {
  const price = priceOf(provider, fallback);
  return Math.ceil(usage.input * price.input + usage.output * price.output + usage.cacheWrite * price.cacheWrite + usage.cacheRead * price.cacheRead);
}
/** Bound input tokens by UTF-8 bytes including structured output and request framing. */
export function estimateMicroUsd(system: string, prompt: string, provider: AiProvider = 'anthropic', schema?: Record<string, unknown>, maxOutput: number = AI_RULES.maxTokens): number {
  const price = priceOf(provider, true);
  const bytes = new TextEncoder().encode(system + prompt + (schema ? JSON.stringify(schema) : '')).byteLength;
  return Math.ceil((bytes + 256) * Math.max(price.input, price.cacheWrite) + maxOutput * price.output);
}

export interface AiStatus {
  enabled: boolean; provider: AiProvider; keys: Record<AiProvider, boolean>; keyConfigured: boolean;
  today: { calls: number; costMicroUsd: number }; month: { calls: number; costMicroUsd: number };
}
async function readAiSettings(db: D1Database): Promise<{ enabled: boolean; provider: AiProvider }> {
  const rows = await db.prepare("SELECT key, value FROM stock_settings WHERE key IN ('ai_enabled', 'ai_provider')").all<{ key: string; value: string }>();
  const value = (key: string) => rows.results.find(row => row.key === key)?.value;
  const provider = value('ai_provider');
  return { enabled: value('ai_enabled') !== '0', provider: isAiProvider(provider) ? provider : 'openai' };
}
export async function readAiStatus(db: D1Database, date: string, keys: Record<AiProvider, boolean>): Promise<AiStatus> {
  const [settings, [today, month]] = await Promise.all([readAiSettings(db), db.batch([
    db.prepare('SELECT calls, cost_micro_usd AS costMicroUsd FROM ai_usage WHERE date = ?').bind(date),
    db.prepare('SELECT COALESCE(SUM(calls), 0) AS calls, COALESCE(SUM(cost_micro_usd), 0) AS costMicroUsd FROM ai_usage WHERE date >= ? AND date <= ?')
      .bind(`${date.slice(0, 7)}-01`, date),
  ])]);
  return { ...settings, keys, keyConfigured: keys[settings.provider],
    today: (today!.results[0] as AiStatus['today'] | undefined) ?? { calls: 0, costMicroUsd: 0 },
    month: month!.results[0] as AiStatus['month'] };
}
/** Administrator AI settings: the switch and/or the engine. */
export async function saveAiSettings(db: D1Database, admin: AdminGrant, input: { enabled?: boolean; provider?: AiProvider }, now: number): Promise<void> {
  const write = (key: string, value: string) => db.prepare(`INSERT INTO stock_settings (key, value, updated_by, updated_at) SELECT ?, ?, ?, ? WHERE ${ADMIN_GRANT_SQL}
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
    .bind(key, value, admin.id, new Date(now).toISOString(), ...grantBindings(admin));
  const statements = [
    ...(input.enabled === undefined ? [] : [write('ai_enabled', input.enabled ? '1' : '0')]),
    ...(input.provider === undefined ? [] : [write('ai_provider', input.provider)]),
  ];
  if (!statements.length) return;
  const old = await readAiSettings(db), changed = (['enabled', 'provider'] as const).filter(key => input[key] !== undefined && input[key] !== old[key]);
  if (changed.length) statements.push(auditRow(db, admin, { id: crypto.randomUUID(), target: 'stock-ai', now,
    before: Object.fromEntries(changed.map(key => [key, old[key]])), after: Object.fromEntries(changed.map(key => [key, input[key]])) }));
  if (!(await db.batch(statements))[0]!.meta.changes) throw new AdminAccessError();
}

/** Trading advice and swearing. "사라" (buy!) and "시발" are matched as words of their own:
 * "사라졌다", "출시발표" and "시발점" are ordinary Korean and used to cost good articles. */
const BANNED = /사세요|파세요|(?<![가-힣])사라(?![가-힣])|(?<![가-힣])사라(?=고|는|며)|팔아라|매수하세요|매도하세요|매수 추천|매도 추천|투자하세요|추천 종목|씨발|(?<![출즉다동])시발(?!점|역)|병신|좆|개새끼|지랄/;
const NAMES = STOCKS.map(stock => stock.name);
/** Headline ≤ 40, body ≤ 200, no banned words, and no company other than `allowed`. */
export function validArticle(article: { headline?: unknown; body?: unknown }, allowed: readonly Ticker[] | 'all', headline = true): boolean {
  const text = `${article.headline ?? ''} ${article.body ?? ''}`;
  if (headline && (typeof article.headline !== 'string' || !article.headline.trim() || article.headline.length > AI_RULES.headlineMax)) return false;
  if (typeof article.body !== 'string' || !article.body.trim() || article.body.length > AI_RULES.bodyMax) return false;
  if (BANNED.test(text)) return false;
  if (allowed === 'all') return true;
  const own = allowed.map(ticker => stockInfo(ticker)!.name);
  return NAMES.every(name => own.includes(name) || !text.includes(name));
}

/** Sample articles, taken from the hand-written ones so there is one house style. */
const EXAMPLES = ([
  ['news', 'down', NEWS_TEMPLATES.YKHX.down.at(-2)!], ['news', 'up', NEWS_TEMPLATES.AMAZ.up.at(-2)!],
  ['news', 'down', NEWS_TEMPLATES.MINJ.down.at(-2)!], ['news', 'up', NEWS_TEMPLATES.YEGM.up.at(-1)!],
  ['news', 'down', NEWS_TEMPLATES.YEDO.down.at(-2)!], ['news', 'up', NEWS_TEMPLATES.SOAR.up.at(-1)!],
  ['news', 'down', NEWS_TEMPLATES.MDRG.down.at(-2)!], ['news', 'down', NEWS_TEMPLATES.GOOG.down.at(-1)!],
  ['feature', 'flat', HAPPENINGS.GURO[0]], ['feature', 'flat', HAPPENINGS.AMAZ[1]], ['feature', 'flat', HAPPENINGS.SIWN[0]],
  ['limit_up', 'up', LIMIT_TEMPLATES.GOOG.up], ['limit_down', 'down', LIMIT_TEMPLATES.EEVA.down],
] as const).map(([kind, direction, [headline, body]]) => JSON.stringify({ kind, direction, headline, body })).join('\n');

/** How each article is told. The server deals these out, each at most once a day (there is
 * one for every slot): the reporters cannot see each other's drafts, so this is what keeps
 * two of them from sending in the same grandmother or the same leaked memo. */
export const FORMATS = [
  '목격담: 산책하던 사람이 본 믿기 힘든 장면', '긴급 기자회견: 질문과 상관없는 대답', '사과문: 사과할수록 더 이상해진다', '전문가 분석: 직함부터 황당하다',
  '고객 후기: 별점과 한 줄 평', '사내 공지 유출', '세계 신기록 도전: 기록이 쓸데없다', '동물 한 마리가 끼어든다', '신제품 공개: 쓸모가 의심스럽다',
  '사소한 실수가 어마어마하게 커진다', '할머니 주주의 일침', '신입 사원의 첫 출근', '추리극: 범인은 뜻밖의 인물', '연구 결과 발표: 결론이 하찮다',
  '스포츠 중계 같은 현장 생중계', '법정 공방: 다투는 이유가 하찮다', '외계인 손님의 방문', '유령이 낸 민원', '로봇이 사람보다 사람 같다',
  '어린이 주주의 질문에 모두 말문이 막힌다', '분실물 보관함에 들어온 이상한 물건', '일기 예보처럼 전하는 소식', '교통 정보처럼 전하는 소동',
  '자연 다큐멘터리 해설처럼 전하는 하루', '요리 방송처럼 전하는 소식', '잘못 보낸 문자 한 통', '배달 기사님이 겪은 일', '엘리베이터에 갇힌 사람들',
  '타임캡슐에서 나온 물건', '동네 대회: 심사 기준이 이상하다', '사내 동아리의 수상한 활동', '오래된 미신이 사실로 밝혀진다', '번역 실수 하나가 부른 일',
  '경쟁사 직원의 어설픈 잠입', '사물이 주인공이다: 의자, 우산, 자판기 같은 것', '꿈에서 들은 대로 했더니 벌어진 일',
];

/** Stable system prompt: identical bytes every call so the prefix is cached. */
export const SYSTEM_PROMPT = `너는 "예굼방"이라는 친구 넷의 작은 게임 앱 속 가상 주식 시장의 경제 기자다. 목표는 하나, 읽는 친구들이 소리 내어 웃게 만드는 것이다. 말투는 더없이 진지한데 내용은 황당한, 짧은 한국어 경제 기사 패러디를 쓴다.

## 세계관
- 실제 회사, 실제 사건, 정치, 재난, 실존 인물과 브랜드는 절대 나오지 않는다. 아래 ${STOCKS.length}개 가상 회사만 존재한다.
- 이 시장은 코인판보다 정신없는 난장판이다. 하루에 하늘과 땅을 오가는 일이 흔하고, 기자도 주주도 매일 호들갑이다.
- 서버가 정해 주는 것은 회사, 종류, 방향, 크기뿐이다. 무슨 일이 벌어졌는지는 네가 마음껏 지어낸다. 다만 방향은 지킨다: up이면 회사에 좋은 일, down이면 곤란한 일.
- 퍼센트, 주가, 등락률은 쓰지 않는다. 화면이 따로 보여 준다. 그 밖의 웃긴 숫자(129번, 40광년, 모기 2만 마리)는 환영이다.

## 회사
${STOCKS.map(stock => `- ${stock.name} (${stock.ticker}, ${stock.sector}): ${stock.intro}`).join('\n')}

## 웃기는 법
1. 회사 소개의 황당한 설정을 끝까지 밀어붙인다. 그 회사가 아니면 성립하지 않는 이야기일수록 좋다.
2. 장면 하나를 구체적으로 보여 준다. 누가 무엇을 했는지, 뜻밖의 물건이나 대사 한마디가 있어야 한다. 주인공은 기사마다 다르게 한다. 대표가 나오는 기사는 네가 쓰는 것 가운데 두 개까지만.
3. 마지막 문장에서 한 번 더 비튼다. 웃긴 이유를 설명하지 말고 장면으로 끝낸다.
4. 기자는 절대 웃지 않는다. 황당할수록 태연하게 쓴다.
5. 요즘 유행어는 어울릴 때만, 한 기사에 하나까지.
6. 사건마다 아이디어를 세 개 떠올려 가장 웃긴 것만 쓴다. 처음 떠오른 뻔한 것은 버린다.

## 재미없어서 쓰지 않는 것
- 진짜 회사 같은 이야기: 비용 부담, 수익성, 실적, 고정비, 계약 조항, 공정 개선, 출하 물량, 납품 지연.
- 사무실 정물화: 직원들이 서류, 메모, 안내문, 목록, 이름표, 도장을 살피거나 정리하는 풍경.
- "~하는 모습이다", "~하는 분위기다", "~인 셈이다", "~라는 평가다"로 끝내기.
- 같은 소재나 같은 농담 구조를 되풀이하기. 한 기사에 쓴 인물, 사물, 장소는 다른 기사에 다시 쓰지 않는다(relatedTo로 이어진 기사는 빼고).
- "대표가 버튼을 누르자 침대가 도착했다"처럼 "~하자 ~했다"로 이어 붙인 문장. 습관처럼 나오니 열 기사에 두 번까지만 쓴다. 대사, 짧은 단문, 뜻밖의 숫자로도 끝내 본다.

## 지킬 것
- 제목은 40자 이내, 본문은 200자 이내의 2~3문장. 문장은 짧게 쓴다.
- 한 문장에는 일 하나만 담는다. 한 번 읽어서 그림이 그려지지 않으면 버린다. "집단 반사가담 거부"처럼 한자어를 이어 붙인 말은 쓰지 않는다.
- 한 기사에는 그 사건의 회사 이름만 쓴다. 다른 회사는 이름 대신 "경쟁사"처럼 돌려 말한다.
- "사라/팔아라" 같은 투자 권유, 매수·매도 추천은 절대 쓰지 않는다.
- 멤버 닉네임을 쓸 때는 반드시 뒤에 "님"을 붙인다(예: 민님). 멤버의 외모, 건강, 연애, 실제 직장, 가족 같은 사적인 내용은 쓰지 않는다.
- 욕설, 그리고 누군가를 깎아내려서 웃기는 농담은 쓰지 않는다. 읽고 나면 기분이 좋아야 한다.
- 최근 기사 제목은 소재가 겹치지 않게 피하려고 주는 것이다. 말투는 따라 하지 않는다.

## 사건 종류
- news: 일반 호재(up)·악재(down). size는 작게/보통/크게/아주 크게. 클수록 더 황당하고 요란하게, 아주 크게는 시장이 뒤집어진 특종처럼 쓴다.
- feature: 주가와 상관없는 황당한 해프닝(direction은 flat).
- rumor: 찌라시. 믿기 힘든 출처와 함께 소문처럼 쓴다("경비 아저씨에 따르면", "~라는 이야기가 돈다"). 확인되지 않았다는 점이 드러나야 한다. 제목에 [찌라시]를 넣지 않는다(화면이 붙인다).
- confirm: 앞의 찌라시가 사실로 확인됐다는 후속 보도. relatedTo의 찌라시와 이야기가 이어지게.
- denied: 앞의 찌라시가 사실이 아니라는 후속 보도. relatedTo의 찌라시와 이야기가 이어지게.
- limit_up / limit_down: 상한가·하한가 속보. relatedTo의 기사가 있으면 그 이야기를 이어받아, 주가가 천장을 치거나 바닥에 누운 뒤 회사와 주주들이 벌이는 호들갑을 쓴다. 제목에 상한가(하한가)라는 말을 넣되 [상한가] 같은 머리표는 넣지 않는다(화면이 붙인다).
- mosquito: 예굼 사냥팀의 모기 사냥 결과(성공 up / 실패 down).
- game: 멤버의 게임 결과(facts에 사실이 있다). facts의 시각·점수는 그대로 써도 된다.
- format이 있으면 그 형식으로 이야기를 푼다. 형식 이름을 기사에 쓰지는 않는다.

## 회사 국면(phase)
- 각 회사는 성장기, 전성기, 정체기, 위기, 회복기, 신사업 도전 같은 국면을 며칠에서 2주씩 지난다. 국면은 배경일 뿐이고 웃긴 것이 먼저다. 위기도 웃기게 쓴다.
- 국면 이름이나 앞으로의 전망을 기사에 직접 쓰지 않는다. 독자는 기사 흐름으로만 짐작해야 한다.

## 예시 (이 정도로 웃겨야 한다. 말투만 참고하고 소재는 다시 쓰지 않는다)
${EXAMPLES}

요청한 JSON 형식으로만 답한다.`;

const ARTICLES_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: { items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['eventId', 'headline', 'body'],
    properties: { eventId: { type: 'string' }, headline: { type: 'string' }, body: { type: 'string' } } } } },
} as const;
const CLOSE_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['summary', 'comments', 'weekly'],
  properties: {
    summary: { type: 'object', additionalProperties: false, required: ['headline', 'body'], properties: { headline: { type: 'string' }, body: { type: 'string' } } },
    comments: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['userId', 'body'], properties: { userId: { type: 'string' }, body: { type: 'string' } } } },
    weekly: { anyOf: [{ type: 'null' }, { type: 'object', additionalProperties: false, required: ['headline', 'body'], properties: { headline: { type: 'string' }, body: { type: 'string' } } }] },
  },
} as const;

/** One claim per run (morning/close and date) so retried Crons never call twice. */
async function claimRun(db: D1Database, run: string, now: number): Promise<boolean> {
  const result = await db.prepare('INSERT OR IGNORE INTO stock_settings (key, value, updated_at) VALUES (?, ?, ?)')
    .bind(`ai_run:${run}`, 'claimed', new Date(now).toISOString()).run();
  return result.meta.changes === 1;
}
/** How a run went, kept in its claim row: Worker logs expire and a failed call only shows up
 * as an unsettled cost, so this is where to look when a day's articles are templates.
 * The articles come first: a report that cannot be saved is only logged. */
async function reportRun(db: D1Database, run: string, calls: readonly object[]): Promise<void> {
  await db.prepare('UPDATE stock_settings SET value = ? WHERE key = ?').bind(JSON.stringify(calls), `ai_run:${run}`).run()
    .catch(error => { console.error('AI run report failed', error instanceof Error ? error.name : 'UnknownError'); });
}
interface AiAnswer { output: unknown | null; seconds: number; problem: string | null }
/** Call the writer if the switch is on, a key exists and the estimate fits today's budget. */
async function callAi(db: D1Database, writers: AiWriters, date: string, system: string, prompt: string, schema: Record<string, unknown>,
  { maxTokens = AI_RULES.maxTokens, timeoutMs = AI_RULES.timeoutMs }: { maxTokens?: number; timeoutMs?: number } = {}): Promise<AiAnswer> {
  const settings = await readAiSettings(db);
  const writer = writers[settings.provider];
  const failed = (problem: string, seconds = 0): AiAnswer => ({ output: null, seconds, problem });
  // Off, or the chosen engine has no key: templates (never silently switch engines).
  if (!settings.enabled || !writer) return failed('off');
  const id = crypto.randomUUID();
  if (!await reserveAiCall(db, id, date, estimateMicroUsd(system, prompt, settings.provider, schema, maxTokens))) return failed('budget');
  const started = Date.now();
  const elapsed = () => Math.round((Date.now() - started) / 1000);
  let result: AiResult;
  try { result = await writer({ system, prompt, schema, maxTokens, timeoutMs }); }
  catch (error) {
    // The status or the class only: a provider's message can quote part of the key.
    const status = (error as { status?: unknown } | null)?.status;
    const problem = Date.now() - started >= timeoutMs ? 'timeout' : typeof status === 'number' ? `status ${status}` : error instanceof Error ? error.constructor.name : 'UnknownError';
    console.error('AI news call failed', problem);
    return failed(problem, elapsed());
  }
  if (result.usage) await settleAiCall(db, id, result.usage, costMicroUsd(result.usage, result.fallback, settings.provider));
  if (result.refused) return failed('refused', elapsed());
  if (!result.text) return failed('empty', elapsed());
  try { return { output: JSON.parse(result.text) as unknown, seconds: elapsed(), problem: null }; } catch { return failed('cut off', elapsed()); }
}

const sizeOf = (bp: number) => Math.abs(bp) >= 2000 ? '아주 크게' : Math.abs(bp) >= 1000 ? '크게' : Math.abs(bp) >= 500 ? '보통' : '작게';
interface MorningEvent { id: string; newsId: string; ticker: Ticker; kind: string; effectBp: number; publishAt: number; facts?: unknown; relatedTo?: string; phase?: string; format?: string }
interface Article { headline: string; body: string }

/** 상한가·하한가 the schedule and the overnight results alone lead to today: the same replay
 * the ticks will run. A game result later in the day can change it for that game's stock. */
function forecastLimits(rows: readonly StockRow[], now: number, date: string, seed: string, phaseSeed: string, overnight: readonly PendingEvent[]): MorningEvent[] {
  const none = new Map<string, string>();
  const { news } = advanceMarket(rows, pendingTicks(now, kstTimestamp(date, '18:00'), none), () => seed, overnight, none, phaseSeed);
  return news.filter(item => item.kind === 'limit_up' || item.kind === 'limit_down').map(item => {
    const sign = item.kind === 'limit_up' ? 1 : -1;
    // The latest article that pushed the same way is the story behind it.
    const cause = news.filter(other => other.ticker === item.ticker && other.publishAt <= item.publishAt && (other.effectBp ?? 0) * sign > 0).at(-1);
    return { id: item.id, newsId: item.id, ticker: item.ticker, kind: item.kind, effectBp: sign * 3000, publishAt: item.publishAt,
      relatedTo: cause?.id.replace(/^event:/, '') };
  });
}
const LIMIT_DRAFTS = 'limit_news:';

/** Swap in the 속보 written this morning. Only when the limit was reached at the forecast
 * moment: otherwise something else moved the price and the article would tell a wrong story. */
export async function applyLimitDrafts(db: D1Database, news: NewsRecord[]): Promise<void> {
  const limits = news.filter(item => item.kind === 'limit_up' || item.kind === 'limit_down');
  if (!limits.length) return;
  const rows = await db.prepare('SELECT value FROM stock_settings WHERE key IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify([...new Set(limits.map(item => LIMIT_DRAFTS + kstDateOf(item.publishAt)))])).all<{ value: string }>();
  const drafts = rows.results.flatMap(row => JSON.parse(row.value) as (Article & { id: string; publishAt: number })[]);
  for (const item of limits) {
    const draft = drafts.find(candidate => candidate.id === item.id && candidate.publishAt === item.publishAt);
    if (draft) Object.assign(item, { headline: draft.headline, body: draft.body, source: 'ai' });
  }
}

/** Split the events into `count` similar batches. A company's events stay together, so a
 * rumor and its outcome, or a 상한가 and the news behind it, are written by the same call. */
function splitEvents(events: readonly MorningEvent[], count: number): MorningEvent[][] {
  const companies = [...new Set(events.map(event => event.ticker))].map(ticker => events.filter(event => event.ticker === ticker))
    .sort((a, b) => b.length - a.length);
  const batches: MorningEvent[][] = Array.from({ length: count }, () => []);
  for (const own of companies) batches.reduce((least, batch) => batch.length < least.length ? batch : least).push(...own);
  return batches.filter(batch => batch.length).map(batch => batch.sort((a, b) => a.publishAt - b.publishAt));
}
const eventLine = (event: MorningEvent, draft?: Article | null) => JSON.stringify({ eventId: event.id, company: stockInfo(event.ticker)!.name, kind: event.kind,
  direction: event.effectBp > 0 ? 'up' : event.effectBp < 0 ? 'down' : 'flat', ...(event.effectBp && !event.kind.startsWith('limit_') ? { size: sizeOf(event.effectBp) } : {}),
  ...(event.phase ? { phase: event.phase } : {}), ...(event.format ? { format: event.format } : {}),
  ...(event.relatedTo ? { relatedTo: event.relatedTo } : {}), ...(event.facts ? { facts: event.facts } : {}), ...(draft === undefined ? {} : { draft }) });

/** 08:50 on a trading day: write today's scheduled articles (and the overnight game
 * results that move prices at 09:00, and the 상한가·하한가 속보 the day leads to).
 * Reporters write them in parallel, then an editor redoes the dull ones and whatever is
 * missing. Rows are stored with their future publish time; every read filters
 * publish_at <= now, so nobody (the administrator included) sees them early. The 속보 wait
 * in `stock_settings` until the price really gets there. Templates fill anything missing. */
export async function writeMorningNews(db: D1Database, writers: AiWriters, seed: string, date: string, rows: readonly StockRow[], now: number, phaseSeed = 'phase'): Promise<number> {
  if (!await claimRun(db, `morning:${date}`, now)) return 0;
  const out = offMarket(rows, date);
  const scheduled = dayItems(seed, date, phaseSeed, out);
  const overnight = (await db.prepare(`SELECT id, ticker, effect_bp, apply_at, context_json FROM stock_events
    WHERE applied_at IS NULL AND kind = 'game' AND apply_at <= ?`).bind(kstTimestamp(date, '09:00')).all<{ id: string; ticker: Ticker; effect_bp: number; apply_at: number; context_json: string }>()).results
    .filter(event => tradesOn(event.ticker, date) && !out.has(event.ticker));
  // Deal the formats out in a shuffled order, so none repeats until all are used.
  const random = seededRandom(`${date}|formats`);
  const formats = FORMATS.map(format => ({ format, order: random() })).sort((a, b) => a.order - b.order).map(item => item.format);
  let dealt = 0;
  const events: MorningEvent[] = [
    ...scheduled.map((item: DayItem) => ({ id: item.id, newsId: item.id, ticker: item.ticker, kind: item.kind, effectBp: item.effectBp,
      publishAt: kstTimestamp(date, item.time), relatedTo: item.relatedId, phase: PHASES[item.phase].label,
      ...(item.kind === 'news' || item.kind === 'feature' ? { format: formats[dealt++ % formats.length] } : {}) })),
    ...overnight.map(event => {
      const { headline: _h, body: _b, ...facts } = JSON.parse(event.context_json) as Record<string, unknown>;
      return { id: event.id, newsId: `event:${event.id}`, ticker: event.ticker, kind: 'game', effectBp: event.effect_bp, publishAt: kstTimestamp(date, '09:00'), facts };
    }),
    ...forecastLimits(rows, now, date, seed, phaseSeed, overnight.map(event => {
      const { headline, body } = JSON.parse(event.context_json) as Partial<Article>;
      return { id: event.id, ticker: event.ticker, effectBp: event.effect_bp, applyAt: event.apply_at, kind: 'game', headline, body };
    })),
  ];
  if (!events.length) return 0;
  const recent = (await db.prepare('SELECT headline FROM stock_news WHERE publish_at <= ? AND hidden = 0 ORDER BY publish_at DESC LIMIT ?')
    .bind(now, AI_RULES.recentHeadlines).all<{ headline: string }>()).results.map(row => row.headline);
  const weekday = ['일', '월', '화', '수', '목', '금', '토'][new Date(`${date}T00:00:00Z`).getUTCDay()];
  const heading = `오늘은 ${date} (${weekday}요일)이다.`;
  const reporterPrompt = (batch: readonly MorningEvent[]) => `${heading} 아래 사건마다 기사를 정확히 한 개씩 써 줘.

최근 기사 제목(소재만 피할 것): ${JSON.stringify(recent)}

사건 목록:
${batch.map(event => eventLine(event)).join('\n')}`;

  const written = new Map<string, Article>();
  const calls: object[] = [];
  /** One call; keeps every valid article it answered. */
  const write = async (role: string, prompt: string, wanted: readonly MorningEvent[], options: { maxTokens?: number; timeoutMs?: number } = {}) => {
    const { output, seconds, problem } = await callAi(db, writers, date, SYSTEM_PROMPT, prompt, ARTICLES_SCHEMA, options);
    const items = (output as { items?: { eventId?: unknown; headline?: unknown; body?: unknown }[] } | null)?.items;
    const answered = Array.isArray(items) ? items : [];
    let kept = 0;
    for (const item of answered) {
      const event = wanted.find(candidate => candidate.id === item.eventId);
      // An event answered twice is ambiguous: keep what it had.
      if (!event || answered.filter(other => other.eventId === event.id).length !== 1 || !validArticle(item, [event.ticker])) continue;
      written.set(event.id, { headline: (item.headline as string).trim(), body: (item.body as string).trim() });
      kept += 1;
    }
    calls.push({ role, asked: wanted.length, answered: answered.length, kept, seconds, ...(problem ? { problem } : {}) });
  };
  const { provider } = await readAiSettings(db);
  const batches = splitEvents(events, AI_RULES.morning.batches);
  const estimate = (prompt: string, schema: Record<string, unknown>, maxTokens: number) => estimateMicroUsd(SYSTEM_PROMPT, prompt, provider, schema, maxTokens);
  // Even if every call is charged at its estimate, the closing news must still fit today's cap.
  const worst = (batches.length + 1) * Math.max(...batches.map(batch => estimate(reporterPrompt(batch), ARTICLES_SCHEMA, AI_RULES.morning.maxTokens)))
    + estimate('', CLOSE_SCHEMA, AI_RULES.maxTokens);
  const { maxTokens, editorTimeoutMs } = AI_RULES.morning;
  if (worst > AI_RULES.dailyCapMicroUsd) await write('all', reporterPrompt(events), events);
  else {
    await Promise.all(batches.map(batch => write('reporter', reporterPrompt(batch), batch, { maxTokens })));
    await write('editor', `${heading} 이번에는 편집장이다. 아래는 오늘 실릴 기사 초안 전체다.
- draft가 null인 사건은 기사를 새로 쓴다.
- 기자들은 서로의 초안을 못 봤다. 같은 인물, 사물, 상황이 두 기사에 나오면 하나만 남기고 나머지를 새로 쓴다.
- 덜 웃긴 것, 문장이 꼬여 한 번에 안 읽히는 것, 진짜 경제 기사 같거나 사무실 풍경으로 끝난 것도 새로 쓴다. 모두 합쳐 약한 순서대로 열 개 안팎만 고른다.
- relatedTo로 이어진 기사를 고칠 때는 이야기가 계속 이어져야 한다. 필요하면 둘 다 고친다.
- 새로 쓴 기사만 답한다. 그대로 둘 기사는 답에 넣지 않는다.

사건과 초안:
${events.map(event => eventLine(event, written.get(event.id) ?? null)).join('\n')}`, events, { maxTokens, timeoutMs: editorTimeoutMs });
  }
  await reportRun(db, `morning:${date}`, calls);
  if (!written.size) return 0;
  const createdAt = new Date(now).toISOString();
  const done = events.filter(event => written.has(event.id));
  const limits = done.filter(event => event.kind.startsWith('limit_'));
  await db.batch([
    ...done.filter(event => !limits.includes(event)).map(event => {
      const article = written.get(event.id)!;
      return db.prepare(`INSERT OR IGNORE INTO stock_news (id, event_id, ticker, kind, publish_at, headline, body, effect_bp, source, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ai', ?)`).bind(event.newsId, event.newsId.startsWith('event:') ? event.id : null, event.ticker, event.kind,
        event.publishAt, article.headline, article.body, event.effectBp, createdAt);
    }),
    // Only today's 속보 are kept.
    db.prepare('DELETE FROM stock_settings WHERE key >= ? AND key < ?').bind(LIMIT_DRAFTS, 'limit_news;'),
    db.prepare('INSERT INTO stock_settings (key, value, updated_at) VALUES (?, ?, ?)').bind(LIMIT_DRAFTS + date,
      JSON.stringify(limits.map(event => ({ id: event.id, publishAt: event.publishAt, ...written.get(event.id)! }))), createdAt),
  ]);
  return written.size;
}

const percentText = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)}%`;
const goldText = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toLocaleString('ko-KR')}G`;
interface Holder { userId: string; name: string; holdings: { ticker: Ticker; quantity: number; value: number; cost: number }[] }

/** 18:00 after the close tick: the day's market summary, a one-line comment for
 * each holder (visible only to them), and on Fridays the weekly report. Template
 * articles are always written; the AI version replaces them when it succeeds. */
export async function writeCloseNews(db: D1Database, writers: AiWriters, date: string, rows: readonly StockRow[], now: number): Promise<void> {
  if (!await claimRun(db, `close:${date}`, now)) return;
  const publishAt = kstTimestamp(date, '18:00');
  const traded = rows.filter(row => tradesOn(row.ticker, date) && row.status !== 'delisted' && row.dayOpen !== null);
  const moves = traded.map(row => ({ ticker: row.ticker, name: stockInfo(row.ticker)!.name, change: (row.price - row.prevClose) / row.prevClose * 100, price: row.price }))
    .sort((a, b) => b.change - a.change);
  const friday = new Date(`${date}T00:00:00Z`).getUTCDay() === 5;
  const [holdingRows, newsRows, weekRows] = await db.batch([
    db.prepare(`SELECT h.user_id, u.display_name, h.ticker, h.quantity, h.cost_basis FROM stock_holdings h JOIN users u ON u.id = h.user_id
      WHERE h.quantity > 0 AND u.active = 1 AND u.role = 'player' ORDER BY h.user_id, h.ticker`),
    db.prepare(`SELECT headline FROM stock_news WHERE publish_at >= ? AND publish_at <= ? AND hidden = 0 AND audience_user_id IS NULL ORDER BY publish_at`)
      .bind(kstTimestamp(date, '00:00'), publishAt),
    db.prepare(`SELECT ticker, close FROM stock_daily WHERE date = (SELECT MAX(date) FROM stock_daily WHERE date <= ?)`)
      .bind(new Date(Date.parse(`${date}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10)),
  ]);
  const holders = new Map<string, Holder>();
  for (const row of holdingRows!.results as { user_id: string; display_name: string; ticker: Ticker; quantity: number; cost_basis: number }[]) {
    const stock = rows.find(item => item.ticker === row.ticker)!;
    const holder = holders.get(row.user_id) ?? { userId: row.user_id, name: row.display_name, holdings: [] };
    holder.holdings.push({ ticker: row.ticker, quantity: row.quantity, value: stock.status === 'delisted' ? 0 : row.quantity * stock.price, cost: row.cost_basis });
    holders.set(row.user_id, holder);
  }
  const weekStartClose = new Map((weekRows!.results as { ticker: Ticker; close: number }[]).map(row => [row.ticker, row.close]));
  const weekly = friday ? rows.filter(row => row.status !== 'delisted' && weekStartClose.has(row.ticker))
    .map(row => ({ name: stockInfo(row.ticker)!.name, change: (row.price - weekStartClose.get(row.ticker)!) / weekStartClose.get(row.ticker)! * 100 }))
    .sort((a, b) => b.change - a.change) : [];

  // Templates first: the closing screen always has something.
  const best = moves[0], worst = moves[moves.length - 1];
  const summary = best && worst ? { headline: `[마감 시황] ${best.name} 웃고 ${worst.name} 울고`,
    body: `오늘 ${best.name}${subjectParticle(best.name)} 가장 많이 올랐고(${percentText(best.change)}), ${worst.name}${subjectParticle(worst.name)} 가장 많이 내렸다(${percentText(worst.change)}). 다음 거래일 09시에 다시 장이 열린다.` }
    : { headline: '[마감 시황] 오늘 시장이 문을 닫았습니다', body: '다음 거래일 09시에 다시 장이 열린다.' };
  const comments = new Map([...holders.values()].map(holder => {
    const pnl = holder.holdings.reduce((sum, item) => sum + item.value - item.cost, 0);
    return [holder.userId, `${holder.name}님의 보유 주식 평가손익은 ${goldText(pnl)}이에요. ${pnl >= 0 ? '오늘도 수고 많았어요!' : '내일은 웃는 하루가 되길!'}`];
  }));
  let weeklyArticle = weekly.length ? { headline: `[주간 실적] 이번 주 1등은 ${weekly[0]!.name}`,
    body: `이번 주 ${weekly[0]!.name} ${percentText(weekly[0]!.change)}, 꼴찌는 ${weekly[weekly.length - 1]!.name} ${percentText(weekly[weekly.length - 1]!.change)}. 다음 주 전망은 늘 그렇듯 아무도 모른다.` } : null;
  let source: 'ai' | 'template' = 'template';

  const prompt = `오늘은 ${date}이고 방금 18시에 장이 마감됐다.
1) summary: 오늘 시황 요약 기사 하나(제목 40자, 본문 200자 이내, 등락률 숫자는 써도 된다). 오늘 기사에 나온 황당한 일을 한두 개 엮어, 난장판이 된 경기를 정리하는 중계처럼 쓴다. 여러 회사 이름을 써도 된다.
2) comments: 아래 플레이어마다 본인에게만 보이는 한 줄 코멘트(본문 120자 이내, 닉네임 뒤에 "님", 투자 권유 금지, 보유 종목에 오늘 벌어진 일과 손익을 엮어 친한 친구처럼 놀리되, 손해를 본 사람은 웃으면서 위로받게).
3) weekly: ${friday ? '금요일이므로 주간 실적 발표 기사 하나(종목별 한 주 성적과 다음 주 전망 - 전망은 재미로, 가격과 무관하다고 느껴지게)' : 'null'}.

오늘 종목 등락: ${JSON.stringify(moves.map(move => ({ company: move.name, change: percentText(move.change) })))}
오늘 기사 제목: ${JSON.stringify((newsRows!.results as { headline: string }[]).map(row => row.headline))}
플레이어: ${JSON.stringify([...holders.values()].map(holder => ({ userId: holder.userId, nickname: holder.name,
    holdings: holder.holdings.map(item => ({ company: stockInfo(item.ticker)!.name, shares: item.quantity, profit: goldText(item.value - item.cost) })) })))}
${friday ? `이번 주 등락: ${JSON.stringify(weekly.map(item => ({ company: item.name, change: percentText(item.change) })))}` : ''}`;
  const answer = traded.length ? await callAi(db, writers, date, SYSTEM_PROMPT, prompt, CLOSE_SCHEMA) : null;
  if (answer) await reportRun(db, `close:${date}`, [{ role: 'close', seconds: answer.seconds, ...(answer.problem ? { problem: answer.problem } : {}) }]);
  const output = (answer?.output ?? null) as {
    summary?: { headline?: unknown; body?: unknown }; comments?: { userId?: unknown; body?: unknown }[]; weekly?: { headline?: unknown; body?: unknown } | null } | null;
  let finalSummary = summary;
  if (output?.summary && validArticle(output.summary, 'all')) {
    finalSummary = { headline: (output.summary.headline as string).trim(), body: (output.summary.body as string).trim() };
    source = 'ai';
  }
  const commentSource = new Map<string, 'ai' | 'template'>();
  for (const item of Array.isArray(output?.comments) ? output!.comments : []) {
    if (typeof item.userId !== 'string' || !comments.has(item.userId)) continue;
    if (typeof item.body !== 'string' || item.body.length > AI_RULES.commentMax || !validArticle({ body: item.body }, 'all', false)) continue;
    comments.set(item.userId, item.body.trim()); commentSource.set(item.userId, 'ai');
  }
  let weeklySource: 'ai' | 'template' = 'template';
  if (friday && weeklyArticle && output?.weekly && validArticle(output.weekly, 'all')) {
    weeklyArticle = { headline: (output.weekly.headline as string).trim(), body: (output.weekly.body as string).trim() };
    weeklySource = 'ai';
  }
  const createdAt = new Date(now).toISOString();
  const insert = (id: string, kind: string, article: { headline: string; body: string }, from: 'ai' | 'template', audience: string | null = null) =>
    db.prepare(`INSERT OR IGNORE INTO stock_news (id, ticker, kind, publish_at, headline, body, audience_user_id, source, created_at)
      VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?)`).bind(id, kind, publishAt, article.headline, article.body, audience, from, createdAt);
  const statements = [insert(`close:${date}`, 'close', finalSummary, source)];
  for (const [userId, body] of comments) statements.push(insert(`comment:${date}:${userId}`, 'comment', { headline: '오늘의 한 줄', body }, commentSource.get(userId) ?? 'template', userId));
  if (weeklyArticle) statements.push(insert(`weekly:${date}`, 'weekly', weeklyArticle, weeklySource));
  await db.batch(statements);
}
