import { AI_RULES, BINGO_RULES } from '../shared/balance';
import { openaiBingoWords } from '../worker/bingo-ai';
import { readFile, readdir, rm } from 'node:fs/promises';
import type { Miniflare } from 'miniflare';
import { createLocalD1 } from '../scripts/local-d1.mjs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addTradingDays, kstDateOf, kstTimestamp, tickTimes } from '../shared/market-calendar';
import { dayItems, NEWS_SLOTS, type NewsRecord } from '../shared/stock-market';
import { postsRoute } from '../worker/posts';
import { addMarketHoliday, advanceStocks, daySeeds, removeMarketHoliday, runStockCron, setStockNewsHidden } from '../worker/stocks';
import { reserveAiCall, settleAiCall } from '../worker/ai-budget';
import { applyLimitDrafts, costMicroUsd, estimateMicroUsd, FORMATS, readAiStatus, saveAiSettings, SYSTEM_PROMPT, validArticle, writeCloseNews, writeMorningNews, type AiResult, type AiWriter } from '../worker/stock-ai';

const admin = { id: 'admin', sessionHash: 'admin-unit-session' };
const SECRET = 'test-only-stock-seed-secret-2026';
const kst = (date: string, time: string) => kstTimestamp(date, time);
type Database = Awaited<ReturnType<Miniflare['getD1Database']>>;
let migration = '';
let worker: Miniflare;
let db: D1Database;
let persist = '';

async function applyMigration(database: Database, sql: string) {
  let statement = '';
  for (const sourceLine of sql.split('\n')) {
    const line = sourceLine.trim();
    if (!line || line.startsWith('--')) continue;
    statement += `${line}\n`;
    const trigger = /^CREATE TRIGGER\b/i.test(statement);
    if (line.endsWith(';') && (!trigger || /\bEND;$/i.test(line))) { await database.prepare(statement).run(); statement = ''; }
  }
}
beforeAll(async () => {
  const files = (await readdir(new URL('../migrations/', import.meta.url))).filter(file => file.endsWith('.sql')).sort();
  migration = (await Promise.all(files.map(file => readFile(new URL(`../migrations/${file}`, import.meta.url), 'utf8')))).join('\n');
});
beforeEach(async () => {
  persist = `.test-build/stock-ai-${crypto.randomUUID()}`;
  worker = createLocalD1({ persistence: persist });
  const database = await worker.getD1Database('DB');
  await applyMigration(database, migration);
  for (const [id, role] of [['min', 'player'], ['siwon', 'player'], ['admin', 'admin']]) {
    await database.prepare("INSERT INTO users (id, username, display_name, password_hash, role) VALUES (?, ?, ?, 'x', ?)").bind(id, id, id === 'min' ? '민' : id, role).run();
  }
  await database.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, 0)').bind(admin.sessionHash, admin.id, Date.now() + 86400000).run();
  await database.prepare('UPDATE stock_state SET last_tick_at = ?').bind(kst('2026-11-05', '18:00')).run();
  db = database as unknown as D1Database;
});
afterEach(async () => { await worker.dispose(); await rm(persist, { recursive: true, force: true }); });

const usage = { input: 3000, output: 2000, cacheWrite: 0, cacheRead: 2500 };
function fake(respond: (prompt: string) => Partial<AiResult> | Error): AiWriter & { calls: string[] } {
  const calls: string[] = [];
  const writer = (async ({ prompt }: { prompt: string }) => {
    calls.push(prompt);
    const result = respond(prompt);
    if (result instanceof Error) throw result;
    return { text: null, refused: false, fallback: false, usage, ...result };
  }) as unknown as AiWriter & { calls: string[] };
  writer.calls = calls;
  return writer;
}
const date = '2026-11-06'; // Friday
const morning = kst(date, '08:50');
const eventIds = (prompt: string) => [...prompt.matchAll(/"eventId":"([^"]+)"/g)].map(match => match[1]!);
const isLimit = (id: string) => id.startsWith('x-limit_');
const rows = async () => (await advanceStocks(db, SECRET, morning)).rows;
const phase = async () => (await daySeeds(SECRET, ['phase'])).get('phase')!; // what the Cron passes on, as the ticks use it
const seed = async () => (await daySeeds(SECRET, [date])).get(date)!;
const aiNews = async () => (await db.prepare("SELECT id, publish_at, source, headline FROM stock_news WHERE source = 'ai' ORDER BY id").all<{ id: string; publish_at: number; source: string; headline: string }>()).results;

