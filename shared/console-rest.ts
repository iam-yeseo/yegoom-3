import type { RestGame } from './balance';
import { flag, type Card } from './console';

/** The same three switches on every game's own screen. The days themselves are on the 쉬는 날 screen. */
export const restCard = (game: RestGame): Card => ({ title: '쉬는 날', when: 'tomorrow', tab: '시간', lines: [
  flag(`rest.games.${game}.weekend`, '주말에 쉬기', { desc: '토요일과 일요일' }),
  flag(`rest.games.${game}.holiday`, '공휴일에 쉬기'),
  flag(`rest.games.${game}.extra`, '직접 고른 날에도 쉬기', { desc: '쉬는 날 메뉴에서 더하고 빼요' }),
] });
