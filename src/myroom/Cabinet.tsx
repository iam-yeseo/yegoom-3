import { useEffect, useId, useRef, useState } from 'react';
import { openSheet } from '../motion';
import { art, spriteSrc } from './art';
import { Icon } from './Icons';
import { piece, type Id, type Layout } from './layout';

/** In the order they are looked for, not the order they are drawn in. */
const listed: Exclude<Id, 'girl'>[] = ['sofa', 'stool', 'desk', 'table', 'shelf', 'plant', 'rug', 'trophy', 'computer', 'books', 'pencils',
  'cake', 'mug', 'window', 'drawing', 'stocks', 'door'];
const tabs = ['전체', '가구', '소품', '벽 장식', '보관 중'] as const;

export function Thumbnail({ id }: { id: Id }) {
  // The girl is one cell of a strip, so she is shown through a window of her own.
  return id === 'girl' ? <span className="mr-thumb mr-thumb-girl" style={{ backgroundImage: `url(${spriteSrc('girl-s')})` }} aria-hidden="true"/>
    : <img className="mr-thumb" src={spriteSrc(art(id))} alt="" draggable={false}/>;
}

export function Cabinet({ layout, choose, close }: { layout: Layout; choose: (id: Id) => void; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), title = useId();
  const [tab, setTab] = useState<typeof tabs[number]>('전체');
  useEffect(() => openSheet(dialog.current!), []);
  const list = listed.filter(id => {
    const { kind } = piece(id);
    if (tab === '보관 중') return layout[id].stored;
    if (tab === '가구') return kind === 'furniture' || kind === 'rug';
    if (tab === '소품') return kind === 'prop';
    if (tab === '벽 장식') return kind === 'wall';
    return true;
  });
  return <dialog className="mr-cabinet" ref={dialog} aria-labelledby={title} onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="mr-cabinet-body">
      <header>
        <h2 id={title}>가구함</h2><small>물건 {listed.length}개</small>
        <button type="button" className="mr-close" aria-label="가구함 닫기" onClick={close}><Icon name="close" size={20}/></button>
      </header>
      <div className="mr-tabs">
        {tabs.map(name => <button type="button" key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}
      </div>
      {list.length ? <ul className="mr-items">
        {list.map(id => <li key={id}><button type="button" onClick={() => choose(id)}>
          <Thumbnail id={id}/><strong>{piece(id).name}</strong>
          <span data-stored={!!layout[id].stored}>{layout[id].stored ? '보관 중' : '방에 있음'}</span>
        </button></li>)}
      </ul> : <div className="mr-items-none"><strong>가구함에 넣은 물건이 없어요.</strong><p>가구를 고르고 ‘보관’을 누르면 여기에 모여요.</p></div>}
    </div>
  </dialog>;
}