describe('shared stock / bingo budget', () => {
  it.each([false, true])('aborts a stalled bingo response after headers, usage reported: %s', async reported => {
    const deadline = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
    const content = JSON.stringify({ words: Array.from({ length: BINGO_RULES.words }, (_, i) => `단어${i}`) });
    const chunk = { choices: [{ delta: { content } }], usage: reported ? { prompt_tokens: 20, completion_tokens: 70 } : undefined };
    let aborted = false;
    // A valid-looking answer arrives, but the SSE stream never finishes.
    const send = vi.fn(async (_url: string, init: RequestInit) => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(chunk)}\n\n`));
        init.signal?.addEventListener('abort', () => { aborted = true; controller.error(init.signal?.reason); });
      },
    }), { headers: { 'Content-Type': 'text/event-stream' } }));
    vi.stubGlobal('fetch', send);
    try {
      const make = openaiBingoWords(db, 'test-key', date);
      // Fire the deadline only once the SDK is reading the response body.
      expect(await make('주제', BINGO_RULES.words, () => deadline.abort(), 'bingo:stream')).toBeNull();
      expect(timeout).toHaveBeenCalledWith(BINGO_RULES.ai.timeoutMs);
      expect(send).toHaveBeenCalledTimes(1);
      expect(aborted).toBe(true);
    } finally {
      timeout.mockRestore();
      vi.unstubAllGlobals();
    }
    const receipt = await db.prepare("SELECT estimate, actual FROM ai_reservations WHERE id = 'bingo:stream'").first<{ estimate: number; actual: number | null }>();
    const bill = costMicroUsd({ input: 20, output: 70, cacheWrite: 0, cacheRead: 0 }, false, 'openai');
    expect(receipt?.actual).toBe(reported ? bill : null);
    expect(await db.prepare('SELECT calls, input_tokens, output_tokens, cost_micro_usd FROM ai_usage WHERE date = ?').bind(date).first())
      .toEqual({ calls: 1, input_tokens: reported ? 20 : 0, output_tokens: reported ? 70 : 0, cost_micro_usd: reported ? bill : receipt!.estimate });
  });
});

describe('AI morning news', () => {
  it('writes every scheduled article ahead of time, hidden until its tick, and the tick keeps the AI text; 상한가·하한가 texts wait outside the news', async () => {
    const writer = fake(prompt => ({ text: JSON.stringify({ items: eventIds(prompt).map((eventId, n) => ({ eventId, headline: `AI 기사 ${n}`, body: '짧은 본문이다.' })) }) }));
    const stocks = await rows();
    const written = await writeMorningNews(db, { openai: writer }, await seed(), date, stocks, morning, await phase());
    const items = dayItems(await seed(), date, await phase());
    // Three reporters share the events (a company's stay together), then the editor sees everything.
    expect(writer.calls).toHaveLength(4);
    const asked = writer.calls.map(eventIds);
    const all = [...asked[3]!].sort();
    expect(asked.slice(0, 3).flat().sort()).toEqual(all);
    const limits = all.filter(isLimit);
    expect(limits.length).toBeGreaterThan(0);
    expect(all.filter(id => !isLimit(id))).toEqual(items.map(item => item.id).sort());
    expect(written).toBe(all.length);
    const companies = writer.calls.slice(0, 3).map(prompt => new Set([...prompt.matchAll(/"company":"([^"]+)"/g)].map(match => match[1]!)));
    expect(new Set(companies.flatMap(set => [...set])).size).toBe(companies.reduce((sum, set) => sum + set.size, 0));
    expect(writer.calls[3]).toContain('편집장');
    expect(writer.calls[3]).toContain('"draft":{"headline":"AI 기사 0"');
    for (const prompt of writer.calls) expect(prompt).not.toMatch(/\d+(\.\d+)?%/); // no exact percentages in the request
    const rowsBefore = await aiNews();
    expect(rowsBefore.map(row => row.id).sort()).toEqual(items.map(item => item.id).sort());
    for (const item of items) expect(rowsBefore.find(row => row.id === item.id)!.publish_at).toBe(kst(date, item.time));
    // Visible to nobody before publication: every read filters publish_at <= now.
    expect(rowsBefore.every(row => row.publish_at > morning)).toBe(true);
    // Run the day: the ticks publish the same rows (no duplicates, AI text kept).
    for (let at = kst(date, '09:00'); at <= kst(date, '18:00'); at += 6 * 3_600_000) await advanceStocks(db, SECRET, at);
    await advanceStocks(db, SECRET, kst(date, '18:00'));
    const ids = items.map(item => item.id);
    const published = (await db.prepare(`SELECT id, source FROM stock_news WHERE id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(ids)).all<{ id: string; source: string }>()).results;
    expect(published).toHaveLength(ids.length);
    expect(published.every(row => row.source === 'ai')).toBe(true);
    // The forecast limits really happened, with the text prepared for them.
    const touched = (await db.prepare("SELECT id, source, headline FROM stock_news WHERE kind IN ('limit_up', 'limit_down') ORDER BY id").all<{ id: string; source: string; headline: string }>()).results;
    expect(touched.map(row => row.id)).toEqual(limits);
    expect(touched.every(row => row.source === 'ai' && row.headline.startsWith('AI 기사'))).toBe(true);
    // The same morning never calls twice.
    await writeMorningNews(db, { openai: writer }, await seed(), date, stocks, morning);
    expect(writer.calls).toHaveLength(4);
    const status = await readAiStatus(db, date, { anthropic: false, openai: true });
    expect(status).toMatchObject({ provider: 'openai', keyConfigured: true, today: { calls: 4, costMicroUsd: 4 * costMicroUsd(usage, false, 'openai') } });
  });

  it('lets the editor replace drafts and fill gaps, but a bad rewrite keeps the draft', async () => {
    const answer = (items: object[]) => ({ text: JSON.stringify({ items }) });
    let missing = '', rewritten = '', spoiled = '';
    const writer = fake(prompt => {
      const ids = eventIds(prompt);
      if (!prompt.includes('편집장')) {
        // The first reporter skips an event, as when an article fails validation.
        const skipped = missing ? [] : [missing = ids[0]!];
        return answer(ids.filter(id => !skipped.includes(id)).map(eventId => ({ eventId, headline: '초안', body: '초안이다.' })));
      }
      [rewritten, spoiled] = ids.filter(id => id !== missing && !isLimit(id)) as [string, string];
      expect(prompt).toContain('"draft":null');
      return answer([{ eventId: missing, headline: '편집장이 채움', body: '본문.' }, { eventId: rewritten, headline: '편집장이 고침', body: '본문.' },
        { eventId: spoiled, headline: '지금 사세요', body: '본문.' }]);
    });
    await writeMorningNews(db, { openai: writer }, await seed(), date, await rows(), morning);
    const headline = new Map((await aiNews()).map(row => [row.id, row.headline]));
    expect([missing, rewritten, spoiled].map(id => headline.get(id))).toEqual(['편집장이 채움', '편집장이 고침', '초안']);
  });

  it('does not prewrite Friday news before the previous close has caught up', async () => {
    // A two-day outage leaves Thursday's delisting beyond the first 80 steps.
    await db.prepare('UPDATE stock_state SET last_tick_at = ?').bind(kst('2026-11-03', '18:00')).run();
    await db.prepare("UPDATE stock_state SET price = 100, prev_close = 100 WHERE ticker = 'EEVA'").run();
    const writer = fake(prompt => ({ text: JSON.stringify({ items: eventIds(prompt).map(eventId => ({ eventId, headline: 'AI 기사', body: '본문.' })) }) }));
    await runStockCron(db, SECRET, { openai: writer }, morning);
    expect(await db.prepare("SELECT status FROM stock_state WHERE ticker = 'EEVA'").first('status')).toBe('warning');
    expect(writer.calls).toHaveLength(0);
    expect(await aiNews()).toHaveLength(0);

    // The normal ticks can now finish Thursday and publish Friday's templates.
    await advanceStocks(db, SECRET, kst(date, '09:00'));
    expect(await db.prepare("SELECT delisted_on FROM stock_state WHERE ticker = 'EEVA'").first('delisted_on')).toBe('2026-11-05');
    await advanceStocks(db, SECRET, kst(date, '18:00'));
    const published = (await db.prepare("SELECT ticker, source FROM stock_news WHERE id LIKE ?")
      .bind(`%:${date}:s%`).all<{ ticker: string; source: string }>()).results;
    expect(published).toHaveLength(NEWS_SLOTS.length);
    expect(published.every(item => item.ticker !== 'EEVA' && item.source === 'template')).toBe(true);
  });

  it('fills every slot from the listed companies, tells no two articles in the same format, and the ticks publish the same set', async () => {
    await db.prepare("UPDATE stock_state SET status = 'delisted', delisted_on = '2026-11-05', relist_on = '2026-11-19' WHERE ticker IN ('YKHX', 'MDRG')").run();
    const writer = fake(prompt => ({ text: JSON.stringify({ items: eventIds(prompt).map(eventId => ({ eventId, headline: 'AI 기사', body: '본문.' })) }) }));
    await runStockCron(db, SECRET, { openai: writer }, morning);
    expect(writer.calls[3]).not.toMatch(/"company":"(YK하이커스|민두래곤)"/);
    const slots = (id: string) => id.split(':s')[1];
    expect(new Set((await aiNews()).map(row => slots(row.id))).size).toBe(NEWS_SLOTS.length);
    const formats = [...writer.calls[3]!.matchAll(/"format":"([^"]+)"/g)].map(match => match[1]!);
    expect(FORMATS.length).toBeGreaterThanOrEqual(NEWS_SLOTS.length);
    expect(new Set(formats).size).toBe(formats.length);
    await advanceStocks(db, SECRET, kst(date, '18:00'));
    const day = (await db.prepare("SELECT source FROM stock_news WHERE id LIKE ? ").bind(`%:${date}:s%`).all<{ source: string }>()).results;
    expect(day.map(row => row.source)).toEqual(Array(NEWS_SLOTS.length).fill('ai'));
  });

  it('gives the editor longer, and keeps why a call failed without the provider message', async () => {
    const limits: number[] = [];
    const writer: AiWriter = async ({ prompt, timeoutMs }) => {
      limits.push(timeoutMs);
      if (prompt.includes('편집장')) throw Object.assign(new Error('Incorrect API key provided: sk-secret'), { status: 401 });
      const text = limits.length === 1 ? '{"items": [' : limits.length === 2 ? null
        : JSON.stringify({ items: eventIds(prompt).map(eventId => ({ eventId, headline: '초안', body: '본문.' })) });
      return { text, refused: false, fallback: false, usage };
    };
    await writeMorningNews(db, { openai: writer }, await seed(), date, await rows(), morning);
    expect(limits).toEqual([AI_RULES.timeoutMs, AI_RULES.timeoutMs, AI_RULES.timeoutMs, AI_RULES.morning.editorTimeoutMs]);
    const value = (await db.prepare('SELECT value FROM stock_settings WHERE key = ?').bind(`ai_run:morning:${date}`).first<string>('value'))!;
    expect(value).not.toContain('sk-');
    const calls = JSON.parse(value) as { role: string; asked: number; kept: number; problem?: string }[];
    const reporters = calls.filter(call => call.role === 'reporter');
    expect(reporters.map(call => call.problem ?? 'ok').sort()).toEqual(['cut off', 'empty', 'ok']);
    expect(calls.at(-1)).toMatchObject({ role: 'editor', problem: 'status 401' });
    const successful = reporters.find(call => !call.problem)!;
    expect(successful.kept).toBe(successful.asked);
    // The reporters' drafts survive.
    expect((await aiNews()).length).toBeGreaterThan(0);
    // Both waits, one after the other, end before the first article at 09:00.
    expect(kst(date, '08:50') + AI_RULES.timeoutMs + AI_RULES.morning.editorTimeoutMs).toBeLessThan(kst(date, '09:00') - 120_000);
  });

  it('uses a prepared 상한가 text only when the limit is reached at the forecast moment', async () => {
    const writer = fake(prompt => ({ text: JSON.stringify({ items: eventIds(prompt).map(eventId => ({ eventId, headline: 'AI 속보', body: '본문.' })) }) }));
    await writeMorningNews(db, { openai: writer }, await seed(), date, await rows(), morning);
    const drafts = JSON.parse((await db.prepare('SELECT value FROM stock_settings WHERE key = ?').bind(`limit_news:${date}`).first<string>('value'))!) as { id: string; publishAt: number }[];
    // Nothing about it is in the news before it happens.
    expect(await db.prepare("SELECT COUNT(*) AS n FROM stock_news WHERE kind IN ('limit_up', 'limit_down')").first('n')).toBe(0);
    const record = (publishAt: number): NewsRecord => ({ id: drafts[0]!.id, ticker: 'YEGM', kind: 'limit_up', publishAt, headline: '템플릿', body: '템플릿 본문', effectBp: null });
    const onTime = [record(drafts[0]!.publishAt)], late = [record(drafts[0]!.publishAt + 600_000)];
    await applyLimitDrafts(db, onTime);
    await applyLimitDrafts(db, late);
    expect(onTime[0]).toMatchObject({ headline: 'AI 속보', source: 'ai' });
    expect(late[0]).toEqual(record(drafts[0]!.publishAt + 600_000));
    // The next morning replaces them.
    const monday = kst('2026-11-09', '08:50');
    const mondayRows = (await advanceStocks(db, SECRET, monday)).rows;
    await writeMorningNews(db, { openai: writer }, (await daySeeds(SECRET, ['2026-11-09'])).get('2026-11-09')!, '2026-11-09', mondayRows, monday);
    expect((await db.prepare("SELECT key FROM stock_settings WHERE key LIKE 'limit_news:%'").all()).results).toEqual([{ key: 'limit_news:2026-11-09' }]);
  });

  it('leaves room for the closing news even when every morning call times out', async () => {
    const writer = fake(() => new Error('timeout'));
    await writeMorningNews(db, { openai: writer }, await seed(), date, await rows(), morning);
    expect(writer.calls).toHaveLength(4);
    const spent = (await readAiStatus(db, date, { anthropic: false, openai: true })).today.costMicroUsd;
    expect(spent).toBeGreaterThan(300_000); // all four keep their estimate
    const closing = fake(() => ({ text: JSON.stringify({ summary: { headline: 'AI 마감', body: '본문.' }, comments: [], weekly: null }) }));
    const close = kst(date, '18:00');
    await writeCloseNews(db, { openai: closing }, date, (await advanceStocks(db, SECRET, close)).rows, close);
    expect(closing.calls).toHaveLength(1);
  });

  it('keeps templates for items that fail validation, malformed output, refusals, errors and a missing key', async () => {
    const stocks = await rows();
    const items = dayItems(await seed(), date);
    // First item: too long and answered twice; second: investment advice; plus an unknown event.
    const partial = fake(prompt => ({ text: JSON.stringify({ items: [
      ...eventIds(prompt).map((eventId, n) => ({ eventId, headline: n === 0 ? '가'.repeat(41) : `기사 ${n}`, body: n === 1 ? '지금 당장 사세요.' : '본문.' })),
      { eventId: items[0]!.id, headline: '중복', body: '두 번째' },
      { eventId: 'news:unknown', headline: '없는 사건', body: '본문.' },
    ] }) }));
    expect(await writeMorningNews(db, { openai: partial }, await seed(), date, stocks, morning)).toBe(items.length + eventIds(partial.calls.at(-1)!).filter(isLimit).length - 2);
    const ai = await aiNews();
    expect(ai.map(row => row.id)).not.toContain(items[0]!.id);
    expect(ai.map(row => row.id)).not.toContain(items[1]!.id);
    expect(ai.find(row => row.headline === '중복' || row.headline === '없는 사건')).toBeUndefined();
    // Another company's name, banned words and length limits.
    expect(validArticle({ headline: '제목', body: '예굼과 에바참치' }, ['YEGM'])).toBe(false);
    expect(validArticle({ headline: '제목', body: '예굼 사냥 성공' }, ['YEGM'])).toBe(true);
    expect(validArticle({ headline: '제목', body: '가'.repeat(201) }, 'all')).toBe(false);
    for (const body of ['이 종목 팔아라', '지금 사라!', '대표는 사라고 외쳤다.', '시발', '이런 시발']) expect(validArticle({ headline: '제목', body }, 'all'), body).toBe(false);
    // Ordinary words that merely contain a banned one.
    for (const body of ['모기가 사라졌다.', '보일러가 사라진 날', '신제품 출시발표', '즉시발송했다.', '사건의 시발점']) expect(validArticle({ headline: '제목', body }, 'all'), body).toBe(true);

    for (const [day, writer] of [
      ['2026-11-09', fake(() => ({ text: '{"items": [' }))],
      ['2026-11-10', fake(() => ({ refused: true }))],
      ['2026-11-11', fake(() => new Error('timeout'))],
    ] as const) {
      const at = kst(day, '08:50');
      const dayRows = (await advanceStocks(db, SECRET, at)).rows;
      expect(await writeMorningNews(db, { openai: writer }, (await daySeeds(SECRET, [day])).get(day)!, day, dayRows, at)).toBe(0);
      expect(writer.calls).toHaveLength(4);
    }
    const calls = await db.prepare('SELECT date, calls FROM ai_usage ORDER BY date').all();
    // Refusals settle normally. A timeout keeps its original estimate reserved.
    expect(calls.results).toEqual([date, '2026-11-09', '2026-11-10', '2026-11-11'].map(day => ({ date: day, calls: 4 })));
    expect(await db.prepare("SELECT estimate FROM ai_reservations WHERE date = '2026-11-11' AND actual IS NULL").first('estimate')).toBeGreaterThan(0);
    const noKey = (await advanceStocks(db, SECRET, kst('2026-11-12', '08:50'))).rows;
    expect(await writeMorningNews(db, {}, (await daySeeds(SECRET, ['2026-11-12'])).get('2026-11-12')!, '2026-11-12', noKey, kst('2026-11-12', '08:50'))).toBe(0);
  });

  it('does not call when switched off or when the estimate would pass the $0.80 daily cap', async () => {
    const stocks = await rows();
    const writer = fake(() => ({ text: '{"items":[]}' }));
    await db.prepare("UPDATE stock_settings SET value = '0' WHERE key = 'ai_enabled'").run();
    await writeMorningNews(db, { openai: writer }, await seed(), date, stocks, morning);
    expect(writer.calls).toHaveLength(0);
    await db.prepare("UPDATE stock_settings SET value = '1' WHERE key = 'ai_enabled'").run();
    await db.prepare("INSERT INTO ai_usage (date, calls, cost_micro_usd) VALUES ('2026-11-09', 2, 700000)").run();
    const monday = kst('2026-11-09', '08:50');
    const mondayRows = (await advanceStocks(db, SECRET, monday)).rows;
    await writeMorningNews(db, { openai: writer }, (await daySeeds(SECRET, ['2026-11-09'])).get('2026-11-09')!, '2026-11-09', mondayRows, monday);
    expect(writer.calls).toHaveLength(0);
    expect(700_000 + estimateMicroUsd(SYSTEM_PROMPT, 'x', 'openai')).toBeGreaterThan(800_000);
  });

  it('prices usage per million tokens: $4 in, $20 out, $5 cache write, $0.20 cache read', () => {
    expect(costMicroUsd({ input: 1000, output: 2000, cacheWrite: 3000, cacheRead: 10000 })).toBe(4000 + 40000 + 15000 + 2000);
    expect(costMicroUsd({ input: 1000, output: 0, cacheWrite: 0, cacheRead: 0 }, true)).toBe(5000);
    expect(estimateMicroUsd('a'.repeat(1000), 'b'.repeat(1000))).toBe((2000 + 256) * 6.25 + 16000 * 25);
    // OpenAI gpt-6.1-sol: $2 input, $0.20 cached input, $10 output.
    expect(costMicroUsd({ input: 1000, output: 2000, cacheWrite: 0, cacheRead: 10000 }, false, 'openai')).toBe(2000 + 20000 + 2000);
    expect(estimateMicroUsd('a'.repeat(1000), 'b'.repeat(1000), 'openai')).toBe((2000 + 256) * 2 + 16000 * 10);
  });
});

