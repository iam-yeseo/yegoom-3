import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error A plain script without type declarations.
import { addDolls, printList, readCsv } from '../scripts/add-dolls.mjs';
// @ts-expect-error A plain script without type declarations.
import { readDollFile, readDollFiles } from '../scripts/doll-files.mjs';
import { DOLL_WEIGHT } from '../shared/claw-physics';
import { DOLLS, readDolls, type DollKind } from '../shared/dolls';

interface Row { [column: string]: string | number }
interface Added { errors: { file: string; message: string }[]; rows: Row[]; list: DollKind[]; written: boolean }
const known = new Map(DOLLS.map(doll => [doll.id, doll]));
const grades = ['', '일반', '희귀', '영웅', '전설'];

describe('file names', () => {
  const [, ...cases] = readCsv(readFileSync('tests/fixtures/doll-filenames.csv', 'utf8')) as string[][];
  it('has all of the examples', () => { expect([cases.filter(row => row[1] === '통과').length, cases.filter(row => row[1] === '거절').length]).toEqual([8, 15]); });
  it.each(cases)('%s → %s (%s)', (file, expected, note) => {
    // Every row stands alone. Only the doubled number comes together with the first one.
    const twice = note!.includes('중복') && file!.startsWith('016_');
    const { dolls, errors } = readDollFiles(twice ? [cases[0]![0], file] : [file], known);
    expect(errors.map((error: { file: string }) => error.file)).toEqual(expected === '통과' ? [] : [file!.normalize('NFC')]);
    for (const { message } of errors) expect(message).toMatch(/요\.|예: /);
    if (expected !== '통과') return;
    const [doll] = dolls, said = note!.split('/').map(part => part.trim());
    if (said.length === 4) expect([doll.id, doll.name, doll.weight, grades[doll.grade]]).toEqual([Number(said[0]), said[1], Number(said[2]), said[3]]);
  });
  it('reads the names macOS writes', () => {
    const name = '022_구름콩_w095_r2.png';
    expect(name.normalize('NFD')).not.toBe(name);
    expect(readDollFile(name.normalize('NFD'))).toEqual({ id: 22, name: '구름콩', weight: .95, grade: 2, extension: 'png' });
  });
  it('gives every doll its own number, however the folder is sorted', () => {
    const files = ['1000_천번_w100_r1.png', '023_바닐라_w110_r1.png', '016_9번곰_w100_r1.png'];
    for (const order of [files, [...files].reverse()]) expect(readDollFiles(order, known).dolls.map((doll: DollKind) => [doll.id, doll.name])).toEqual([[16, '9번곰'], [23, '바닐라'], [1000, '천번']]);
    expect(() => readDollFile('0999_x_w100_r1.png')).toThrow('999');
    expect(() => readDollFile('01000_x_w100_r1.png')).toThrow('1000');
  });
  it('replaces only what is there, and adds only what is not', () => {
    expect(readDollFiles(['003_새그림_w115_r2.png'], known, { replace: true }).dolls).toHaveLength(1);
    expect(readDollFiles(['016_새그림_w115_r2.png'], known, { replace: true }).errors[0].message).toContain('아직 없는 인형');
    expect(readDollFiles(['016_새그림_w115_r2.png'], new Map([[16, {}]])).errors[0].message).toContain('--replace');
  });
});

