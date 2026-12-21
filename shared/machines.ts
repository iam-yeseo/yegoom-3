// Operations are small integers so a complete attempt fits in one signed-in or guest request.
// Both the browser and the Worker simulate the same legal moves from the same starting setup.
export type Kind =
  | 'sort'
  | 'clock'
  | 'path'
  | 'pump'
  | 'pipe'
  | 'dew'
  | 'radio'
  | 'echo'
  | 'pulse'
  | 'yard'
  | 'scale'
  | 'stack'
  | 'pour'
  | 'light'
  | 'wind'
  | 'ice'
  | 'cogs'
  | 'hanoi'
  | 'shadow'
  | 'lamps'
  | 'ropes'
  | 'mirror';
export interface Device {
  kind: Kind;
  v: number;
  start: number[];
  goal: number[];
  items: string[];
  size: number;
  map: string;
  values: number[];
  help: string;
}
export const same = (a: number[], b: number[]) => a.length === b.length && a.every((n, i) => n === b[i]);
const seq = (n: number) => Array.from({ length: n }, (_, i) => i);
export const arrows = ['↑', '→', '↓', '←'];
export const mod = (x: number, n: number) => ((x % n) + n) % n;
export const times = [
  [9, 20],
  [7, 40],
  [10, 15],
  [2, 35],
];
export const radioBands = [
  [964, 5],
  [971, 3],
  [958, 6],
  [962, 4],
];
export const rhythms = [
  [0, 2, 1, 0],
  [1, 2, 0, 1],
  [2, 0, 1, 2],
  [1, 0, 2, 0],
];
export const signs = [
  [0, 1, 1, 0],
  [1, 0, 0, 1],
  [1, 1, 0, 1],
  [0, 0, 1, 0],
];
export const patterns = [
  [2, 0, 1],
  [1, 2, 0],
  [0, 2, 1],
  [2, 1, 0],
];
export const permutations = [
  [2, 0, 3, 1],
  [1, 3, 0, 2],
  [3, 2, 0, 1],
  [1, 0, 3, 2],
];
export const dial = (n: number) => (n || 12) + '시';
export const direction = (from: number, to: number, n: number) =>
  [-n, 1, n, -1].findIndex(
    (d) => from + d === to && (Math.abs(d) > 1 || Math.floor(from / n) === Math.floor(to / n)),
  );
export function step(cell: number, dir: number, n: number) {
  const next = cell + [-n, 1, n, -1][dir];
  return next < 0 || next >= n * n || direction(cell, next, n) < 0 ? -1 : next;
}

