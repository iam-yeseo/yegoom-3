import { useEffect, useRef } from 'react';
import type { RoomLevel } from '../../shared/balance';
import { boxOf, spriteSrc, type SpriteName } from './art';
import { standing, type Person } from './figure';
import { Icon } from './Icons';
import { accs, characters, firstParts, floorings, hairs, wallpapers, wears, type Look, type Parts } from '../../shared/room-looks';

/** The panel under the room while decorating: whom to be, or what the room is made of. */
const people = { who: '완성형', hair: '머리', wear: '옷', acc: '액세서리' };
const rooms = { paper: '벽지', floor: '바닥', size: '크기' };
export type Tab = keyof typeof people | keyof typeof rooms;
export const isPerson = (tab: Tab): tab is keyof typeof people => tab in people;
/** Where the panel opens: at what the character is made of now. */
export const personTab = ({ parts }: Look): Tab => parts ? 'hair' : 'who';
const parts = { hair: hairs, wear: wears, acc: accs };
/** What somebody looks like, in words. */
const wearing = ({ who, parts: own }: Person) => own ? [hairs[own.hair], wears[own.wear], ...own.acc === 'none' ? [] : [accs[own.acc]]].join(' · ') : characters[who];
const keys = <T extends object>(from: T) => Object.keys(from) as (keyof T)[];
const gold = (n: number) => n.toLocaleString('ko-KR') + '골드';

/** A square cut out of larger pictures on top of each other, in the 1254px measure of the artwork. */
function Cut({ pictures, from: [x, y, size], className }: {
  pictures: { src: string; box: readonly [number, number, number, number] }[]; from: [number, number, number]; className: string;
}) {
  const share = (n: number) => 100 * n / size + '%';
  return <span className={`mr-cut ${className}`} aria-hidden="true">
    {pictures.map(({ src, box: [left, top, width, height] }, i) =>
      <img key={i} src={src} alt="" draggable={false} style={{ left: share(left - x), top: share(top - y), width: share(width), height: share(height) }}/>)}
  </span>;
}
/** The first cell of the strips with every pose from the front. */
export function Portrait({ person, close = false, className = '' }: { person: Person; close?: boolean; className?: string }) {
  return <Cut className={className} from={close ? [-108, -288, 216] : [-118, -302, 236]} pictures={standing(person, 's').map(({ name, poses, box: [left, top, width, height] }) =>
    ({ src: spriteSrc(name), box: [left, top, width * poses!.length, height] }))}/>;
}
function Swatch({ name, from }: { name: SpriteName; from: [number, number, number] }) {
  return <Cut className="mr-swatch" pictures={[{ src: spriteSrc(name), box: boxOf(name) }]} from={from}/>;
}
/** One part of a character by itself. */
function Part({ kind, id }: { kind: keyof Parts; id: string }) {
  return <span className="mr-face mr-part" aria-hidden="true">{id === 'none' ? <svg viewBox="0 0 28 28" width="28" height="28"><path d="M14 1.5a12.5 12.5 0 1 1 0 25a12.5 12.5 0 0 1 0-25M5.2 5.2l17.6 17.6"/></svg>
    : <img src={spriteSrc(`part-${kind}-${id}`)} width="64" height="64" alt="" draggable={false}/>}</span>;
}

