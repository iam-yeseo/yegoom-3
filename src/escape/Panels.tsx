import { useEffect, useRef, useState, type ReactNode } from 'react';
import { chapterNumber, grade, grades, type Adventure, episodes, type Episode, elapsed, formatTime, guestName, HINT_MS, score, type EscapeRun, type EscapeState, type Phase } from '../../shared/escape';
import { spotOf, tasks } from './model';
import { art, type Scene } from './pictures';
import { Icon } from './Icon';
import { catalog, scripts, story } from './episodes';
import { Pack } from './Adventure';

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

export function FrontPage({ episode, choose, gameTitle, state, guest, onBack, settings, disabled, preview, children }: {
  preview?: () => void;
  episode: Episode; choose: (id: Episode) => void; gameTitle: string; state: EscapeState | null; guest: boolean; onBack?: () => void;
  settings: () => void; disabled: boolean; children: ReactNode;
}) {
  const chapter = catalog[episode];
  const limit = guest ? undefined : state?.unlockedThrough;
  const following = limit != null ? episodes.find(id => id > limit) : undefined;
  return <div className="eg-front">
    <main className="app-shell">
      <div className="game-toolbar-slot">
        <header className="game-toolbar">
          {onBack ? <button className="icon-button" onClick={onBack} aria-label="아케이드로 돌아가기">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button> : <span />}
          <h1>{gameTitle}</h1>
          <button className="icon-button" aria-label="설정" onClick={settings} disabled={disabled || !state}><Icon name="gear" size={28} /></button>
        </header>
      </div>
      <div className="screen-body">
        {preview && <button type="button" className="card eg-preview" onClick={preview} disabled={disabled}>
          <img src={art('c1-cover-thumb')} alt="" />
          <span><small>운영자에게만 보여요</small><b>새 시즌 1편 미리 보기</b>모루 씨, 사망하셨습니다</span>
          <i aria-hidden="true">›</i>
        </button>}
        <div className="eg-season-head"><h2>시즌 1 <span>모루의 여행</span></h2>
          <span><Icon name="cup" size={20} />{episodes.filter(id=>state?.progress[id]?.best!=null).length} / 10</span>
        </div>
        <nav className="eg-shelf" aria-label="에피소드 선택">
          {grades.map((level,i)=><div className={'eg-chapters level-'+i} key={level}><b>{level}</b>{episodes.slice(i*2,i*2+2).map(id => {
            const entry = catalog[id];
            const status = state?.progress[id];
            const locked = limit != null && id > limit;
            const badge = locked ? '잠김' : status?.active ? '진행 중' : status?.best != null ? '완료' : '';
            const requirement = locked ? (id - 1) + '편 클리어 후 열림' : '';
            return <button key={id} type="button" aria-pressed={episode === id}
              aria-label={'EP. ' + chapterNumber(id) + ' ' + entry.title + ' ' + level + (badge ? ' ' + badge : '') + (locked ? ' · ' + requirement : '')}
              className={locked ? 'eg-locked' : undefined} title={requirement || undefined}
              disabled={disabled || locked} onClick={() => choose(id)}>
              <img src={art(entry.cover + '-thumb')} alt="" />
              {locked && <Icon name="lock" size={26} />}
              {!locked && badge && <small className={status?.active ? 'active' : ''}>{badge}</small>}
              <span>{chapterNumber(id)}</span>
            </button>;
          })}</div>)}
        </nav>
        {limit != null && <div className="eg-unlock-note">
          <Icon name={following ? 'key' : 'open'} size={21}/>
          {following ? <span><b>{limit}편</b>을 클리어하면 <b>{following}편</b>이 열려요.</span> :
            <span>시즌 1의 모든 에피소드가 열렸어요.</span>}
        </div>}
        <section className="card eg-ticket" aria-label={chapter.title}>
          <div className="eg-cover">
            <img src={art(chapter.cover)} alt={'배달부 모루와 ' + chapter.title} fetchPriority="high" />
            <span className="pill lavender">EP. {chapterNumber(episode)}</span>
          </div>
          <div className="eg-cover-info">
            <div className="eg-meta">
              <h2>{chapter.title}</h2>
              <span className={'pill eg-diff level-'+grade(episode)}><Icon name="star" size={17} />{grades[grade(episode)]}</span>
              <span className="pill mint"><Icon name="time" size={17} />{['5~10','5~10','8~15','10~20','15~25'][grade(episode)]}분</span>
            </div>
            <p>{chapter.hook}</p>
            {state?.run && !state.run.finished && !state.run.workshop && <small>기존 진행은 이전 규칙으로 이어져요. 새로 시작하면 개편한 장치가 등장해요.</small>}
            {children}
            {state?.best && <small>내 최고 기록　{formatTime(state.best.ms)} · {state.best.rank}위</small>}
          </div>
        </section>
        <section className="card eg-guide">
          <h2>게임 방법</h2>
          <div><Icon name="look" size={38} />
            <p><b>이동과 조사</b>
              <span className="eg-mouse">WASD로 이동하고 가까운 물건을 클릭해요.</span>
              <span className="eg-touch">조이스틱으로 이동하고 가까운 물건을 눌러요.</span>
            </p>
          </div>
          <div><Icon name="s-gearwheel" size={38} /><p><b>장치 조작</b>끌어서 옮기거나 눌러서 움직여요. 막히면 한 수씩 되돌려 봐요.</p></div>
          <div><Icon name="hint" size={38} />
            <p><b>힌트</b>한 단계 열 때마다 기록에 {HINT_MS / 1000}초가 더해져요. 마지막 단계에서 정답을 볼 수 있어요.</p>
          </div>
          <div><Icon name="cup" size={38} />
            <p><b>{guest ? '공개' : '아케이드'} 랭킹</b>{guest ? '브라우저' : '계정'}마다 각 편의 최고 기록을 남겨요.</p>
          </div>
        </section>
      </div>
    </main>
  </div>;
}

