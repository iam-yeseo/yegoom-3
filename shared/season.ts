/** Season 1: ten places on the shelf, filled one episode at a time. List a finished episode here,
 * and the types point at the rest it needs: its facts and hints (shared/case.ts), its judge
 * (worker/cases), its shortest time (worker/escape-pace.ts), its sounds and its screen (src/escape).
 * Saves use the ids. 1 to 10 were the retired season's, whose records stay in the database. */
export const season = { title: '모루 씨, 사망하셨습니다', length: 10 } as const;

export interface Chapter {
  id: number;
  title: string;
  hook: string;
  minutes: string;
  /** public/escape/art; the shelf uses `<cover>-thumb`. */
  cover: string;
  coverAlt: string;
  /** The button that begins it, then the hour and the place shown on its door. */
  enter: string; clock: string; place: string;
}
export const chapters = [
  { id: 101, title: '고인 오셨어요?', minutes: '10~20', cover: 'c1-cover', coverAlt: '자기 영정 앞에 선 배달부 모루', enter: '빈소 들어가기', clock: '23:50', place: '영영상조 1호 빈소',
    hook: '마지막 배달지는 빈소, 영정 속 얼굴은 나. 문은 새벽 6시에만 열린다. 친구 셋은 뭔가를 숨기고 있다.' },
  { id: 102, title: '안치실에서는 조용히', minutes: '15~25', cover: 'c2-cover', coverAlt: '촛불을 들고 어두운 지하 복도를 살금살금 걷는 모루', enter: '지하로 내려가기', clock: '00:30', place: '영영상조 지하 안치실',
    hook: '고인은 이 건물을 나갈 수 없다. 짐은 나갈 수 있다. 불은 두 개까지, 고이 실장은 가장 나중에 켜진 불로 온다.' },
  { id: 103, title: '유품 정리 중입니다', minutes: '20~30', cover: 'c3-cover', coverAlt: '거실 방송 무대 위에 값표를 달고 앉은 모루와 다담아 반장, 카메라 뒤의 친구 셋', enter: '상자 열기', clock: '01:10', place: '모루의 집',
    hook: '내 집이 새벽 라이브 방송에서 통째로 팔린다. 마지막 상품은 나. 칭찬을 받을수록 비싸지고, 비싸지면 팔린다.' },
] as const satisfies readonly Chapter[];
export type Episode = typeof chapters[number]['id'];

export const chapterOf = (id: Episode): Chapter & { id: Episode } => chapters.find(c => c.id === id)!;
export const numberOf = (id: number) => id - 100;
/** The episode after this one, once it is out. */
export const following = (id: Episode) => chapters.find(c => c.id > id);
