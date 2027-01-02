import { afterEach, describe, expect, it } from 'vitest';
import { changesProblem, changeText } from '../shared/console';
import { CONSOLE_FIELDS, publicValues } from '../shared/console-fields';
import { CURLING_ZONES } from '../shared/curling-physics';
import { closedMessage, closedText, fillLine, guideLines, guideProblem, GUIDES, plainLine, type GuideId } from '../shared/guides';
import { liveValue, setLiveRows } from '../shared/live';
import { KICK } from '../shared/penalty-engine';

afterEach(() => setLiveRows([]));
const set = (values: Record<string, unknown>) => setLiveRows(Object.entries(values).map(([key, value]) => ({ key, at: 0, value })));
const ids = Object.keys(GUIDES) as GuideId[];
const read = (id: GuideId) => guideLines(id).map(line => line.split('\n').map(text => plainLine(text, GUIDES[id].values({})))).filter(parts => !parts.includes(null)).map(parts => parts.join('\n'));

describe('설명 글', () => {
  const settings: [string, Record<string, unknown>][] = [
    ['as it opens', {}],
    ['with everything off', { 'vault.fine': 0, 'vault.failureFinePercent': 0, 'vault.maxCarries': 0, 'quiz.minScore': 0, 'quiz.maxScore': 0, 'quiz.carry': false, 'snack.percentPerCard': 0, 'bingo.items': 0, 'yacht.singleGold': 0,
      'toilet.loseScore': 0, 'toilet.open.am': false, 'freethrow.goalScore': 0, 'catchmind.score': 0, 'evolve.bonusPerStep': 0, 'kuji.lastOneGold': 0, 'kuji.lastOneScore': 0, 'wake.participationGold': 0, 'wake.placeGold': [0, 0, 0, 0], 'wake.placeScore': [0, 0, 0, 0],
      'rest.games.wake': { weekend: false, holiday: false, extra: false }, 'link.commute.on': false }],
    ['with everything on', { 'quiz.split': 'fast', 'quiz.dayGold': 3000, 'bingo.paidPlayers': 3, 'yacht.paidPlayers': 3, 'yacht.tie': 'split', 'luck.minPlayers': 3, 'luck.placeWithin': 10, 'luck.tie': 'split', 'kuji.orderMax': 10, 'lotto.dailyMax': 5,
      'catchmind.painterScore': 1, 'catchmind.painterGold': 10, 'best.subway.gold': 100 }],
  ];
  it.each(settings)('reads as whole sentences %s', (_, values) => {
    set(values);
    for (const id of ids) {
      expect(guideProblem(id, guideLines(id)), id).toBeNull();
      const lines = read(id);
      expect(lines.length, id).toBeGreaterThan(1);
      for (const line of lines) {
        expect(line, id).not.toMatch(/[{}]|\*\*|undefined|null|NaN| {2}/);
        expect(line.trim(), id).toBe(line);
      }
    }
  });
  it('follows the settings, particles included', () => {
    expect(read('catchmind')).toContain('처음 맞힌 사람은 3점과 5G를 받아요.');
    set({ 'catchmind.gold': 0, 'catchmind.score': 4.5, 'wake.deadline': '09:10:00', 'vault.fine': 0 });
    expect(read('catchmind')).toContain('처음 맞힌 사람은 4.5점을 받아요.');
    expect(read('wake')[0]).toBe('주말과 공휴일에는 쉬어요. 9시 10분까지 예측할 수 있어요. 정답이 먼저 공개되면 예측도 바로 마감돼요.');
    expect(read('vault').join()).not.toContain('벌금 500G');
  });
  it('keeps the numbers the engines fix', () => {
    const text = read('curling').join(' ');
    for (const zone of CURLING_ZONES) expect(text).toContain(`${zone.label} ${zone.points}점`);
    expect(read('penalty')[0]).toContain(`${KICK.windowMs / 1000}초 안에`);
  });
  it('shows a running game by its own rules and names', () => {
    const values = GUIDES.bingo.values({ words: 30, items: 0 });
    expect(plainLine('{낱말 수}', values)).toBe('30개');
    expect(GUIDES.bingo.lines({ items: 0 }).join()).not.toContain('아이템');
    expect(plainLine(GUIDES.luck.lines({})[1]!, GUIDES.luck.values({ name: '하늘' }))).toMatch(/^하늘님의 점수를/);
  });
});

describe("the operator's own words", () => {
  it('take the place of the original until they are taken back', () => {
    set({ 'text.guide.wake': ['일어나면 {마감 시각}까지 적어요.', '벌은 {참여 보상}이에요.'], 'text.off.wake': '잠시 자러 가요\n내일 봐요', 'text.rest.kuji': '쉿!\n오늘은 쉬어요.' });
    expect(read('wake')[0]).toBe('일어나면 10시 30분까지 적어요.');
    expect(closedText('wake', 'off')).toEqual({ title: '잠시 자러 가요', body: '내일 봐요' });
    expect(closedMessage('wake', 'off')).toBe('잠시 자러 가요. 내일 봐요');
    expect(closedMessage('kuji', 'rest')).toBe('쉿! 오늘은 쉬어요.');
    expect(closedMessage('kuji', 'off')).toBe('지금은 판매를 쉬고 있어요. 다시 열리면 만나요.');
    expect(publicValues(Date.now()).map(row => row.key)).toContain('text.guide.wake');
    set({ 'text.guide.wake': null });
    expect(read('wake')).toHaveLength(5);
  });
  it('leaves out a line whose number does not exist now', () => {
    set({ 'wake.participationGold': 0, 'text.guide.wake': ['참여하면 {참여 보상}를 받아요.', '늦잠은 금물!'] });
    expect(read('wake')).toEqual(['늦잠은 금물!']);
  });
  it('is checked before it is saved', () => {
    const check = (key: string, value: unknown) => changesProblem(CONSOLE_FIELDS, { [key]: value }, name => liveValue(name));
    expect(check('text.guide.wake', ['한 줄이면 돼요. {마감 시각}'])).toBeNull();
    expect(check('text.guide.wake', null)).toBeNull();
    expect(check('text.guide.wake', [])).toContain('1줄부터');
    expect(check('text.guide.wake', ['좋아요', ' '])).toContain('2번째 줄이 비어');
    expect(check('text.guide.wake', ['{없는 값}'])).toContain('{없는 값}은 없는 숫자');
    expect(check('text.guide.wake', ['{마감 시각'])).toContain('중괄호');
    expect(check('text.guide.wake', ['가'.repeat(201)])).toContain('200자');
    expect(check('text.guide.wake', ['한 줄\n두 줄'])).toContain('줄을 바꿀 수 없어요');
    expect(check('text.guide.quiz', ['제목만'])).toContain('제목과 내용');
    expect(check('text.off.wake', '제목만')).toContain('제목과 내용');
    expect(check('text.off.wake', '제목\n내용')).toBeNull();
    expect(check('text.guide.slot', ['없는 글'])).toContain('바꿀 수 없는 값');
  });
  it('is told as the lines that differ', () => {
    const field = CONSOLE_FIELDS.get('text.guide.yacht-single')!.field, lines = GUIDES['yacht-single'].lines({});
    expect(changeText(field, null, [...lines.slice(0, -1), '끝!'])).toEqual([lines.at(-1), '끝!']);
  });
  it('marks a number nobody knows', () => {
    expect(fillLine('{마감} 뒤', {})).toEqual([{ text: '{마감}', kind: 'unknown' }, { text: ' 뒤', kind: 'plain' }]);
  });
});
