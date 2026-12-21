import type { Episode, EscapeRun } from '../shared/escape';
import { available, isLast, machineFor, scenes } from '../shared/season';
import { type Kind, replay, solved } from '../shared/machines';
import { demos } from './demos';

const hints: Record<Kind, [string, string]> = {
  sort: ['그림을 눌러 직접 자리를 바꿀 수 있어.', '순서가 맞는 첫 칸부터 하나씩 고정하고 나머지 두 칸을 바꿔 봐.'],
  clock: ['가방에 시각을 알려 주는 쪽지가 있어.', '짧은 바늘은 시, 긴 바늘의 눈금 하나는 5분이야.'],
  pump: ['손가락으로 누르고 있다가 빛나는 눈금에서 놓아 봐.', '목표보다 한두 칸 앞서 놓고 짧게 눌러서 채워도 돼.'],
  path: [
    '달은 마지막 칸이야. 빈 바닥을 전부 지나야 해.',
    '가장자리부터 걸어 봐. 마지막에 빈칸이 주머니처럼 갇히지 않게 해.',
  ],
  pipe: ['왼쪽 아래의 첫 조각을 먼저 맞춰 봐.', '아래에서 위로 올라간 뒤, 가로로 건너 다시 내려오는 길이야.'],
  dew: ['유리 종의 물방울이 어디에 있었지?', '가방 속 그림에서 이슬이 있는 네 칸만 밝혀.'],
  radio: ['편성표에는 숫자가 두 개 적혀 있어.', '주파수를 먼저 맞춘 다음 안테나를 한 칸씩 올려 수신율을 확인해.'],
  echo: [
    '소리를 끄고도 빛나는 건반을 따라 할 수 있어.',
    '몇 번이고 다시 들을 수 있어. 무대에서는 끝음부터, 바다에서는 첫 음부터 쳐 봐.',
  ],
  pulse: ['긴 선은 조금 오래 눌러야 해.', '짧은 점과 긴 선은 통신키 아래 버튼으로도 입력할 수 있어.'],
  yard: [
    '빨간 객차의 오른쪽 두 칸을 비워야 해.',
    '세로 칸들을 아래로 내려 봐. 밑에 가로칸이 걸리면 왼쪽으로 밀어.',
  ],
  scale: [
    '오른쪽에는 이미 추가 하나 올라가 있어.',
    '왼쪽이 너무 무거우면 가벼운 추를 오른쪽에 놓아 차이를 줄여 봐.',
  ],
  stack: ['주문 장부의 첫 손님이 맨 아래야.', '세 가지 맛 위에 첫 손님이 주문한 맛을 한 번 더 얹어.'],
  pour: [
    '가장 큰 통에서 작은 통으로 부어 시작해 봐.',
    '가득 찬 작은 통을 비운 뒤 가운데 통에 남은 소량을 옮기면 눈금 없이도 잴 수 있어.',
  ],
  light: ['손잡이를 돌리면서 두 줄기 사이의 간격을 봐.', '두 원이 완전히 겹치면 금빛으로 빛나.'],
  wind: [
    '바람이 부는 칸에 닿으면 벽이나 가장자리까지 밀려가.',
    '바람을 피해 가는 길도 괜찮아. 먼저 목적지와 같은 줄에 서 보자.',
  ],
  ice: [
    '멈추려면 벽이 필요해. 도착점을 그냥 통과할 수도 있어.',
    '달 옆 벽에서 거꾸로 길을 찾아봐. 막다른 곳에 일부러 부딪혀야 해.',
  ],
  lamps: [
    '같은 칸을 두 번 뒤집으면 원래대로야. 누르는 순서도 상관없어.',
    '첫 줄을 정하면 그 아래 줄에서 꺼진 전구 바로 아래만 눌러 한 줄씩 내려와.',
  ],
  cogs: [
    '끝에 있는 톱니를 건드리면 이웃 한 개만 따라와.',
    '먼저 양쪽 끝을 맞춰. 세 개를 왼쪽부터 한 번씩 돌리면 가운데만 한 칸 뒤로 가.',
  ],
  ropes: ['오른쪽 줄을 당겨도 왼쪽에는 영향이 없어.', '왼쪽부터 목표 눈금까지 맞춘 뒤 다음 줄로 넘어가.'],
  hanoi: [
    '제일 큰 원판을 옮길 때 나머지는 전부 빈 기둥에 모여 있어야 해.',
    '원판이 홀수 장이면 첫 원판을 목적지로, 짝수 장이면 경유지로 옮겨 봐.',
  ],
  shadow: [
    '세 필름을 겹쳤을 때 한 번 또는 세 번 가려지는 부분만 어두워져.',
    '모서리에 있는 무늬부터 비교해. 한 필름만 바꾸면 어떤 칸이 바뀌는지 보여.',
  ],
  mirror: [
    '금빛 광선이 모든 수정을 지나가야 해.',
    '반사된 선을 따라가. 직선으로 이어질 수 있는 수정에서 반대로 생각해도 좋아.',
  ],
};

export function operate(
  ep: Episode,
  run: EscapeRun,
  input: Record<string, unknown>,
  now: number,
  reject: (code: string, msg: string) => never,
): EscapeRun {
  const w = run.workshop!;
  const p = scenes[ep].find((s) => s.id === input.station);
  if (!p || w.completed.includes(p.id) || !available(p, w))
    return reject('INVALID_ACTION', '먼저 연결된 장치를 확인해 줘.');
  const d = machineFor(ep, w, p);
  const next = { ...run, revision: run.revision + 1 };
  if (input.type === 'advice' && d) {
    const lines = w.tips[p.id]?.lines ?? [];
    if (lines.length >= 3) return reject('INVALID_ACTION', '모든 힌트를 확인했어요.');
    const demo = lines.length === 2 ? demos[d.kind + ep][d.v] : undefined;
    const extra =
      ep === 9 && d.kind === 'lamps'
        ? '모서리와 가운데는 한 묶음, 나머지 네 칸은 다른 묶음이야. 한 묶음씩 켜 봐.'
        : ep === 8 && d.kind === 'cogs'
          ? '맨 왼쪽을 얼마나 돌릴지 정해. 왼쪽부터 다음 톱니를 돌려 앞 칸을 맞추고 마지막까지 확인해.'
          : ep === 4 && d.kind === 'pipe'
            ? '1번부터 차례로 맞춰. 2번을 돌려도 1번은 그대로야.'
            : null;
    const tip = {
      lines: [
        ...lines,
        ((lines.length === 1 && extra) || hints[d.kind][lines.length]) ??
          '정답 시범을 재생하면 이 판의 처음부터 한 수씩 보여 줄게. 마지막에 직접 확인해 줘.',
      ],
      demo,
    };
    return { ...next, hints: run.hints + 1, workshop: { ...w, tips: { ...w.tips, [p.id]: tip } } };
  }
  if (input.type !== 'operate' || !Array.isArray(input.moves) || input.moves.length > 160)
    return reject('INVALID_ACTION', '장치를 다시 확인해 줘.');
  if (d) {
    const end = replay(d, input.moves);
    if (!end || !solved(d, end)) return reject('WRONG', '아직 맞지 않아. 한 수 되돌리거나 단서를 다시 봐.');
  } else if (input.moves.length) return reject('INVALID_ACTION', '조사할 물건을 다시 골라 줘.');
  const done = isLast(ep, p);
  return {
    ...next,
    workshop: { ...w, completed: [...w.completed, p.id] },
    phase: done ? 'done' : 'chest',
    finished: done ? now : null,
  };
}