const pilotOpening = [
  ['courier0', '안녕, 난 야간 배달부 모루야.', '편지를 전부 배달하면 우체국 문이 열려. 매일 밤 그랬어. 그런데 오늘은…'],
  ['letter', '분명 가방은 비었는데?', '문을 밀자 작은 쪽지가 떨어졌다. “미배달 1통. 퇴근하려면 마지막 편지를 보내세요.”'],
  ['look', '한 통만 더 찾아보자!', '가까이 다가가 반짝이는 물건을 눌러 봐. 먼저 초록 스탠드 아래 수첩을 읽어 볼까?'],
] as const;

export function Intro({ episode, guest, previous, busy, start, scene }: {
  episode: Episode; scene: Scene;
  guest: boolean; previous?: string; busy: boolean; start: (name: string) => void;
}) {
  const opening = episode === 1 ? pilotOpening : story(episode).opening;
  const [page, setPage] = useState(0);
  const [name, setName] = useState(previous ?? '');
  const [icon, title, line] = opening[page]!;
  const last = page === opening.length - 1;
  const valid = !guest || guestName.test(name.trim());
  return <>
    <div className="eg-story" key={page}>
      <Icon name={icon} size={108} />
      <h3>{title}</h3><p>{line}</p>
    </div>
    {!last ? <>
      <button className="primary-button" onClick={() => setPage(page + 1)}>다음</button>
      <button className="eg-link" onClick={() => setPage(opening.length - 1)}>이야기 건너뛰기</button>
    </> : <form className="eg-start" onSubmit={e => { e.preventDefault(); if (valid && !busy && scene.ready) start(name.trim()); }}>
      <p className="eg-caption">PC는 WASD로 이동하고 클릭해. 휴대폰은 조이스틱으로 이동하고 터치해.</p>
      {guest && <label>공개 랭킹에 보일 닉네임
        <input autoComplete="off" value={name} maxLength={12} placeholder="한글, 영문, 숫자, 밑줄 1~12자"
          onChange={e => setName(e.target.value)} />
        {!!name && !valid && <small>공백이나 특수문자 없이 적어 주세요.</small>}
      </label>}
      {scene.failed ? <div role="alert" className="eg-error">그림을 받지 못했어요. 연결을 확인해 주세요.
        <button type="button" onClick={scene.retry}>다시 시도</button></div> :
        <button className="primary-button" disabled={!valid || busy || !scene.ready}>{scene.ready ? '탐색 시작' : '방을 준비하고 있어요…'}</button>}
      <small>시작하면 나가 있는 동안에도 시간이 흘러요.</small>
    </form>}
  </>;
}

