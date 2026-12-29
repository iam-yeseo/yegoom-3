// Puts a folder of doll pictures into the game. Everything a doll needs is in its file name
// (docs/dolls.md), and the whole folder is checked before anything is written.
//
//   node scripts/add-dolls.mjs <folder>                      checks, and shows what would change
//   node scripts/add-dolls.mjs <folder> --write              writes the pictures and the list
//   node scripts/add-dolls.mjs <folder> --replace [--write]  the same for dolls that are in the game already
//   ... --sheet <csv>     the 인형 tab of the operating sheet: stops where it says something else
//   ... --report <csv>    writes the comparison down as well
import { build } from 'esbuild';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { readDollFiles } from './doll-files.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LONG_SIDE = 320, MAX_BYTES = 40_000;
/** Fainter than this is the haze of an export and not the edge of a doll. */
const HAZE = 8;
const GRADE_NAMES = { 1: '일반', 2: '희귀', 3: '영웅', 4: '전설' };

/** The rules of the game itself (shared/dolls.ts), so that no list is written that it would refuse. */
async function rules() {
  const { outputFiles } = await build({ entryPoints: [join(root, 'shared/dolls.ts')], bundle: true, format: 'esm', write: false, logLevel: 'silent' });
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
}

/** Where in the picture the doll is, or an error that says what is wrong with the picture. */
async function measure(input, extension) {
  let picture;
  try {
    const { format, pages = 1 } = await sharp(input).metadata();
    if (format !== extension) throw new Error(`이름은 ${extension}인데 실제로는 ${format} 파일이에요. 형식에 맞는 확장자로 다시 저장해 주세요.`);
    if (pages > 1) throw new Error('움직이는 그림은 쓸 수 없어요. 한 장짜리로 저장해 주세요.');
    picture = await sharp(input, { failOn: 'warning' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  } catch (error) {
    throw /[가-힣]/.test(error.message) ? error : new Error('그림 파일이 깨졌거나 읽을 수 없어요. 다시 저장해 주세요.');
  }
  const { data, info: { width, height } } = picture;
  let left = width, top = height, right = -1, bottom = -1, clear = false, solid = false;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const alpha = data[4 * (y * width + x) + 3];
    if (!alpha) clear = true;
    if (alpha === 255) solid = true;
    if (alpha <= HAZE) continue;
    if (x < left) left = x; if (x > right) right = x;
    if (y < top) top = y; if (y > bottom) bottom = y;
  }
  if (!clear) throw new Error('배경이 투명하지 않아요. 배경을 지우고 투명한 PNG나 WebP로 저장해 주세요.');
  if (right < 0 || !solid) throw new Error('투명한 배경만 있고 인형이 없어요.');
  const box = { left, top, width: right - left + 1, height: bottom - top + 1 };
  if (Math.max(box.width, box.height) < LONG_SIDE) {
    throw new Error(`인형이 너무 작아요(${box.width}×${box.height}px). 인형의 긴 쪽이 ${LONG_SIDE}px 이상이어야 하고 1,024px을 권장해요.`);
  }
  const cut = [left === 0 && '왼쪽', top === 0 && '위', right === width - 1 && '오른쪽', bottom === height - 1 && '아래'].filter(Boolean);
  return { width, height, box, note: cut.length ? `${cut.join('·')} 끝까지 닿아 있어요. 잘린 곳이 없는지 확인` : '' };
}
/** The doll without the empty space around it, as it goes into the game. */
async function convert(input, box) {
  const scale = LONG_SIDE / Math.max(box.width, box.height);
  const width = Math.max(1, Math.round(box.width * scale)), height = Math.max(1, Math.round(box.height * scale));
  const small = await sharp(input).ensureAlpha().extract(box).resize(width, height, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer();
  for (const quality of [85, 78, 70, 62]) {
    const blob = await sharp(small, { raw: { width, height, channels: 4 } }).webp({ quality, alphaQuality: 100, effort: 6 }).toBuffer();
    if (blob.length > MAX_BYTES) continue;
    const { data, info } = await sharp(blob).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let changed = info.width !== width || info.height !== height;
    for (let i = 3; !changed && i < data.length; i += 4) changed = data[i] !== small[i];
    if (changed) throw new Error('변환한 뒤 크기나 투명한 가장자리가 달라졌어요.');
    return { blob, width, height };
  }
  throw new Error(`변환한 그림이 ${MAX_BYTES.toLocaleString('en-US')}바이트를 넘어요. 무늬가 단순한 그림으로 바꿔 주세요.`);
}

/** Commas and quotes as in any CSV file. */
export function readCsv(text) {
  const rows = [[]];
  let cell = '', quoted = false;
  const source = text.replace(/^\ufeff/, '');
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) { if (c !== '"') cell += c; else if (source[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ',' || c === '\n') { rows.at(-1).push(cell.replace(/\r$/, '')); cell = ''; if (c === '\n') rows.push([]); }
    else cell += c;
  }
  if (quoted) throw new Error('시트에 닫히지 않은 큰따옴표가 있어요. CSV 파일을 확인해 주세요.');
  rows.at(-1).push(cell);
  return rows.filter(row => row.some(value => value.trim()));
}
const quote = value => /[",\n]/.test(String(value)) ? `"${String(value).replaceAll('"', '""')}"` : String(value);
const numbered = id => String(id).padStart(3, '0');
/** What the sheet says about a doll and the file name says differently. Both write a weight the same way: 100 is 1. */
function against(dolls, text, file) {
  const rows = readCsv(text), required = ['번호', '이름', '무게', '등급'];
  const start = rows.findIndex(row => required.every(name => row.some(cell => cell.trim() === name)));
  if (start < 0) throw new Error('시트에서 번호·이름·무게·등급 열을 찾지 못했어요.');
  const header = rows[start].map(name => name.trim());
  for (const name of required) if (header.indexOf(name) !== header.lastIndexOf(name)) throw new Error(`시트에 ‘${name}’ 열이 여러 개 있어요. 한 열만 남겨 주세요.`);
  const column = Object.fromEntries(header.map((name, i) => [name, i])), sheet = new Map();
  for (const row of rows.slice(start + 1)) {
    const id = Number(row[column.번호]);
    if (id) sheet.set(id, [...sheet.get(id) ?? [], row]);
  }
  // Which line of two is meant nobody can tell, also when one of them would fit.
  const twice = [...sheet].filter(([, lines]) => lines.length > 1);
  if (twice.length) return twice.map(([id, lines]) => ({ file, message: `${numbered(id)}번이 시트에 ${lines.length}번 있어요. 한 줄만 남겨 주세요.` }));
  return dolls.flatMap(doll => {
    const [row] = sheet.get(doll.id) ?? [], named = doll.file.normalize('NFC');
    if (!row) return [{ file: named, message: `시트에 ${numbered(doll.id)}번이 없어요. 시트에 먼저 적어 주세요.` }];
    const said = { 이름: row[column.이름]?.trim().normalize('NFC'), 무게: Number(row[column.무게]), 등급: row[column.등급]?.trim() };
    const own = { 이름: doll.name, 무게: Math.round(doll.weight * 100), 등급: GRADE_NAMES[doll.grade] };
    return Object.keys(own).filter(key => said[key] !== own[key])
      .map(key => ({ file: named, message: `${key}이(가) 시트(${said[key]})와 파일명(${own[key]})에서 달라요. 어느 쪽이 맞는지 정한 뒤 맞춰 주세요.` }));
  });
}

/** Checks a folder, and writes it when it is asked to and nothing is wrong. `errors` is empty or nothing was written. */
export async function addDolls(folder, { replace = false, write = false, sheet, list = join(root, 'shared/doll-list.json'), out = join(root, 'public/claw/dolls') } = {}) {
  const { readDolls, drawing, dollImage, NEW_DOLL_RADIUS } = await rules();
  const before = readDolls(JSON.parse(await readFile(list, 'utf8'))), known = new Map(before.map(doll => [doll.id, doll]));
  const names = (await readdir(folder)).filter(name => !name.startsWith('.')).sort();
  const { dolls, errors } = readDollFiles(names, known, { replace });
  if (!names.length) errors.push({ file: basename(folder), message: '그림이 한 장도 없어요.' });
  /** Every doll goes through, so that all that is wrong is said at once. */
  const each = async (items, work) => (await Promise.all(items.map(doll => work(doll).catch(error => { errors.push({ file: doll.file.normalize('NFC'), message: error.message }); })))).filter(Boolean);
  const measured = await each(dolls, async doll => {
    const input = await readFile(join(folder, doll.file));
    return { ...doll, input, ...await measure(input, doll.extension) };
  });
  if (sheet) errors.push(...against(dolls, await readFile(sheet, 'utf8'), basename(sheet)));
  const after = new Map(known);
  for (const { id, name, weight, grade } of dolls) {
    const old = known.get(id);
    after.set(id, { id, name, weight, radius: old?.radius ?? NEW_DOLL_RADIUS, grade, image: dollImage(id), active: old?.active ?? true });
  }
  const next = [...after.values()].sort((a, b) => a.id - b.id);
  // Grades that could not be drawn from are refused here, and not in the first machine that is filled.
  try { readDolls({ dolls: next }); drawing(next); } catch (error) { errors.push({ file: '인형 목록', message: error.message }); }
  // Nothing is converted before the whole folder has been checked.
  const made = errors.length ? [] : await each(measured, async doll => ({ ...doll, ...await convert(doll.input, doll.box) }));
  const rows = made.map(doll => {
    const old = known.get(doll.id), now = after.get(doll.id);
    return { 번호: doll.id, 표시명: now.name, '전 표시명': old?.name ?? '', 원본: doll.file.normalize('NFC'), '원본 크기': `${doll.width}x${doll.height}`, 출력: now.image, 무게: now.weight, '전 무게': old?.weight ?? '',
      반경: now.radius, 등급: GRADE_NAMES[now.grade], '전 등급': old?.grade ? GRADE_NAMES[old.grade] : '', 등장: now.active ? '예' : '아니요', 용량: doll.blob.length, 검증: doll.note || '통과' };
  });
  if (write && !errors.length) {
    const changed = [];
    await mkdir(out, { recursive: true });
    try {
      // Next to the files they replace, so that each one changes in a single step.
      for (const { id, blob } of made) await writeFile(join(out, `.doll-${id}.new`), blob);
      await writeFile(list + '.new', printList(next));
      for (const { id } of made) {
        const file = join(out, `doll-${id}.webp`), old = await readFile(file).catch(() => null);
        changed.push({ file, old });
        await rename(join(out, `.doll-${id}.new`), file);
      }
      await rename(list + '.new', list);
    } catch (error) {
      for (const { file, old } of changed) await (old ? writeFile(file, old) : rm(file, { force: true }));
      throw error;
    } finally {
      for (const { id } of made) await rm(join(out, `.doll-${id}.new`), { force: true });
      await rm(list + '.new', { force: true });
    }
  }
  return { errors, rows, list: next, written: write && !errors.length };
}
/** One doll a line, so that a change to one is a change of one line. */
export const printList = dolls => `{\n  "dolls": [\n${dolls.map(doll => '    ' + JSON.stringify(doll).replaceAll('":', '": ').replaceAll(',"', ', "')).join(',\n')}\n  ]\n}\n`;

async function main(args) {
  const option = name => {
    const at = args.indexOf(name);
    if (at < 0) return undefined;
    const path = args[at + 1];
    if (!path?.trim() || path.startsWith('--')) throw new Error(`${name} 뒤에 CSV 파일 경로를 적어 주세요.`);
    return args.splice(at, 2)[1];
  };
  const flag = name => { const at = args.indexOf(name); return at >= 0 && !!args.splice(at, 1); };
  const sheet = option('--sheet'), report = option('--report'), replace = flag('--replace'), write = flag('--write');
  const [folder, ...rest] = args;
  if (!folder || rest.length || !(await stat(folder).catch(() => null))?.isDirectory()) throw new Error('사용법: node scripts/add-dolls.mjs <그림 폴더> [--replace] [--write] [--sheet 시트.csv] [--report 비교표.csv]');
  const { errors, rows, list, written } = await addDolls(folder, { replace, write, sheet });
  const table = rows.length ? [Object.keys(rows[0]), ...rows.map(row => Object.values(row))].map(row => row.map(quote).join(',')).join('\n') : '';
  if (table) console.log(table);
  if (report && table) await writeFile(report, '\ufeff' + table + '\n');
  const counts = Object.entries(GRADE_NAMES).map(([grade, name]) => `${name} ${list.filter(doll => doll.active && doll.grade === Number(grade)).length}종`).join(' · ');
  if (errors.length) {
    console.error(`\n고칠 것 ${errors.length}건. 아무것도 바꾸지 않았어요.`);
    for (const { file, message } of errors) console.error(`- ${file}: ${message}`);
    process.exitCode = 1;
  } else console.log(`\n${written ? '등록했어요' : '문제없어요. --write를 붙이면 등록해요'}. ${replace ? '바꾼' : '새'} 인형 ${rows.length}종, 등록 뒤 ${list.length}종 (${counts})`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
