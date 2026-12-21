import { scripts } from './episodes';
import type { Adventure, Clue, Episode, EscapeRun, Phase } from '../../shared/escape';

export type RoomId = 'front' | 'back';
export type Station = Clue | 'chest' | 'gate' | 'plant' | 'basket' | 'press' | 'clock' | 'exit' | 'return';
export type Spot = { id: Station; label: string; x: number; y: number; art: string; clue?: Clue };
// Percent coordinates on the two 3:2 paintings. Interaction tests use the floor at the object's base.
const pilot: Record<RoomId, Spot[]> = {
  front: [
    { id: 'desk', x: 22, y: 26, label: '접수 책상', art: 'journal', clue: 'desk' },
    { id: 'gate', x: 50, y: 19, label: '초록 문', art: 'gate' },
    { id: 'slip', x: 90, y: 28, label: '창가 소포', art: 'parcels', clue: 'slip' },
    { id: 'post', x: 7, y: 50, label: '빨간 우체통', art: 'post', clue: 'post' },
    { id: 'chest', x: 91, y: 53, label: '파란 상자', art: 'chest' },
    { id: 'plant', x: 8, y: 82, label: '창가 화분', art: 'heart' },
    { id: 'basket', x: 92, y: 84, label: '두루마리', art: 'letter' },
  ],
  back: [
    { id: 'clock', x: 11, y: 16, label: '괘종시계', art: 'clock' },
    { id: 'scope', x: 50, y: 18, label: '망원경', art: 'scope', clue: 'scope' },
    { id: 'press', x: 85, y: 19, label: '우표 기계', art: 'press' },
    { id: 'parcels', x: 7, y: 48, label: '리본 소포', art: 'parcels', clue: 'parcels' },
    { id: 'exit', x: 92, y: 48, label: '별 문', art: 'lock' },
    { id: 'atlas', x: 11, y: 77, label: '별자리 책', art: 'journal', clue: 'atlas' },
    { id: 'plane', x: 93, y: 82, label: '종이비행기', art: 'plane', clue: 'plane' },
    { id: 'return', x: 50, y: 92, label: '접수실로', art: 'gate' },
  ],
};
// Named stations share their save IDs, but the art and touch targets are episode-specific.
function layout(episode: Adventure, front: [number, number][], back: [number, number][]) {
  function position(room: RoomId, coordinates: [number, number][]) {
    return pilot[room].map((source, i) => {
      const [art, label] = scripts[episode].spots[source.id];
      const [x, y] = coordinates[i]!;
      return { ...source, art, label, x, y };
    });
  }
  return { front: position('front', front), back: position('back', back) };
}
export const layouts = {
  1: pilot,
  2: layout(2, [[21,24],[50,19],[78,22],[9,55],[90,52],[8,83],[92,82]],
    [[14,17],[50,19],[86,18],[7,49],[92,48],[11,80],[91,80],[50,92]]),
  3: layout(3, [[22,27],[50,20],[78,26],[7,51],[90,52],[8,82],[91,84]],
    [[12,16],[49,15],[87,20],[7,47],[92,48],[11,78],[91,81],[50,92]]),
  4: layout(4, [[21,24],[50,19],[77,27],[7,51],[91,52],[9,82],[91,84]],
    [[13,19],[50,15],[87,20],[8,49],[92,48],[10,82],[94,83],[50,92]]),
};
export function spotOf(id: Station, episode: Episode = 1) {
  const rooms = layouts[episode as keyof typeof layouts];
  return [...rooms.front, ...rooms.back].find(s => s.id === id)!;
}
export function saveKey(key: string, episode: Episode) {
  return 'escape.' + key + (episode === 1 ? '' : '.' + episode);
}
export const tasks: Record<Phase, string> = {
  chest: '파란 상자의 자물쇠 열기', gate: '편지를 챙겨 초록 문 열기', press: '세 소포를 대조해 우표 만들기',
  clock: '별이 뜨는 시각 맞추기', stamp: '가방에서 우표 붙이기', exit: '별길을 따라 탈출하기', done: '배달 완료',
};
export const workshopOpen = (r: EscapeRun) => r.phase !== 'chest' && r.phase !== 'gate';
export const scopeOpen = (r: EscapeRun) => ['stamp', 'exit', 'done'].includes(r.phase);
export function visited(spot: Spot, run: EscapeRun) {
  if (spot.clue) return run.found.includes(spot.clue);
  if (spot.id === 'chest') return run.phase !== 'chest';
  if (spot.id === 'press') return ['clock', 'stamp', 'exit', 'done'].includes(run.phase);
  if (spot.id === 'clock') return scopeOpen(run);
  return false;
}
export const art = (name: string) => '/escape/art/' + name + '.webp';