export function Ranking({ episode, state, guest }: { episode: Episode; state: EscapeState; guest: boolean }) {
  return <>
    <Icon name="cup" size={76} /><h3>EP. {chapterNumber(episode)} · {catalog[episode].title}</h3>
    <p>{guest ? '공개 · 브라우저' : '아케이드 · 계정'}별 최고 기록</p>
    <small>플레이 시간에 힌트 한 단계당 {HINT_MS / 1000}초를 더해요.</small>
    {state.best && <div className="eg-personal">내 최고 기록　{state.best.rank}위　{formatTime(state.best.ms)}</div>}
    {state.top.length === 0 ? <blockquote>아직 탈출한 사람이 없어요.<br />첫 기록의 주인공이 되어 보세요!</blockquote> :
      <ol className="eg-ranks">{state.top.map((r, i) => <li key={i} className={r.mine ? 'mine' : ''}>
        <b>{i + 1}</b><span>{r.name}{r.mine && ' (나)'}</span><small>힌트 {r.hints}</small><strong>{formatTime(r.ms)}</strong>
      </li>)}</ol>}
  </>;
}

export function Hints({ episode, run, reveal, busy }: { episode: Episode; run: EscapeRun; reveal: () => void; busy: boolean }) {
  return <>
    <Icon name="hint" size={74} /><h3>{(episode === 1 ? tasks : scripts[episode as Adventure].tasks)[run.phase]}</h3>
    {run.tips.map((tip, i) => <div className="eg-tip" key={tip}><b>{i === 2 ? '정답' : '힌트 ' + (i + 1)}</b>{tip}</div>)}
    {run.tips.length < 3 && <button disabled={busy} className="primary-button" onClick={reveal}>
      {run.tips.length === 2 ? '정답 보기' : (run.tips.length + 1) + '단계 힌트 보기'}　+{HINT_MS / 1000}초
    </button>}
    <small>열어 본 힌트는 다시 봐도 무료예요.<br />지금까지 {run.hints}회 · +{run.hints * HINT_MS / 1000}초</small>
  </>;
}

export const rewards: Record<Phase, [string, string, string]> = {
  chest: ['key', '별 열쇠를 찾았다!', '열쇠에는 작은 쪽지가 묶여 있다. “빨간 우체통 확인! 편지를 잊어버리면 문이 안 열려요.”'],
  gate: ['gate', '작업실로 들어왔다!', '도장 찍는 기계가 빨갛게 켜졌다. 양쪽 방에 놓인 소포들이 짝을 이루는 모양이다.'],
  press: ['stamp', '우표 한 장이 쏙!', '기계가 돌아가자 왼쪽 괘종시계에서 찰칵 소리가 났다. “별이 뜰 시각을 알려 주세요.”'],
  clock: ['scope', '구름 사이로 별이 보인다!', '그제야 우표 뒷면의 작은 글씨가 보인다. “넌 항상 네 편지만 깜빡하니까.”'],
  stamp: ['letter', '마지막 편지가 완성됐다!', '구름 우표가 반짝인다. 망원경으로 배달할 길을 찾아 별 문을 열어 보자.'],
  exit: ['open', '탈출 성공!', ''], done: ['open', '배달 완료!', ''],
};

