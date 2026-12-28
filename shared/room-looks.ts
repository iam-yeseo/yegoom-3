/** What can be chosen besides furniture. The keys are also the file names of the pictures. */
export const characters = {
  girl: '별핀 앞치마', mint: '민트 후드', bunny: '토끼 잠옷', frog: '개구리 우비',
  puff: '만두머리', baker: '붕어빵 사장', detective: '꼬마 탐정', cat: '보라 고양이',
};
/** What a character of the player's own is put together from: any hair with any clothes and any accessory. */
export const hairs = { bob: '둥근 단발', braids: '양갈래 땋기', curl: '잔곱슬 숏컷', pony: '포니테일' };
export const wears = { sailor: '세일러 셔츠', dungaree: '체크 멜빵', pajama: '별무늬 잠옷', denim: '데님 재킷' };
export const accs = { none: '없음', cherry: '체리 핀', glasses: '동그란 안경', sprout: '새싹 머리띠' };
export const wallpapers = { cream: '크림', milk: '우유', stripe: '줄무늬', sky: '하늘', star: '별밤', butter: '버터',
  cherry: '체리', tile: '타일', moonarch: '아치창', starpanel: '잔별', glass: '유리벽', sage: '세이지' };
export const floorings = { wood: '마루', check: '체크', mint: '민트', choco: '초코', cloud: '구름', lawn: '잔디',
  herring: '헤링본', terrazzo: '테라조', oak: '오크', ink: '카펫', glazed: '벽돌', birch: '자작나무' };

export interface Parts {
  hair: keyof typeof hairs;
  wear: keyof typeof wears;
  acc: keyof typeof accs;
}
export interface Look {
  /** One of the ready-made characters. Kept while `parts` is worn, so that there is one to go back to. */
  who: keyof typeof characters;
  /** The player's own character, or null for the ready-made one. */
  parts: Parts | null;
  paper: keyof typeof wallpapers;
  floor: keyof typeof floorings;
}
export const plain: Look = { who: 'girl', parts: null, paper: 'cream', floor: 'wood' };
export const firstParts: Parts = { hair: 'bob', wear: 'sailor', acc: 'none' };

const known = <T extends object>(from: T, key: unknown, fallback: keyof T) =>
  typeof key === 'string' && Object.hasOwn(from, key) ? key as keyof T : fallback;
/** A saved look, with anything unknown put back to what every room begins with. A part that is
 * gone takes nothing else with it. */
export function readLook(saved: unknown): Look {
  const { who, parts, paper, floor } = (saved ?? {}) as Partial<Record<keyof Look, unknown>>;
  const own = parts && typeof parts === 'object' ? parts as Partial<Record<keyof Parts, unknown>> : null;
  return {
    who: known(characters, who, plain.who),
    parts: own && { hair: known(hairs, own.hair, firstParts.hair), wear: known(wears, own.wear, firstParts.wear), acc: known(accs, own.acc, firstParts.acc) },
    paper: known(wallpapers, paper, plain.paper), floor: known(floorings, floor, plain.floor),
  };
}
