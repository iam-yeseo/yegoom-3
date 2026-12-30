const HANGUL = 0xac00, RIEUL = 8;
/** The final consonant of the last letter: 0 when it has none. */
function ending(word: string) {
  const code = word.charCodeAt(word.length - (word.endsWith(')') ? 2 : 1)) - HANGUL;
  return code >= 0 && code < 11172 ? code % 28 : 0;
}
/** Said wherever it is told what became of a photo while the frame waits in the cabinet: nobody else sees it there. */
export const PUT_AWAY = '액자를 보관했어요.\n지금은 다른 플레이어에게 사진이 보이지 않아요.';
/** "의사가", "곰이" */
export const subject = (word: string) => word + (ending(word) ? '이' : '가');
/** "소파를", "책상을" */
export const object = (word: string) => word + (ending(word) ? '을' : '를');
/** "소파는", "책상은" */
export const topic = (word: string) => word + (ending(word) ? '은' : '는');
/** "의사와", "곰과" */
export const and = (word: string) => word + (ending(word) ? '과' : '와');
/** "소파로", "스툴로", "진열장으로" */
export const toward = (word: string) => word + (ending(word) && ending(word) !== RIEUL ? '으로' : '로');