export function make(kind: Kind, seed: number, ep: number, salt: number): Device {
  const v = mod(seed + salt + ep * 3, 4);
  const d: Device = { kind, v, start: [], goal: [], items: [], size: 3, map: '', values: [], help: '' };
  const party = ep === 10;
  switch (kind) {
    case 'sort':
      d.items =
        ep === 1
          ? ['moon', 'cloud', 'heart']
          : ep === 2
            ? ['sprout', 'bud', 'tulip']
            : ep === 3
              ? ['shell', 'pearl', 'fish']
              : ep === 4
                ? ['pine', 'peak', 'star']
                : ['s-cake', 's-beacon', 's-balloon', 's-gearwheel'];
      d.start = seq(d.items.length);
      d.goal = ep === 2 ? [0, 1, 2] : d.items.length === 4 ? permutations[v] : patterns[v];
      if (ep === 2) d.start = patterns[v];
      d.help = '두 그림을 차례로 누르거나 끌어다 놓으면 자리가 바뀌어.';
      break;
    case 'clock':
      d.start = [0, 0];
      d.goal = times[v].map((x, i) => (i ? x / 5 : x));
      d.help = '바늘 끝을 끌거나 조절 버튼으로 시간을 맞춰.';
      break;
    case 'path': {
      d.size = ep === 1 ? 3 : party ? 5 : 4;
      const grid =
        d.size === 3
          ? ['S..', '#..', '#.E']
          : party
            ? ['S....', '...#.', '.....', '..#..', '....E']
            : ['S...', '....', '....', '#..E'];
      d.map = grid.map((row) => (v % 2 ? [...row].reverse().join('') : row)).join('');
      d.start = [d.map.indexOf('S')];
      d.goal = [d.map.indexOf('E')];
      d.help = '별에서 달까지 빈칸을 모두 한 번씩 지나가. 선을 긋거나 이웃 칸을 눌러.';
      break;
    }
    case 'pump':
      d.start = [0];
      d.goal = [ep === 2 ? 3 + v : 6 + v];
      d.size = 12;
      d.help = '누르고 있으면 눈금이 올라가. 금빛 구간에서 손을 떼. 짧게 누르면 한 칸씩 움직여.';
      break;
    case 'pipe':
      d.start = [
        [1, 3, 2],
        [2, 1, 3],
        [0, 2, 1],
        [3, 0, 1],
      ][v];
      d.goal = [2, 0, 1];
      d.help = '굽은 조각을 돌려 왼쪽 아래에서 오른쪽 아래까지 연결해.';
      if (ep === 4) {
        d.values = [1];
        d.help += ' 번호가 하나 큰 조각도 함께 돌아가.';
      }
      break;
    case 'dew':
      d.start = Array(9).fill(0);
      d.goal = seq(9).map((i) =>
        Number(
          [
            [0, 2, 4, 7],
            [1, 3, 5, 7],
            [0, 4, 5, 8],
            [1, 2, 4, 6],
          ][v].includes(i),
        ),
      );
      d.help = '맺힌 이슬과 같은 자리를 눌러 불을 켜.';
      break;
    case 'radio':
      d.start = [950, 0];
      d.goal = radioBands[v];
      d.help = '주파수와 안테나를 따로 조절해. 수신율이 높을수록 파형이 또렷해져.';
      break;
    case 'echo':
      d.items = ['낮게', '중간', '높게'];
      d.goal = ep === 9 ? [...rhythms[v], v % 3].reverse() : rhythms[v];
      d.help =
        ep === 9
          ? '커튼 뒤 반사음은 끝에서 처음으로 돌아와.'
          : '재생한 네 음을 같은 순서로 들려줘. 빛을 보고 따라 해도 돼.';
      break;
    case 'pulse':
      d.items = ['짧게', '길게'];
      d.goal = signs[v];
      d.help = '통신키를 짧게 또는 길게 눌러. 게이지가 금빛이 되면 긴 신호야.';
      break;
    case 'yard':
      // 4x4 board. Positive length is horizontal, negative is vertical. The red coach exits on row two.
      d.size = 4;
      d.values = [2, -2, 2, -2, 2];
      d.start = [
        [4, 2, 8, 7, 13],
        [4, 2, 8, 7, 12],
        [4, 6, 8, 3, 12],
        [4, 6, 8, 3, 13],
      ][v];
      d.goal = [6];
      d.help = '같은 선로 안에서 객차를 밀어 빨간 칸을 오른쪽 출구로 보내. 객차를 고르고 화살표로도 밀 수 있어.';
      break;
    case 'scale':
      d.values = party ? [1, 3, 5, 8, 13, 21] : ep === 7 ? [2, 3, 5, 7, 11] : [1, 2, 3, 5, 8];
      d.goal = party
        ? [
            [9, 4],
            [11, 4],
            [7, 4],
            [16, 4],
          ][v]
        : ep === 7
          ? [
              [6, 3],
              [9, 3],
              [10, 3],
              [8, 3],
            ][v]
          : [
              [7, 2],
              [6, 2],
              [4, 2],
              [10, 2],
            ][v];
      d.start = d.values.map(() => 0);
      d.help = '추를 저울로 끌거나 누르면 받침 → 왼쪽 → 오른쪽 순서로 옮겨져. 지정한 개수로 수평을 맞춰.';
      break;
    case 'stack':
      d.items = ['딸기', '레몬', '소다'];
      d.goal = [...patterns[v], patterns[v][0]];
      d.help = '맛을 누르면 케이크가 한 층씩 쌓여. 맨 아래층부터 시작해.';
      break;
    case 'pour':
      d.values = ep === 5 ? [8, 5, 3] : [12, 7, 5];
      d.start = [d.values[0], 0, 0];
      d.goal = (
        ep === 5
          ? [
              [4, 4, 0],
              [2, 5, 1],
              [3, 2, 3],
              [6, 2, 0],
            ]
          : [
              [6, 6, 0],
              [1, 6, 5],
              [8, 4, 0],
              [2, 5, 5],
            ]
      )[v];
      d.help = '출발 통과 도착 통을 차례로 고르거나 끌어 부어. 한쪽이 비거나 가득 차야 멈춰.';
      break;
    case 'light':
      d.start = [0];
      d.goal = [[6], [3], [7], [5]][v];
      d.size = 8;
      d.help = '등대 손잡이를 돌려 흩어진 빛을 한 줄로 모아. 영롱한 빛이 겹치면 고정해.';
      break;
    case 'wind':
    case 'ice': {
      d.size = 5;
      const grids =
        kind === 'ice'
          ? party
            ? ['S..#.', '#....', '.....', '.#...', '.E#..']
            : ['S....', '.#...', '.#..#', '#...E', '.....']
          : ep === 6
            ? ['S.↓..', '.##..', '→....', '.#.#.', '..#.E']
            : ['S..↓.', '.#.#.', '.→.#.', '#..↑.', '..#.E'];
      d.map = grids.map((row) => (v % 2 ? [...row].reverse().join('').replace('→', '←') : row)).join('');
      if (v > 1)
        d.map = d.map
          .split('')
          .reverse()
          .map((x) => (arrows.includes(x) ? arrows[(arrows.indexOf(x) + 2) % 4] : x))
          .join('');
      d.start = [d.map.indexOf('S')];
      d.goal = [d.map.indexOf('E')];
      d.help =
        kind === 'ice'
          ? '한 번 밀면 벽을 만날 때까지 미끄러져. 보석을 달 위에 멈춰 줘.'
          : '돛을 조종해 달까지 가자. 바람 칸을 밟으면 화살표 쪽 끝까지 떠밀려.';
      break;
    }
    case 'lamps':
      d.size = party ? 4 : 3;
      d.goal = Array(d.size * d.size).fill(1);
      d.start = [...d.goal];
      d.help = '누른 전구와 상하좌우 전구가 함께 바뀌어. 전부 켜자.';
      if (ep === 9) {
        d.values = [1];
        d.help = '대각선으로 이어진 조명이야. 누른 전구와 대각선 이웃을 뒤집어 전부 켜자.';
      }
      for (const i of party
        ? [
            [0, 2, 6, 9, 11, 14],
            [2, 4, 5, 6, 11, 13, 15],
            [0, 3, 5, 8, 10, 12],
            [1, 4, 7, 8, 9, 14],
          ][v]
        : [
            [1, 3, 6, 7],
            [0, 1, 2, 5, 7],
            [0, 2, 3, 7],
            [1, 2, 4, 6, 8],
          ][v])
        d.start = move(d, d.start, i)!;
      break;
    case 'cogs':
    case 'ropes':
      d.size = kind === 'ropes' ? 5 : 6;
      d.start = kind === 'ropes' ? [0, 2, 1, 3] : [0, 1, 3];
      d.goal =
        kind === 'ropes'
          ? [
              [4, 2, 1, 0],
              [3, 1, 0, 2],
              [1, 4, 3, 2],
              [3, 0, 2, 1],
            ][v]
          : [
              [3, 0, 2],
              [4, 3, 2],
              [1, 2, 4],
              [5, 3, 1],
            ][v];
      if (ep === 8) {
        d.start.push(2);
        d.goal.push((v + 3) % 6);
      }
      if (ep === 6)
        d.goal = [
          [1, 0, 3],
          [0, 1, 2],
          [5, 1, 4],
          [5, 2, 1],
        ][v];
      d.help =
        kind === 'ropes'
          ? '누르거나 아래로 당겨. 내 숫자는 커지고 오른쪽 이웃은 줄어들어. 끝을 넘으면 반대편으로 돌아와.'
          : '한 톱니를 돌리면 양옆이 반대로 돌아가. 금색 점에 홈을 맞춰.';
      break;
    case 'hanoi':
      d.size = party ? 4 : 3;
      d.start = Array(d.size).fill(v % 3);
      d.goal = Array(d.size).fill((v + (v > 1 ? 2 : 1)) % 3);
      d.help = '기둥끼리 끌거나 차례로 눌러 맨 위 원판을 옮겨. 작은 원판 위에 큰 원판은 올릴 수 없어.';
      break;
    case 'shadow':
      d.size = 4;
      d.start = [0, 0, 0];
      d.values = [0x2130, 0x024c, 0x0640];
      d.goal = [
        [3, 1, 2],
        [1, 2, 1],
        [2, 1, 3],
        [1, 3, 2],
      ][v];
      d.help = '필름을 돌려 그림자를 본과 맞춰. 빛이 두 번 겹친 곳은 지워져.';
      break;
    case 'mirror':
      d.size = 5;
      d.values = ep === 6 ? [11, 6, 8, 18, 16, 21, 13] : [11, 1, 3, 18, 16, 21, 5, 9, 19, 20];
      d.start = d.values.map((_, i) => Number((i * 5 + v * 3) % 7 > 2));
      d.start[0] = 1;
      d.start[1] = 1;
      d.start[2] = 0;
      if (ep === 10) {
        d.values = [11, 6, 9, 19, 17, 22, 2, 12, 23, 15, 5];
        d.start = [1, 1, 0, 1, 0, 1, v % 2, Number(v > 1), 0, v % 2, 1];
      }
      d.help = '거울을 눌러 빛을 꺾어. 먼저 빛이 닿은 거울부터 살펴봐.';
      break;
  }
  return d;
}