export function Bag({ episode, run, read, solve }: { episode: Episode; run: EscapeRun; read: (spot: ReturnType<typeof spotOf>) => void; solve: (answer: string) => void }) {
  return <>
    {episode === 1 ? <>
    <div className="eg-items">
      {run.phase === 'gate' && <span><Icon name="key" size={58} />별 열쇠</span>}
      {run.found.includes('post') && <span><Icon name="letter" size={58} />{run.phase === 'exit' ? '우표 붙인 편지' : '봉인된 편지'}</span>}
      {['clock', 'stamp'].includes(run.phase) && <span><Icon name="stamp" size={58} />구름 우표</span>}
      {run.phase === 'chest' && !run.found.includes('post') && <p>아직 챙긴 물건이 없어.</p>}
    </div>
    {run.phase === 'stamp' && <button className="primary-button" onClick={() => solve('stamp')}>편지에 우표 붙이기</button>}
    {run.phase === 'gate' && <p className="eg-caption">초록 문 앞에서 열쇠를 쓸 수 있어.</p>}
    {run.phase === 'clock' && <p className="eg-caption">우표를 붙이려면 별이 뜨는 시각이 필요해.</p>}
    </> : <Pack episode={episode as Adventure} run={run} solve={solve} />}
    <h3>모은 단서</h3>
    {run.found.length ? <div className="eg-list">{run.found.map(id => {
      const spot = spotOf(id, episode);
      return <button key={id} onClick={() => read(spot)}><Icon name={spot.art} size={36} />{spot.label}</button>;
    })}</div> : <p className="eg-caption">조사한 단서는 여기에 모여.</p>}
  </>;
}

export function Result({ episode, choose, gameTitle, state, again, ranking, home }: {
  episode: Episode; choose: (id: Episode) => void; gameTitle: string; state: EscapeState; again: () => void; ranking: () => void; home: () => void;
}) {
  const run = state.run!;
  const [read, setRead] = useState(false);
  const [share, setShare] = useState('');
  const ms = score(run, state.now);
  const best = state.best?.ms === ms;
  const ending = episode === 1 ? null : story(episode).ending;
  const next = episodes.find(id => id > episode && (state.unlockedThrough == null || id <= state.unlockedThrough));
  const caption = gameTitle + ' · ' + catalog[episode].title + ' | ' + formatTime(ms) + ' | 힌트 ' + run.hints + '회';
  return <div className="eg-finale">
    <main className="card" key={String(read)}>
      {!read ? <>
        {ending ? <>
          <Icon name={ending[0]} size={100} /><h2>{ending[1]}</h2><p>{ending[2]}</p>
          <blockquote>{ending[3]}</blockquote><p>{ending[4]}</p>
        </> : <>
        <Icon name="letter" size={100} />
        <h2>모루에게</h2>
        <p>별 문을 열자, 방금 보낸 편지가 코끝에 내려앉았다. 봉투에는 어제의 내 발자국이 찍혀 있었다.</p>
        <blockquote>오늘도 남의 좋은 소식부터 챙겼지?<br />그래서 네 몫은 내가 미리 보내 뒀어.<br /><br />내일은 휴무야. 알람 꺼도 돼!<br />― 하루 먼저 지친 모루가</blockquote>
        <p>그날 밤, 우체국에 처음으로 정시 퇴근 도장이 찍혔다.</p>
        </>}
        <button className="primary-button" onClick={() => setRead(true)}>탈출 기록 보기</button>
      </> : <>
        <Icon name="cup" size={86} /><h2>탈출 성공!</h2><small>EP. {chapterNumber(episode)} · {catalog[episode].title}</small>
        <strong className="eg-final-time">{formatTime(ms)}</strong>
        <p>플레이 {formatTime(elapsed(run, state.now))}<br />힌트 {run.hints}회　+{run.hints * HINT_MS / 1000}초</p>
        {state.best && <div className="eg-personal">내 최고 기록 {state.best.rank}위 · {best ? '이번 기록' : formatTime(state.best.ms)}</div>}
        <div className="eg-pair"><button className="secondary-button" onClick={ranking}>랭킹 보기</button>
          <button className="primary-button" onClick={again}>다시 도전</button></div>
        <div className="eg-pair">
          <button className="eg-link" onClick={home}>첫 화면으로</button>
          <button className="eg-link" onClick={async () => {
            try { await navigator.clipboard.writeText(caption); setShare('기록을 복사했어요.'); }
            catch { setShare(caption); }
          }}>기록 복사</button>
        </div>
        {next && <button className="secondary-button eg-next" onClick={() => choose(next)}>
          <Icon name={catalog[next].cover} size={38} />다음 에피소드 · {catalog[next].title}
        </button>}
        {share && <p role="status">{share}</p>}
      </>}
    </main>
  </div>;
}
