import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ESCAPE_RULES, formatTime, guestName, HINT_MS, score, type EscapeState } from '../../shared/escape';
import { chapterOf, chapters, following, numberOf, season, type Episode } from '../../shared/season';
import { DesktopGameInfo } from '../desktop/gameInfo';
import { DesktopBrand } from '../components/DesktopBrand';
import type { Sounds } from './audio';
import { Icon } from './Icon';
import { art } from './pictures';
import type { Save } from './save';
import '../cover.css';
import '../password.css';

export const label = (id: number) => 'EP.' + String(numberOf(id)).padStart(2, '0');

export function Modal({ title, close, children, busy }: { title: string; close: () => void; children: ReactNode; busy: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return <dialog ref={dialog} className="eg-modal" aria-labelledby="eg-title"
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}
    onClick={e => { if (e.target === e.currentTarget && !busy) close(); }}>
    <div className="eg-sheet">
      <header><h2 id="eg-title">{title}</h2><button aria-label="닫기" onClick={close} disabled={busy}>×</button></header>
      {children}
    </div>
  </dialog>;
}

/** `recovered` runs once the save has been read again. */
export function Failure({ save, onBack, recovered }: { save: Save; onBack?: () => void; recovered?: (state: EscapeState) => void }) {
  return save.error ? <div role="alert" className="eg-error">{save.error}
    <button onClick={async () => { const state = await save.load(); if (state) recovered?.(state); }}>다시 불러오기</button>
    {onBack && <button onClick={onBack}>아케이드로</button>}
  </div> : null;
}

/** Ten places. The ones still empty say so, and fill up from shared/season.ts by themselves. */
function Shelf({ episode, state, choose, disabled }: { episode: Episode; state: EscapeState | null; choose: (id: Episode) => void; disabled: boolean }) {
  return <div className="eg-chapters"><nav className="eg-shelf" aria-label="에피소드 선택">{Array.from({ length: season.length }, (_, i) => {
    const chapter = chapters.find(c => numberOf(c.id) === i + 1);
    if (!chapter) return <div key={i} className="eg-empty" role="img" aria-label={label(101 + i) + ' 준비 중'}><Icon name="lock" size={26} /><span>{i + 1}</span></div>;
    // The open episode's own save is newer than the summary read with it.
    const own = chapter.id === episode && state, progress = state?.progress[chapter.id];
    const active = own ? !!state.run && state.run.finished === null : !!progress?.active;
    const badge = active ? '진행 중' : (own ? state.best : progress?.best != null) ? '완료' : '';
    return <button key={i} type="button" aria-pressed={chapter.id === episode} disabled={disabled} onClick={() => choose(chapter.id)}
      aria-label={label(chapter.id) + ' ' + chapter.title + (badge && ' ' + badge)}>
      <img src={art(chapter.cover + '-thumb')} alt="" />{badge && <small className={active ? 'active' : ''}>{badge}</small>}<span>{i + 1}</span></button>;
  })}</nav>
    {chapters.length < season.length && <p className="eg-caption">{chapters.length + 1}편부터는 준비하고 있어요. 완성되는 대로 한 편씩 열려요.</p>}
  </div>;
}

/** A line of the front page's settings card. The guest page is a small file of its own, so it brings no arcade parts. */
const Line = ({ label, value, onClick, disabled }: { label: string; value?: string; onClick: () => void; disabled?: boolean }) =>
  <button type="button" className="setting-row" onClick={onClick} disabled={disabled}>
    <strong>{label}</strong>{value && <span>{value}</span>}
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
  </button>;

