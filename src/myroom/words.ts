const HANGUL = 0xac00, RIEUL = 8;
/** The final consonant of the last letter: 0 when it has none. */
function ending(word: string) {
  const code = word.charCodeAt(word.length - 1) - HANGUL;
  return code >= 0 && code < 11172 ? code % 28 : 0;
}
/** "소파를", "책상을" */
export const object = (word: string) => word + (ending(word) ? '을' : '를');
/** "소파는", "책상은" */
export const topic = (word: string) => word + (ending(word) ? '은' : '는');
/** "소파로", "스툴로", "진열장으로" */
export const toward = (word: string) => word + (ending(word) && ending(word) !== RIEUL ? '으로' : '로');
