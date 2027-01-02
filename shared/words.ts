/** Korean endings that follow the last sound of the word before them, for texts whose words or numbers change. */
const HANGUL = 0xac00, RIEUL = 8;
/** The final consonant of each digit as it is read (영일이삼사오육칠팔구), then of the signs that end a figure: G is 지, % is 퍼센트. */
const DIGITS = [21, 8, 0, 16, 0, 0, 1, 8, 8, 0];
function last(word: string): number {
  const end = word.replace(/[’”'")\]}]+$/, '').at(-1) ?? '', code = end.charCodeAt(0) - HANGUL;
  return code >= 0 && code < 11172 ? code % 28 : /\d/.test(end) ? DIGITS[Number(end)]! : 0;
}
const PAIRS = [['을', '를'], ['은', '는'], ['이', '가'], ['과', '와'], ['이에요', '예요'], ['으로', '로'], ['이나', '나'], ['이라', '라']] as const;
export type Ending = (typeof PAIRS)[number][1];
/** '250G' + '가', '15점' + '이', '서울' + '로'. */
export function ending(word: string, open: Ending): string {
  const sound = last(word), closed = PAIRS.find(pair => pair[1] === open)![0];
  return sound && !(open === '로' && sound === RIEUL) ? closed : open;
}
export const attach = (word: string, open: Ending): string => word + ending(word, open);
/** The ending a text has after a figure that has just been filled in, put right: '{점수}를 받아요' with 3점 is '3점을 받아요'. */
export function mendEnding(word: string, rest: string): string {
  // The longer endings first: 이에요 must not be read as 이.
  for (const [closed, open] of [...PAIRS].sort((a, b) => b[0].length - a[0].length)) for (const written of [closed, open]) {
    if (rest.startsWith(written) && !/^[가-힣]/.test(rest.slice(written.length))) return ending(word, open) + rest.slice(written.length);
  }
  return rest;
}