describe('shared AI reservations and administrator writes', () => {
  it('requires the admitted administrator session when each mutation commits', async () => {
    const now = Date.now();
    const tomorrow = addTradingDays(kstDateOf(now), 1);
    const next = addTradingDays(tomorrow, 1);
    await addMarketHoliday(db, admin, { date: tomorrow, reason: '휴장' }, now);
    await db.prepare("INSERT INTO stock_news (id, kind, publish_at, headline, body, created_at) VALUES ('notice', 'news', 0, '기사', '본문', ?)").bind(new Date(now).toISOString()).run();
    await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(admin.sessionHash).run();
    for (const write of [
      () => saveAiSettings(db, admin, { enabled: false, provider: 'anthropic' }, now),
      () => postsRoute(db, admin, '', 'POST', async () => ({ id: 'post-closed', title: '공지', summary: '요약', lines: [], at: null, pinned: false, push: true })),
      () => setStockNewsHidden(db, admin, 'notice', true, now),
      () => addMarketHoliday(db, admin, { date: next, reason: '휴장' }, now),
      () => removeMarketHoliday(db, admin, tomorrow, now),
    ]) await expect(write()).rejects.toMatchObject({ status: 403, code: 'ADMIN_ONLY' });
    expect(await db.prepare("SELECT value FROM stock_settings WHERE key = 'ai_enabled'").first('value')).toBe('1');
    expect(await db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE kind = 'admin'").first('n')).toBe(0);
    expect(await db.prepare('SELECT COUNT(*) AS n FROM posts').first('n')).toBe(0);
    expect(await db.prepare("SELECT hidden FROM stock_news WHERE id = 'notice'").first('hidden')).toBe(0);
    expect((await db.prepare("SELECT date FROM market_holidays WHERE date IN (?, ?)").bind(tomorrow, next).all()).results).toEqual([{ date: tomorrow }]);
  });

  it('admits only one call into the remaining budget and settles a receipt once', async () => {
    await db.prepare('INSERT INTO ai_usage (date, cost_micro_usd) VALUES (?, 700000)').bind(date).run();
    const ids = ['bingo:unit', 'stock:unit'];
    const admitted = await Promise.all(ids.map(id => reserveAiCall(db, id, date, 90000)));
    expect(admitted.filter(Boolean)).toHaveLength(1);
    const id = ids[admitted.indexOf(true)]!;
    expect(await reserveAiCall(db, id, date, 1000)).toBe(false);
    const status = () => readAiStatus(db, date, { anthropic: false, openai: true });
    expect((await status()).today).toEqual({ calls: 1, costMicroUsd: 790000 });
    await Promise.all([settleAiCall(db, id, usage, 1000), settleAiCall(db, id, usage, 1000)]);
    expect((await status()).today).toEqual({ calls: 1, costMicroUsd: 701000 });
    expect(await reserveAiCall(db, 'over', date, 99001)).toBe(false);
    expect(await reserveAiCall(db, 'fits', date, 99000)).toBe(true);
    expect(await db.prepare('SELECT input_tokens FROM ai_usage WHERE date = ?').bind(date).first('input_tokens')).toBe(usage.input);
  });

  it('keeps the estimate for a response without metering and admits the next day independently', async () => {
    const writer = fake(() => ({ usage: null, text: '{"items":[]}' }));
    await writeMorningNews(db, { openai: writer }, await seed(), date, await rows(), morning);
    expect(writer.calls).toHaveLength(4);
    const held = await db.prepare('SELECT SUM(estimate) AS estimate, MAX(actual) AS actual FROM ai_reservations WHERE date = ?').bind(date).first<{ estimate: number; actual: number | null }>();
    expect(held?.actual).toBeNull();
    expect((await readAiStatus(db, date, { anthropic: false, openai: true })).today.costMicroUsd).toBe(held!.estimate);
    expect(await reserveAiCall(db, 'next-day', '2026-11-07', 800000)).toBe(true);
  });
});

describe('AI engine choice', () => {
  it('uses the engine the administrator picked, and never switches engines when its key is missing', async () => {
    const stocks = await rows();
    const respond = (prompt: string) => ({ text: JSON.stringify({ items: eventIds(prompt).map(eventId => ({ eventId, headline: '제목', body: '본문.' })) }) });
    const openai = fake(respond), anthropic = fake(respond);
    // Default engine: OpenAI.
    await writeMorningNews(db, { openai, anthropic }, await seed(), date, stocks, morning);
    expect([openai.calls.length, anthropic.calls.length]).toEqual([4, 0]);
    await saveAiSettings(db, admin, { provider: 'anthropic' }, morning);
    const monday = kst('2026-11-09', '08:50');
    const mondayRows = (await advanceStocks(db, SECRET, monday)).rows;
    await writeMorningNews(db, { openai, anthropic }, (await daySeeds(SECRET, ['2026-11-09'])).get('2026-11-09')!, '2026-11-09', mondayRows, monday);
    // Claude costs too much per call to split within the daily cap: one call writes everything.
    expect([openai.calls.length, anthropic.calls.length]).toEqual([4, 1]);
    // Claude chosen but only an OpenAI key: templates, no call to OpenAI.
    const tuesday = kst('2026-11-10', '08:50');
    const tuesdayRows = (await advanceStocks(db, SECRET, tuesday)).rows;
    expect(await writeMorningNews(db, { openai }, (await daySeeds(SECRET, ['2026-11-10'])).get('2026-11-10')!, '2026-11-10', tuesdayRows, tuesday)).toBe(0);
    expect(openai.calls).toHaveLength(4);
    expect(await readAiStatus(db, '2026-11-10', { anthropic: false, openai: true })).toMatchObject({ enabled: true, provider: 'anthropic', keyConfigured: false });
    await saveAiSettings(db, admin, { enabled: false, provider: 'openai' }, tuesday);
    expect(await readAiStatus(db, '2026-11-10', { anthropic: false, openai: true })).toMatchObject({ enabled: false, provider: 'openai', keyConfigured: true });
  });
});

describe('closing news', () => {
  it('writes the summary, per-holder comments only they can read, and the Friday weekly report; AI replaces valid parts', async () => {
    await db.prepare("INSERT INTO stock_holdings (user_id, ticker, quantity, cost_basis) VALUES ('min', 'YEGM', 10, 5000)").run();
    await db.prepare("INSERT INTO stock_daily (ticker, date, open, high, low, close) VALUES ('YKHX', '2026-10-30', 1500, 1500, 1500, 1400)").run();
    const close = kst(date, '18:00');
    const dayRows = (await advanceStocks(db, SECRET, close)).rows;
    const writer = fake(() => ({ text: JSON.stringify({ summary: { headline: 'AI 마감 시황', body: '오늘 시장은 조용했다.' },
      comments: [{ userId: 'min', body: '민님, 모기 사냥팀과 함께 버티는 중!' }, { userId: 'ghost', body: '없는 사람' }], weekly: { headline: 'AI 주간 실적', body: '한 주가 지났다.' } }) }));
    await writeCloseNews(db, { openai: writer }, date, dayRows, close);
    const news = (await db.prepare("SELECT id, kind, headline, body, audience_user_id, source, publish_at FROM stock_news WHERE kind IN ('close', 'comment', 'weekly') ORDER BY id").all()).results;
    expect(news).toEqual([
      { id: `close:${date}`, kind: 'close', headline: 'AI 마감 시황', body: '오늘 시장은 조용했다.', audience_user_id: null, source: 'ai', publish_at: close },
      { id: `comment:${date}:min`, kind: 'comment', headline: '오늘의 한 줄', body: '민님, 모기 사냥팀과 함께 버티는 중!', audience_user_id: 'min', source: 'ai', publish_at: close },
      { id: `weekly:${date}`, kind: 'weekly', headline: 'AI 주간 실적', body: '한 주가 지났다.', audience_user_id: null, source: 'ai', publish_at: close },
    ]);
    // Templates when the AI is unavailable (Monday, no weekly).
    const monday = kst('2026-11-09', '18:00');
    const mondayRows = (await advanceStocks(db, SECRET, monday)).rows;
    await writeCloseNews(db, {}, '2026-11-09', mondayRows, monday);
    const templates = (await db.prepare("SELECT id, source, headline, body FROM stock_news WHERE kind IN ('close', 'comment', 'weekly') AND id LIKE '%2026-11-09%' ORDER BY id").all<{ id: string; source: string; headline: string; body: string }>()).results;
    expect(templates.map(row => [row.id, row.source])).toEqual([['close:2026-11-09', 'template'], ['comment:2026-11-09:min', 'template']]);
    expect(templates[0]!.headline).toMatch(/^\[마감 시황\] .+ 웃고 .+ 울고$/);
    expect(templates[1]!.body).toMatch(/^민님의 보유 주식 평가손익은 [+−]?[\d,]+G이에요\./);
  });
});