export function FrontPage({ episode, choose, gameTitle, state, onBack, show, ranking, sound, disabled, children, actions }: {
  episode: Episode; choose: (id: Episode) => void; gameTitle: string; state: EscapeState | null; onBack?: () => void;
  show: (panel: 'guide' | 'settings') => void; ranking: () => void; /** 켜짐 or 꺼짐 */ sound: string; disabled: boolean;
  /** Under the story, when the save could not be read. */ children: ReactNode;
  /** The buttons that begin the episode, pinned to the bottom. */ actions?: ReactNode;
}) {
  const chapter = chapterOf(episode), [stuck, setStuck] = useState(false);
  const info = useContext(DesktopGameInfo);
  // Fires for the page and, on a phone, for the part between the bars.
  return <div className="eg-front" onScrollCapture={e => { if (e.target instanceof Element && e.target.matches('.eg-front, .screen-body')) setStuck(e.target.scrollTop > 0); }}>
    {/* In the arcade this is one more screen in the app column: the window around it stays as it was. */}
    {onBack && <DesktopBrand />}
    <main className="app-shell">
      <div className="game-toolbar-slot">
        <header className={'game-toolbar' + (stuck ? ' is-stuck' : '')}>
          {onBack ? <button className="icon-button" onClick={onBack} aria-label="아케이드로 돌아가기">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button> : <span />}
          <h1>{gameTitle}</h1>
          {info && <div className="pc-game-meta"><span>{info[0]}</span><strong>{info[1]}</strong></div>}
          <span />
        </header>
      </div>
      <div className="screen-body">
        <div className="eg-season-head"><h2>{season.title}</h2><span>시즌 1 · {chapters.length < season.length ? `${chapters.length}/${season.length}편 공개` : `${season.length}편`}</span></div>
        <section className="card cover-card eg-ticket" aria-label={chapter.title}>
          <div className="cover-picture eg-cover">
            <img src={art(chapter.cover)} alt={chapter.coverAlt} fetchPriority="high" />
            <span className="tab-chip lavender left">{label(episode)}</span>
            <span className="tab-chip mint right">{chapter.minutes}분</span>
          </div>
          <div className="cover-body eg-cover-info">
            <h2>{chapter.title}</h2>
            <p>{chapter.hook}</p>
            {children}
          </div>
        </section>
        <Shelf episode={episode} state={state} choose={choose} disabled={disabled} />
        <section className="card setting-list" aria-label="도움말과 설정">
          <Line label="시간 랭킹" value={state?.best ? `내 최고 ${formatTime(state.best.ms)} · ${state.best.rank}위` : undefined} onClick={ranking} disabled={disabled} />
          <Line label="게임 방법" onClick={() => show('guide')} />
          <Line label="소리" value={sound} onClick={() => show('settings')} />
        </section>
      </div>
      {actions && <div className="bottom-bar eg-actions" role="group" aria-label="시작"><div className="bottom-bar-actions">{actions}</div></div>}
    </main>
  </div>;
}

export function Guide({ guest }: { guest: boolean }) {
  const { firstScore, firstGold } = ESCAPE_RULES, prize = [firstScore && `${firstScore}점`, firstGold && `${firstGold.toLocaleString('ko-KR')}G`].filter(Boolean).join('과 ');
  return <div className="eg-guide">
    <div><Icon name="c1-i-plan" size={38} /><p><b>돌아다니기</b>바닥이나 물건을 누르면 걸어가요. <span className="eg-mouse">WASD와 방향키도 돼요.</span><span className="eg-touch">조이스틱도 돼요.</span></p></div>
    <div><Icon name="c1-i-band" size={38} /><p><b>친구들과 대화</b>묻고, 가방 속 물건을 보여 줘요. 누군가는 거짓말을 하고 있어요.</p></div>
    <div><Icon name="hint" size={38} /><p><b>힌트</b>친구에게 물어볼 때마다 기록에 {HINT_MS / 1000}초가 더해져요.</p></div>
    <div><Icon name="cup" size={38} /><p><b>{guest ? '공개' : '아케이드'} 랭킹</b>{guest ? '브라우저' : '계정'}마다 편별 최고 기록 하나가 올라가요. 시간은 이 화면에 있을 때만 가요.</p></div>
    {!guest && !!prize && <div><Icon name="cup" size={38} /><p><b>첫 탈출 보상</b>편마다 처음 탈출하면 {prize}를 받아요. 이미 탈출한 편은 빼요.</p></div>}
  </div>;
}

/** Guests have no account name, so they choose one before their time can be ranked. */
export function NameForm({ previous, start }: { previous?: string; start: (name: string) => void }) {
  const [name, setName] = useState(previous ?? '');
  const valid = guestName.test(name.trim());
  return <form className="eg-start" onSubmit={e => { e.preventDefault(); if (valid) start(name.trim()); }}>
    <Icon name="courier0" size={96} />
    <label>공개 랭킹에 보일 닉네임
      <input autoComplete="off" autoFocus value={name} maxLength={12} placeholder="한글, 영문, 숫자, 밑줄 1~12자" onChange={e => setName(e.target.value)} />
      {!!name && !valid && <small>공백이나 특수문자 없이 적어 주세요.</small>}
    </label>
    <button className="primary-button" disabled={!valid}>시작하기</button>
    <small>나가 있는 동안에는 시간이 멈춰요.</small>
  </form>;
}