describe('adding dolls', () => {
  let root: string, folder: string, list: string, out: string;
  /** A soft-edged doll that is taller than wide, somewhere in a transparent picture. */
  const picture = (color = '#e89', { size = 1024, x = 300, y = 120, w = 420, h = 760 } = {}) => sharp(Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${color}"/><circle cx="${x + w / 2}" cy="${y + h / 3}" r="${Math.min(w, h) / 6}" fill="#333"/></svg>`));
  const put = async (name: string, blob: Buffer | Promise<Buffer>) => writeFile(join(folder, name), await blob);
  const state = async () => Promise.all([readFile(list, 'utf8'), ...(await readdir(out)).sort().map(async name => name + (await readFile(join(out, name))).toString('base64'))]);
  const add = (more = {}): Promise<Added> => addDolls(folder, { list, out, write: true, ...more });
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'dolls-test-'));
    [folder, list, out] = [join(root, '받은 그림'), join(root, 'list.json'), join(root, 'dolls')];
    await mkdir(folder); await mkdir(out);
    await writeFile(list, readFileSync('tests/fixtures/doll-list.proposed.json'));
    await writeFile(join(out, 'doll-3.webp'), readFileSync('public/claw/dolls/doll-3.webp'));
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it('writes the lists of this repository the way it reads them', () => {
    for (const file of ['shared/doll-list.json', 'tests/fixtures/doll-list.proposed.json']) {
      const text = readFileSync(file, 'utf8');
      expect(printList(readDolls(JSON.parse(text)))).toBe(text);
    }
  });
  it('needs nothing but the pictures', async () => {
    await put('016_우유곰_w080_r1.png', picture().png().toBuffer());
    await put('021_Mint7_w120_r4.WEBP', picture('#8cd', { x: 40, y: 350, w: 900, h: 400 }).webp().toBuffer());
    await put('030_구름콩_w095_r2.png'.normalize('NFD'), picture('#fc8').png().toBuffer());
    const plan = await add({ write: false }), before = await state();
    expect([plan.errors, plan.written]).toEqual([[], false]);
    expect(await state()).toEqual(before);
    const done = await add();
    expect([done.errors, done.written]).toEqual([[], true]);
    expect(done.rows.map(row => [row.번호, row.표시명, row.무게, row.등급, row.검증])).toEqual([[16, '우유곰', .8, '일반', '통과'], [21, 'Mint7', 1.2, '전설', '통과'], [30, '구름콩', .95, '희귀', '통과']]);
    const written = readDolls(JSON.parse(await readFile(list, 'utf8')));
    expect(written.map(doll => doll.id)).toEqual([...Array.from({ length: 15 }, (_, i) => i + 1), 16, 21, 30]);
    expect(written.find(doll => doll.id === 21)).toEqual({ id: 21, name: 'Mint7', weight: 1.2, radius: 32, grade: 4, image: '/claw/dolls/doll-21.webp', active: true });
    expect(written.slice(0, 15)).toEqual(readDolls(JSON.parse(readFileSync('tests/fixtures/doll-list.proposed.json', 'utf8'))));
    expect((await readdir(out)).sort()).toEqual(['doll-16.webp', 'doll-21.webp', 'doll-3.webp', 'doll-30.webp']);
    for (const [id, ratio] of [[16, 420 / 760], [21, 900 / 400]] as const) {
      const blob = await readFile(join(out, `doll-${id}.webp`)), { width, height, format, hasAlpha } = await sharp(blob).metadata();
      expect([Math.max(width!, height!), format, hasAlpha]).toEqual([320, 'webp', true]);
      expect(Math.abs(width! / height! / ratio - 1)).toBeLessThan(.01);
      expect(blob.length).toBeLessThanOrEqual(40_000);
      // The edge fades out, and the corners are empty.
      const { data } = await sharp(blob).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), alpha = data.filter((_, i) => i % 4 === 3);
      expect(alpha[0]).toBe(0);
      expect(alpha.some(value => value > 20 && value < 235)).toBe(true);
    }
  });
  it.each<[string, string, () => Promise<Buffer>, string]>([
    ['a broken file', '017_곰_w100_r1.png', async () => (await picture().png().toBuffer()).subarray(0, 900), '깨졌'],
    ['another format under this name', '017_곰_w100_r1.png', () => picture().webp().toBuffer(), '실제로는 webp'],
    ['a photo with its backdrop', '017_곰_w100_r1.png', () => picture().flatten({ background: '#fff' }).png().toBuffer(), '배경이 투명하지'],
    ['an empty picture', '017_곰_w100_r1.png', () => sharp({ create: { width: 600, height: 600, channels: 4, background: '#0000' } }).png().toBuffer(), '인형이 없어요'],
    ['a small picture', '017_곰_w100_r1.png', () => picture('#e89', { size: 512, x: 100, y: 100, w: 90, h: 200 }).png().toBuffer(), '너무 작아요'],
    ['a wrong name', '017_작은_곰_w100_r1.png', () => picture().png().toBuffer(), '밑줄'],
    ['a number twice', '016_다른곰_w100_r2.png', () => picture().png().toBuffer(), '번호가 같아요'],
    ['a number of the first fifteen', '015_다른곰_w100_r2.png', () => picture().png().toBuffer(), '016번부터'],
  ])('writes nothing at all when there is %s', async (_, file, blob, message) => {
    await put('016_우유곰_w100_r1.png', picture().png().toBuffer());
    await put(file, blob());
    const before = await state(), { errors, written } = await add();
    expect(written).toBe(false);
    expect(errors).toEqual([{ file: expect.stringMatching(/^01[567]_/), message: expect.stringContaining(message) }]);
    expect(await state()).toEqual(before);
  });
  it('does not begin while a grade is empty or the first dolls have none', async () => {
    await put('016_우유곰_w100_r1.png', picture().png().toBuffer());
    await writeFile(list, readFileSync('shared/doll-list.json'));
    let before = await state();
    if (DOLLS.some(doll => doll.grade === null)) {
      expect((await add()).errors).toEqual([{ file: '인형 목록', message: expect.stringContaining('등급이 정해지지 않은 인형') }]);
      expect(await state()).toEqual(before);
    }
    const few = JSON.parse(readFileSync('tests/fixtures/doll-list.proposed.json', 'utf8')) as { dolls: DollKind[] };
    await writeFile(list, printList(few.dolls.filter(doll => doll.grade !== 4)));
    before = await state();
    expect((await add()).errors).toEqual([{ file: '인형 목록', message: '전설 등급에 나올 인형이 없어요.' }]);
    expect(await state()).toEqual(before);
  });
  it('replaces a doll under its own number and leaves how it falls alone', async () => {
    await put('003_새토끼_w115_r2.png', picture('#fe8').png().toBuffer());
    expect((await add()).errors[0]!.message).toContain('처음부터 있던');
    const { errors, rows } = await add({ replace: true });
    expect(errors).toEqual([]);
    expect(rows).toEqual([expect.objectContaining({ 번호: 3, 표시명: '새토끼', '전 표시명': '노랑하트 토끼', 등급: '희귀', '전 등급': '일반', 반경: 34 })]);
    expect(DOLL_WEIGHT[3]).toBe(1.15);
    expect(await readFile(join(out, 'doll-3.webp'))).not.toEqual(readFileSync('public/claw/dolls/doll-3.webp'));
  });
  it('does not silently skip a requested sheet when the path is missing', () => {
    const run = spawnSync(process.execPath, ['scripts/add-dolls.mjs', folder, '--write', '--sheet'], { encoding: 'utf8' });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('--sheet 뒤에 CSV 파일 경로');
  });
  it('does not register a doll from an ambiguous or incomplete sheet', async () => {
    await put('016_우유곰_w100_r1.png', picture().png().toBuffer());
    const sheet = join(root, 'sheet.csv'), before = await state();
    await writeFile(sheet, '번호,이름,무게,등급, 무게 \n016,우유곰,090,일반,100\n');
    await expect(add({ sheet })).rejects.toThrow('‘무게’ 열이 여러 개');
    await writeFile(sheet, '번호,이름,무게,등급\n016,우유곰,100,"일반\n');
    await expect(add({ sheet })).rejects.toThrow('닫히지 않은 큰따옴표');
    expect(await state()).toEqual(before);
  });
  it('stops where the sheet says something else', async () => {
    await put('016_우유곰_w100_r1.png', picture().png().toBuffer());
    const sheet = join(root, 'sheet.csv'), before = await state();
    await writeFile(sheet, '\ufeff인형\n번호,이름,무게,등급\n001,분홍하트 곰,100,일반\n016,우유곰,110,희귀\n');
    const { errors, written } = await add({ sheet });
    expect([written, errors.length]).toEqual([false, 2]);
    expect(errors.map(error => error.message.split('이(가)')[0])).toEqual(['무게', '등급']);
    expect(await state()).toEqual(before);
    // The sheet writes a weight just as the name of a file does (docs/dolls-sheet-draft.md).
    await writeFile(sheet, '번호,이름,무게,등급\n016,우유곰,1,일반\n');
    expect((await add({ sheet })).errors.map(error => error.message)).toEqual(['무게이(가) 시트(1)와 파일명(100)에서 달라요. 어느 쪽이 맞는지 정한 뒤 맞춰 주세요.']);
    expect(await state()).toEqual(before);
    await writeFile(sheet, '번호,이름,무게,등급\n016,우유곰,100,일반\n');
    expect(await add({ sheet })).toMatchObject({ errors: [], written: true });
  });
  it('stops where the sheet does not have the doll, or has a number twice', async () => {
    await put('016_우유곰_w090_r1.png', picture().png().toBuffer());
    const sheet = join(root, 'sheet.csv'), before = await state(), said = async (...rows: string[]) => {
      await writeFile(sheet, ['번호,이름,무게,등급', ...rows].join('\n') + '\n');
      const { errors, written } = await add({ sheet });
      expect(written).toBe(!errors.length);
      return errors.map(({ file, message }) => `${file}: ${message}`);
    };
    expect(await said('001,분홍하트 곰,100,일반')).toEqual(['016_우유곰_w090_r1.png: 시트에 016번이 없어요. 시트에 먼저 적어 주세요.']);
    // Only the last one of them fits.
    expect(await said('016,딸기곰,090,일반', '016,우유곰,090,일반')).toEqual(['sheet.csv: 016번이 시트에 2번 있어요. 한 줄만 남겨 주세요.']);
    expect(await said('001,분홍하트 곰,100,일반', '001,분홍하트 곰,100,일반', '016,우유곰,090,일반')).toEqual(['sheet.csv: 001번이 시트에 2번 있어요. 한 줄만 남겨 주세요.']);
    expect(await state()).toEqual(before);
    // A spreadsheet leaves out the zero in front of a number, and has empty lines at its end.
    expect(await said('16,우유곰,90,일반', ',,,')).toEqual([]);
  });
});