// A board stores only current physical positions. Never accept arbitrary terminal positions.
export function cars(d: Device, state: number[]) {
  return d.values.map((length, i) => seq(Math.abs(length)).map((j) => state[i] + (length < 0 ? 4 : 1) * j));
}
export function shade(d: Device, state: number[]) {
  return d.values.reduce((mask, value, i) => {
    for (let j = 0; j < state[i]; j++) {
      let turned = 0;
      for (let cell = 0; cell < 16; cell++)
        if (value & (1 << cell)) turned |= 1 << ((cell % 4) * 4 + 3 - Math.floor(cell / 4));
      value = turned;
    }
    return mask ^ value;
  }, 0);
}
export function beam(d: Device, state: number[]) {
  let pos = 10,
    dir = 1;
  const path = [pos],
    big = d.values.length > 7;
  for (let i = 0; i < 100; i++) {
    const mirror = d.values.indexOf(pos);
    if (mirror !== -1) dir = state[mirror] ? 3 - dir : dir ^ 1;
    pos = step(pos, dir, 5);
    if (pos < 0) break;
    path.push(pos);
  }
  const pins = d.values.length === 11 ? [7, 14, 21] : big ? [1, 16, 24] : [6, 14];
  return { path, pins, hit: pins.every((n) => path.includes(n)) };
}
export const level = (d: Device, s: number[]) =>
  s.reduce((total, n, i) => total + d.values[i] * (n === 1 ? 1 : n === 2 ? -1 : 0), 0);
