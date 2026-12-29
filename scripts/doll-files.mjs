// What the file name of a new doll says, and whether a whole folder of them can go into the game.
// Nothing here writes a file. The rules players and artists read are in docs/dolls.md.

const NAME = /^([0-9]{3,})_([가-힣A-Za-z0-9]+)_w(080|085|090|095|100|105|110|115|120)_r([1-4])[.](png|webp)$/;
/** 001 to 015 belong to the dolls the game began with. */
export const RESERVED = 15;
export const EXAMPLE = '016_우유곰_w100_r1.png';

/** Why a name does not fit, in words that say what to change. */
function fault(name) {
  const dot = name.lastIndexOf('.'), extension = name.slice(dot + 1), stem = name.slice(0, dot), parts = stem.split('_');
  if (dot < 0 || !['png', 'webp'].includes(extension)) return '확장자는 png나 webp 하나여야 해요. 투명 배경으로 다시 저장해 주세요.';
  if (stem.includes('.')) return '확장자를 하나만 남겨 주세요.';
  if (parts.length !== 4) return `‘번호_이름_w무게_r희귀도’로 나눠 주세요. 밑줄(_)은 이 세 곳에만 쓰고 이름 안에는 쓰지 않아요.`;
  const [number, title, weight, grade] = parts;
  if (!/^[0-9]+$/.test(number)) return '맨 앞은 숫자로 된 번호여야 해요.';
  if (number.length < 3) return `번호는 세 자리로 써요. 예: ${number.padStart(3, '0')}`;
  if (!title) return '이름이 비어 있어요.';
  if (!/^[가-힣A-Za-z0-9]+$/.test(title)) return '이름에는 한글, 영문, 숫자만 쓸 수 있어요.';
  if (!/^w[0-9]{3}$/.test(weight)) return '무게는 w 뒤에 세 자리로 써요. 예: w090';
  if (!/^w(080|085|090|095|100|105|110|115|120)$/.test(weight)) return '무게는 080부터 120까지 5씩 달라지는 값 가운데 하나여야 해요.';
  if (!/^r[1-4]$/.test(grade)) return '희귀도는 r1(일반), r2(희귀), r3(영웅), r4(전설) 가운데 하나여야 해요.';
  return `파일명을 확인해 주세요. 예: ${EXAMPLE}`;
}

/** `{ id, name, weight, grade, extension }`, or an error that says what to change. */
export function readDollFile(filename) {
  const normal = filename.normalize('NFC'), dot = normal.lastIndexOf('.');
  const name = dot < 0 ? normal : normal.slice(0, dot) + normal.slice(dot).toLowerCase();
  const match = NAME.exec(name);
  if (!match) throw new Error(fault(name));
  const [, number, title, weight, grade, extension] = match, id = Number(number);
  if (!Number.isSafeInteger(id) || id < 1) throw new Error('번호는 1 이상이어야 해요.');
  if (String(id).padStart(3, '0') !== number) throw new Error(`번호 앞의 0이 너무 많아요. ${String(id).padStart(3, '0')}으로 써 주세요.`);
  return { id, name: title, weight: Number(weight) / 100, grade: Number(grade), extension };
}

/** Reads every name of a folder. `known` are the ids in the list already. Adding a doll and
 * replacing one are two different things: neither is ever taken for the other. */
export function readDollFiles(filenames, known, { replace = false } = {}) {
  const dolls = [], errors = [], files = new Map();
  for (const file of filenames) {
    try {
      const doll = readDollFile(file), { id } = doll, before = files.get(id);
      if (before) throw new Error(`${before}와 번호가 같아요. 한 번호에는 한 장만 넣어 주세요.`);
      files.set(id, file.normalize('NFC'));
      if (!replace && id <= RESERVED) throw new Error(`001~${String(RESERVED).padStart(3, '0')}번은 처음부터 있던 인형 번호예요. 새 인형은 016번부터 써 주세요.`);
      if (!replace && known.has(id)) throw new Error(`${id}번은 이미 등록한 인형이에요. 새 번호를 쓰거나, 고치려는 것이면 --replace로 실행해 주세요.`);
      if (replace && !known.has(id)) throw new Error(`${id}번은 아직 없는 인형이라 바꿀 수 없어요. 새 인형이면 --replace 없이 실행해 주세요.`);
      dolls.push({ file, ...doll });
    } catch (error) { errors.push({ file: file.normalize('NFC'), message: error.message }); }
  }
  return { dolls: dolls.sort((a, b) => a.id - b.id), errors };
}
