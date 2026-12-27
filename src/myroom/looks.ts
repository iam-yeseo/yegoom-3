/** What can be chosen besides furniture. The keys are also the file names of the pictures. */
export const characters = {
  girl: '별핀 앞치마', mint: '민트 후드', bunny: '토끼 잠옷', frog: '개구리 우비',
  puff: '만두머리', baker: '붕어빵 사장', detective: '꼬마 탐정', cat: '보라 고양이',
};
export const wallpapers = { cream: '크림', milk: '우유', stripe: '줄무늬', sky: '하늘', star: '별밤', butter: '버터' };
export const floorings = { wood: '마루', check: '체크', mint: '민트', choco: '초코', cloud: '구름', lawn: '잔디' };

export interface Look {
  who: keyof typeof characters;
  paper: keyof typeof wallpapers;
  floor: keyof typeof floorings;
}
export const plain: Look = { who: 'girl', paper: 'cream', floor: 'wood' };

/** A saved look, with anything unknown put back to what every room begins with. */
export function readLook(saved: unknown): Look {
  const { who, paper, floor } = (saved ?? {}) as Partial<Record<keyof Look, string>>;
  const known = <T extends object>(from: T, key: string | undefined, fallback: keyof T) =>
    key !== undefined && Object.hasOwn(from, key) ? key as keyof T : fallback;
  return { who: known(characters, who, plain.who), paper: known(wallpapers, paper, plain.paper), floor: known(floorings, floor, plain.floor) };
}