export function move(d: Device, state: number[], a: number): number[] | null {
  if (!Number.isInteger(a) || a < 0 || a > 1999) return null;
  let i = Math.floor(a / 10),
    j = a % 10;
  const s = state.slice(),
    n = s.length;
  switch (d.kind) {
    case 'sort':
      if (i >= n || j >= n || i === j) return null;
      [s[i], s[j]] = [s[j], s[i]];
      break;
    case 'clock':
      if (a >= 24) return null;
      s[Math.floor(a / 12)] = a % 12;
      break;
    case 'path':
      if (a >= d.map.length || s.includes(a) || d.map[a] === '#' || direction(s[n - 1], a, d.size) < 0) return null;
      s.push(a);
      break;
    case 'pump':
    case 'light':
      if (a > d.size) return null;
      s[0] = a;
      break;
    case 'pipe':
    case 'shadow':
      if (a >= n) return null;
      s[a] = (s[a] + 1) % 4;
      if (d.kind === 'pipe' && d.values.length && a + 1 < n) s[a + 1] = (s[a + 1] + 1) % 4;
      break;
    case 'dew':
    case 'mirror':
      if (a >= n) return null;
      s[a] = 1 - s[a];
      break;
    case 'radio':
      if (a >= 950 && a <= 980) s[0] = a;
      else if (a <= 8) s[1] = a;
      else return null;
      break;
    case 'echo':
    case 'pulse':
    case 'stack':
      if (a >= d.items.length || n >= d.goal.length) return null;
      s.push(a);
      break;
    case 'yard': {
      if (i >= n || j > 1) return null;
      const unit = d.values[i] > 0 ? 1 : 4;
      const to = s[i] + (j ? unit : -unit);
      if (to < 0 || to >= 16 || direction(s[i], to, 4) < 0) return null;
      s[i] = to;
      const occupied = cars(d, s);
      if (occupied[i].some((pos) => pos >= 16 || (unit === 1 && Math.floor(pos / 4) !== Math.floor(to / 4))))
        return null;
      if (new Set(occupied.flat()).size !== occupied.flat().length) return null;
      break;
    }
    case 'scale':
      if (i >= n || j > 2) return null;
      s[i] = j;
      break;
    case 'pour': {
      if (i >= n || j >= n || i === j) return null;
      const qty = Math.min(s[i], d.values[j] - s[j]);
      if (!qty) return null;
      s[i] -= qty;
      s[j] += qty;
      break;
    }
    case 'wind':
    case 'ice': {
      if (a > 3) return null;
      let next = step(s[0], a, d.size);
      if (next < 0 || d.map[next] === '#') return null;
      s[0] = next;
      const dir = d.kind === 'ice' ? a : arrows.indexOf(d.map[next]);
      if (dir !== -1)
        for (let k = 0; k < d.size; k++) {
          next = step(s[0], dir, d.size);
          if (next === -1 || d.map[next] === '#') break;
          s[0] = next;
        }
      break;
    }
    case 'lamps':
      if (a >= n) return null;
      for (let k = 0; k < n; k++) {
        const near = d.values.length
          ? Math.abs((k % d.size) - (a % d.size)) === 1 &&
            Math.abs(Math.floor(k / d.size) - Math.floor(a / d.size)) === 1
          : direction(a, k, d.size) >= 0;
        if (a === k || near) s[k] = 1 - s[k];
      }
      break;
    case 'cogs':
    case 'ropes':
      if (a >= n) return null;
      s[a] = (s[a] + 1) % d.size;
      if (a + 1 < n) s[a + 1] = mod(s[a + 1] - 1, d.size);
      if (d.kind === 'cogs' && a > 0) s[a - 1] = mod(s[a - 1] - 1, d.size);
      break;
    case 'hanoi': {
      if (i >= 3 || j >= 3 || i === j) return null;
      const disk = s.indexOf(i),
        dest = s.indexOf(j);
      if (disk < 0 || (dest !== -1 && dest < disk)) return null;
      s[disk] = j;
      break;
    }
  }
  return same(s, state) ? null : s;
}
export function solved(d: Device, s: number[]) {
  switch (d.kind) {
    case 'path':
      return s.length === d.map.replaceAll('#', '').length && s.at(-1) === d.goal[0];
    case 'mirror':
      return beam(d, s).hit;
    case 'yard':
      return s[0] === d.goal[0];
    case 'scale':
      return level(d, s) === d.goal[0] && s.filter(Boolean).length === d.goal[1];
    case 'shadow':
      return shade(d, s) === shade(d, d.goal);
    default:
      return same(s, d.goal);
  }
}
export function replay(d: Device, actions: number[]) {
  let s = d.start;
  for (const a of actions) {
    const t = move(d, s, a);
    if (!t) return null;
    s = t;
  }
  return s;
}