export function Settings({ sounds, leave, close }: { sounds: Sounds; leave?: () => void; close: () => void }) {
  return <>
    {(['music', 'effects'] as const).map(c => <button className="eg-switch" key={c} role="switch" aria-checked={sounds.prefs[c]}
      onClick={() => { sounds.toggle(c); if (c === 'effects') sounds.play('turn'); }}>
      {c === 'music' ? '배경음' : '효과음'}<span>{sounds.prefs[c] ? '켜짐' : '꺼짐'}</span>
    </button>)}
    {leave && <>
      <p className="eg-caption">진행은 자동 저장돼요. 나가 있는 동안에는 시간이 멈춰요.</p>
      <button className="secondary-button" onClick={leave}>첫 화면으로</button>
    </>}
    <button className="primary-button" onClick={close}>돌아가기</button>
  </>;
}

export function Ranking({ episode, state, guest }: { episode: Episode; state: EscapeState; guest: boolean }) {
  return <>
    <Icon name="cup" size={76} /><h3>{label(episode)} · {chapterOf(episode).title}</h3>
    <p>{guest ? '공개 · 브라우저' : '아케이드 · 계정'}별 최고 기록</p>
    <small>플레이 시간에 힌트 한 번당 {HINT_MS / 1000}초를 더해요.</small>
    {state.best && <div className="eg-personal">내 최고 기록　{state.best.rank}위　{formatTime(state.best.ms)}</div>}
    {!state.ranked && <p className="eg-caption">운영자의 기록은 랭킹에 올라가지 않아요.</p>}
    {state.top.length === 0 ? <blockquote>아직 빠져나온 사람이 없어요.<br />첫 기록의 주인공이 되어 보세요!</blockquote> :
      <ol className="eg-ranks">{state.top.map((r, i) => <li key={i} className={r.mine ? 'mine' : ''}>
        <b>{i + 1}</b><span>{r.name}{r.mine && ' (나)'}</span><small>힌트 {r.hints}</small><strong>{formatTime(r.ms)}</strong>
      </li>)}</ol>}
  </>;
}

/** The last page of every episode. The episode brings its picture, its closing words and what comes next. */
export function Finale({ episode, gameTitle, state, picture, alt, title, soon, children, again, ranking, home, choose }: {
  episode: Episode; gameTitle: string; state: EscapeState; picture: string; alt: string; title: string; soon: string; children: ReactNode;
  again: () => void; ranking: () => void; home: () => void; choose: (id: Episode) => void;
}) {
  const run = state.run!, ms = score(run), next = following(episode);
  const [share, setShare] = useState('');
  const caption = `${gameTitle} · ${chapterOf(episode).title} | ${formatTime(ms)} | 힌트 ${run.hints}회`;
  return <div className="eg-finale"><main className="card">
    <img src={art(picture)} alt={alt} />
    <h2>{title}</h2>
    <p>{children}</p>
    <strong className="eg-final-time">{formatTime(ms)}</strong>
    <p>플레이 {formatTime(run.played)}<br />힌트 {run.hints}회　+{run.hints * HINT_MS / 1000}초</p>
    {state.best && <div className="eg-personal">내 최고 기록 {state.best.rank}위 · {state.best.ms === ms ? '이번 기록' : formatTime(state.best.ms)}</div>}
    <div className="eg-pair"><button className="secondary-button" onClick={ranking}>랭킹 보기</button><button className="primary-button" onClick={again}>다시 도전</button></div>
    <div className="eg-pair"><button className="eg-link" onClick={home}>첫 화면으로</button>
      <button className="eg-link" onClick={async () => {
        try { await navigator.clipboard.writeText(caption); setShare('기록을 복사했어요.'); } catch { setShare(caption); }
      }}>기록 복사</button></div>
    {share && <p role="status">{share}</p>}
    {next ? <button className="secondary-button eg-next" onClick={() => choose(next.id)}><Icon name={next.cover + '-thumb'} size={38} />다음 이야기 · {next.title}</button>
      : <blockquote>{soon ? <>다음 이야기 〈{soon}〉<br />아직 준비하고 있어요.</> : <>시즌 1을 끝까지 함께해 주셔서 고마워요.<br />모루는 오늘 휴가예요.</>}</blockquote>}
  </main></div>;
}