export function Dress({ tab, look, tiles, levels, level, shop, pending, onTab, onLook, onReset, onTry, onExpand, onCheck, close }: {
  tab: Tab;
  look: Look;
  /** How large the room is now. */
  tiles: number;
  levels: readonly RoomLevel[];
  /** The level this player has reached, from 1. */
  level: number;
  /** Every size is free in the lab and preview. Sales require a confirmed purchase level. */
  shop: 'trial' | 'open' | 'waiting' | 'failed';
  pending: boolean;
  onTab: (tab: Tab) => void;
  onLook: (change: Partial<Look>) => void;
  /** The character is again the one that everybody begins as. */
  onReset: () => void;
  onTry: (tiles: number) => void;
  onExpand: () => void;
  /** Asks the server once more how large the room is. */
  onCheck: () => void;
  close: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => { panel.current!.querySelector<HTMLElement>('[aria-pressed=true]')?.focus({ preventScroll: true }); }, []);
  // The one already chosen may lie outside a row that scrolls.
  useEffect(() => { panel.current!.querySelector('.mr-choices [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [tab]);
  const next = levels[level], price = next?.gold ?? null, trying = shop === 'trial', shut = price === null;
  const person = isPerson(tab), tabs = person ? people : rooms;
  return <section ref={panel} className="mr-sheet mr-dress" aria-label={person ? '캐릭터 고르기' : '방 꾸미기'}>
    <header>
      <div className="mr-tabs">
        {(Object.keys(tabs) as Tab[]).map(key => <button type="button" key={key} aria-pressed={tab === key} onClick={() => onTab(key)}>{(tabs as Record<Tab, string>)[key]}</button>)}
      </div>
      <button type="button" className="mr-close" aria-label="고르기 닫기" onClick={close}><Icon name="close" size={20}/></button>
    </header>
    {tab === 'who' && <ul className="mr-choices mr-cast">
      {keys(characters).map(who => <li key={who}><button type="button" data-who={who} aria-pressed={!look.parts && look.who === who} onClick={() => onLook({ who, parts: null })}>
        <Portrait person={{ who, parts: null }} className="mr-face"/><span>{characters[who]}</span></button></li>)}
    </ul>}
    {(tab === 'hair' || tab === 'wear' || tab === 'acc') && <ul className="mr-choices mr-cast">
      {Object.entries(parts[tab]).map(([id, name]) => <li key={id}><button type="button" data-part={id} aria-pressed={look.parts?.[tab] === id}
        onClick={() => onLook({ parts: { ...look.parts ?? firstParts, [tab]: id } })}>
        <Part kind={tab} id={id}/><span>{name}</span></button></li>)}
    </ul>}
    {person && <div className="mr-now">
      <span>{wearing(look)}</span>
      <button type="button" onClick={onReset}>처음 모습으로</button>
    </div>}
    {tab === 'paper' && <ul className="mr-choices mr-stuff">
      {keys(wallpapers).map(paper => <li key={paper}><button type="button" data-paper={paper} aria-pressed={look.paper === paper} onClick={() => onLook({ paper })}>
        <Swatch name={`walls-${paper}-8`} from={[668, 252, 342]}/><span>{wallpapers[paper]}</span></button></li>)}
    </ul>}
    {tab === 'floor' && <ul className="mr-choices mr-stuff">
      {keys(floorings).map(floor => <li key={floor}><button type="button" data-floor={floor} aria-pressed={look.floor === floor} onClick={() => onLook({ floor })}>
        <Swatch name={`floor-${floor}-8`} from={[485, 690, 280]}/><span>{floorings[floor]}</span></button></li>)}
    </ul>}
    {tab === 'size' && <>
      <ol className="mr-choices mr-sizes">
        {levels.map((one, i) => {
          const own = trying ? one.tiles === tiles : i + 1 === level, half = 14 + 2 * i;
          const inside = <>
            <svg viewBox="0 0 52 32" aria-hidden="true"><path d={`M26 ${16 - half * .58}L${26 + half} 16L26 ${16 + half * .58}L${26 - half} 16Z`}/></svg>
            <strong>{i + 1}단계</strong><span>{one.tiles}×{one.tiles}칸</span>
            <small>{trying ? own ? '선택됨' : '무료' : own ? '지금' : i + 1 < level ? '넓혔어요' : one.gold === null ? '준비 중' : gold(one.gold)}</small>
          </>;
          return <li key={one.tiles} data-now={own}>
            {trying ? <button type="button" aria-pressed={own} onClick={() => onTry(one.tiles)}>{inside}</button> : <div aria-current={own || undefined}>{inside}</div>}
          </li>;
        })}
      </ol>
      <p>{trying ? '방을 줄이면 자리가 없는 물건은 가구함에 보관해요.' : !next ? '가장 넓은 방이에요. 마음껏 채워 보세요.'
        : price === null ? '방 넓히기는 준비 중이에요. 열리면 한 단계씩 넓힐 수 있어요.'
        : shop === 'failed' ? '방 크기를 확인하지 못했어요. 확인한 다음에 넓힐 수 있어요.' : `${next.tiles}×${next.tiles}칸으로 넓어져요. 놓아 둔 물건은 그대로 있어요.`}</p>
      {trying ? <button type="button" className="mr-button mr-expand" disabled={pending} onClick={close}>
        {pending ? '불러오는 중…' : '이 크기로 꾸미기'}</button>
        : next && (!shut && shop === 'failed' ? <button type="button" className="mr-button mr-expand" onClick={onCheck}>다시 확인하기</button>
        : <button type="button" className="mr-button mr-expand" disabled={shut || shop !== 'open'} onClick={onExpand}>
          {shut ? '방 넓히기 · 준비 중' : shop === 'waiting' ? '확인하고 있어요' : `방 넓히기 · ${gold(price)}`}</button>)}
    </>}
  </section>;
}
