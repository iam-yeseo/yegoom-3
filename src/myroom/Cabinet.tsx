import { useEffect, useId, useRef, useState } from 'react';
import { openSheet } from '../motion';
import { art, spriteSrc } from './art';
import { priced, type CaseSale } from './DomeCase';
import type { Doll } from './dolls';
import { Portrait, type Tab } from './Dress';
import type { Person } from './figure';
import { Icon } from './Icons';
import { piece, type Id, type Layout } from './layout';

type Thing = Exclude<Id, 'girl'>;
const themes: Record<string, readonly Thing[]> = {
  '체리 다방': ['cherrychair', 'cafetable', 'showcase', 'cherrytart', 'tulip', 'menuboard'],
  '한밤의 작업실': ['navysofa', 'writingdesk', 'starmap', 'moonlamp', 'inkbottle', 'moonrug'],
  '유리 온실': ['rattanbench', 'plantstand', 'lemontree', 'mister', 'ivy', 'leafrug'],
};
/** In the order they are looked for, not the order they are drawn in. */
export const listed: Thing[] = ['dome', ...Object.values(themes).flat(), 'sofa', 'stool', 'desk', 'table', 'shelf', 'plant', 'rug', 'trophy', 'computer', 'books', 'pencils',
  'cake', 'mug', 'window', 'drawing', 'stocks', 'door',
  'pudding', 'bed', 'nap', 'closet', 'fridge', 'books2', 'macaron', 'lamp', 'cloudpot', 'marsh', 'butter', 'daisy',
  'jam', 'fishbowl', 'radio', 'clock', 'mirror', 'garland'];
const tabs = ['전체', '가구', '소품', '벽 장식', '보관 중'] as const, every = '모든 테마';

export function Thumbnail({ id, person }: { id: Id; person: Person }) {
  return id === 'girl' ? <Portrait person={person} close className="mr-thumb"/>
    : <img className="mr-thumb" src={spriteSrc(art(id))} alt="" draggable={false}/>;
}

export function Cabinet({ layout, inside, sale, choose, close, inline }: {
  layout: Layout;
  inline?: { disabled: boolean; onPanel: (tab: Tab) => void };
  /** What is in the glass case, and whether the player has that. */
  inside: Doll; sale: CaseSale;
  choose: (id: Id) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null), title = useId();
  const [tab, setTab] = useState<typeof tabs[number]>('전체'), [theme, setTheme] = useState(every);
  useEffect(() => { if (dialog.current) return openSheet(dialog.current); }, []);
  const list = (themes[theme] ?? listed).filter(id => {
    const { kind } = piece(id);
    if (tab === '보관 중') return layout[id].stored && (id !== 'dome' || sale === 'mine');
    if (tab === '가구') return kind === 'furniture' || kind === 'rug';
    if (tab === '소품') return kind === 'prop';
    if (tab === '벽 장식') return kind === 'wall';
    return true;
  });
  const state = (id: Thing) => !layout[id].stored ? '방에 있음' : id !== 'dome' || sale === undefined ? '보관 중'
    : sale === null ? '판매 준비 중' : sale !== 'mine' ? priced(sale) : inside ? '인형과 보관' : '보관 중';
  const content = <div className="mr-cabinet-body">
      <header>
        <h2 id={title}>가구함</h2><small role="status">물건 {list.length}개</small>
        {!inline && <button type="button" className="mr-close" aria-label="가구함 닫기" onClick={close}><Icon name="close" size={20}/></button>}
      </header>
      <div className="mr-tabs" role="group" aria-label="분류">
        {(inline ? tabs.slice(0, 2) : tabs).map(name => <button type="button" key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}
      </div>
      {inline ? <div className="mr-tabs mr-surfaces">
        <button type="button" disabled={inline.disabled} onClick={() => inline.onPanel('paper')}>벽지</button>
        <button type="button" disabled={inline.disabled} onClick={() => inline.onPanel('floor')}>바닥</button>
      </div> : <div className="mr-tabs" role="group" aria-label="테마">
        {[every, ...Object.keys(themes)].map(name => <button type="button" key={name} aria-pressed={theme === name} onClick={() => setTheme(name)}>{name}</button>)}
      </div>}
      {list.length ? <ul className="mr-items" key={tab + theme}>
        {list.map(id => <li key={id}><button type="button" disabled={inline?.disabled} onClick={() => choose(id)}>
          <Thumbnail id={id} person={layout.look}/><strong>{piece(id).name}</strong>
          <span data-stored={!!layout[id].stored}>{state(id)}</span>
        </button></li>)}
      </ul> : <div className="mr-items-none"><strong>{theme === every ? '가구함에 넣은' : '보관 중인 ' + theme} 물건이 없어요.</strong><p>가구를 고르고 ‘보관’을 누르면 여기에 모여요.</p></div>}
    </div>;
  if (inline) return <section className="mr-inventory" aria-labelledby={title}>{content}</section>;
  return <dialog className="mr-cabinet" ref={dialog} aria-labelledby={title} onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => { if (event.target === event.currentTarget) close(); }}>
    {content}
  </dialog>;
}
