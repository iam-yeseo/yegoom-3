import { gold, num, points, type Subject } from './console';
import { restCard } from './console-rest';
import { KUJI_MAX_SIZE, type KujiPrize } from './kuji';
import type { KujiGrade } from './types';

export const KUJI_GRADES: readonly KujiGrade[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const whole = (value: unknown, max: number) => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;
export const kujiCount = (grades: readonly KujiPrize[]) => grades.reduce((sum, prize) => sum + prize.count, 0);
const free = (id: 'lotto' | 'speetto' | 'slot' | 'tag', max: number) =>
  num(`free.${id}`, '하루 무료', '번', 0, max, { zero: '없음', desc: '날마다 0시에 새로 채워져요' });

/** The shop's products. What was bought or opened before a change keeps the values of that moment. */
export const SHOP_SUBJECTS: Subject[] = [
  { id: 'speetto', name: '스피또', cards: [{ title: '하루 무료 이용', when: 'tomorrow', lines: [free('speetto', 100)] }, restCard('speetto')] },
  { id: 'lotto', name: '데일리 로또', cards: [{ title: '하루 무료 이용', when: 'tomorrow', lines: [free('lotto', 100)] }, restCard('lotto')] },
  { id: 'slot', name: '슬롯머신', cards: [{ title: '하루 무료 이용', when: 'tomorrow', lines: [free('slot', 100)] }, restCard('slot')] },
  { id: 'tag', name: '별명 태그', cards: [{ title: '하루 무료 이용', when: 'tomorrow', lines: [free('tag', 5)] }, restCard('tag')] },
  { id: 'kuji', name: '예굼쿠지', cards: [
    { title: '상품 구성', when: 'board', wide: true, desc: '열려 있는 판은 그대로 두고 다음 판부터 이 구성으로 열려요.', lines: [
      { type: 'table', key: 'kuji.grades', label: '상품 구성',
        rows: value => (value as KujiPrize[]).map(prize => `${prize.grade}상 ${prize.count}장(${[prize.score && `${prize.score}점`, prize.gold && `${prize.gold}G`, prize.lottoTickets && `로또 ${prize.lottoTickets}장`, prize.speettoTickets && `스피또 ${prize.speettoTickets}장`].filter(Boolean).join(' + ') || '꽝'})`),
        valid: value => {
          const grades = value as KujiPrize[];
          if (!Array.isArray(grades) || grades.length !== KUJI_GRADES.length || grades.some((prize, at) => prize?.grade !== KUJI_GRADES[at])) return '상품 구성을 다시 확인해 주세요.';
          if (grades.some(prize => !whole(prize.count, KUJI_MAX_SIZE) || !(prize.score >= 0 && prize.score <= 1000 && Number.isInteger(prize.score * 2)) || !whole(prize.gold, 100_000) || !whole(prize.lottoTickets, 100) || !whole(prize.speettoTickets, 100)))
            return '장수와 상품은 0 이상의 숫자로, 점수는 0.5점 단위로 적어 주세요.';
          const size = kujiCount(grades);
          return size < 50 || size > KUJI_MAX_SIZE ? `한 판은 50장부터 ${KUJI_MAX_SIZE}장까지예요. 지금은 ${size}장이에요.` : null;
        } },
    ] },
    { title: '마지막 한 장', when: 'board', lines: [points('kuji.lastOneScore', '마지막 한 장 점수'), gold('kuji.lastOneGold', '마지막 한 장 골드', 50)] },
    restCard('kuji'),
  ] },
];
