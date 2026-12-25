import { Suspense, useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { createPortal } from 'react-dom';
import type { Names } from '../../shared/escape';
import { chapterOf, chapters, type Episode } from '../../shared/season';
import { lazyScreen } from '../components/ScreenLoadBoundary';
import { anim, coverApp, reduced } from '../motion';
import { covering } from '../passage';
import { useSounds, type Sounds } from './audio';
import { Door, Lights, loadDoor, useArrival } from './Entrance';
import { Failure, FrontPage, Guide, Modal, NameForm, Ranking, Settings } from './Panels';
import { useSave, type Save } from './save';
import './escape.css';

/** What an episode is given once its door opens. */
export interface Stage {
  save: Save; sounds: Sounds; names: Names; gameTitle: string;
  /** Null picks up the saved run. Otherwise a new one begins, under this name if a guest plays. */
  entry: { name?: string } | null;
  /** The door is still closing or closed: nobody speaks yet. */ shut: boolean;
  onBack?: () => void; leave: () => void; again: () => void; ranking: () => void; choose: (id: Episode) => void;
}
// One file per episode, so a visit downloads only the one it plays.
const play = (load: () => Promise<{ default: ComponentType<Stage> }>) => { const Play = lazyScreen(load); return { fetch: Play.fetch, Play }; };
const files: Record<Episode, ReturnType<typeof play>> = { 101: play(() => import('./house/Episode1')), 102: play(() => import('./house/Episode2')),
  103: play(() => import('./house/Episode3')), 104: play(() => import('./house/Episode4')),
  105: play(() => import('./house/Episode5')),
  106: play(() => import('./house/Episode6')), 107: play(() => import('./house/Episode7')),
  108: play(() => import('./house/Episode8')), 109: play(() => import('./house/Episode9')), 110: play(() => import('./house/Episode10')) };

export interface Entry { account?: string; onBack?: () => void; gameTitle?: string; onAccountChanged?: () => void }
export default function EscapeGame(props: Entry) {
  const key = 'escape.last.' + (props.account ?? 'guest');
  const [episode, setEpisode] = useState<Episode>(() => {
    // Numbers from the retired season may still be remembered here.
    try { return chapters.find(c => String(c.id) === localStorage.getItem(key))?.id ?? chapters[0].id; } catch { return chapters[0].id; }
  });
  const choose = useCallback((id: Episode) => {
    try { localStorage.setItem(key, String(id)); } catch { /* optional */ }
    setEpisode(id);
  }, [key]);
  const sounds = useSounds(episode);
  // The first page arrives, every later one is turned to.
  const seen = useRef(false);
  useEffect(() => { seen.current = true; }, []);
  // Remount to drop the other episode's requests, sheets and screen.
  return <EpisodeGame key={episode} {...props} episode={episode} choose={choose} sounds={sounds} turned={seen.current} />;
}

const titles = { name: '방명록에 이름 남기기', restart: '처음부터 시작할까?', ranking: '시간 랭킹', settings: '소리', guide: '게임 방법' };

function EpisodeGame({ account, onBack, onAccountChanged, gameTitle = '방탈출', episode, choose, sounds, turned }: Entry & {
  episode: Episode; choose: (id: Episode) => void; sounds: Sounds; turned: boolean;
}) {
  const guest = account === undefined, chapter = chapterOf(episode), { fetch, Play } = files[episode];
  const save = useSave(episode, account, () => sounds.play('oops'), onAccountChanged);
  const { state, busy, error } = save, run = state?.run, active = !!run && run.finished === null;
  const [panel, open] = useState<keyof typeof titles | null>(null);
  const [inside, enter] = useState<{ entry: Stage['entry']; turn: number } | null>(null);
  const [opening, setOpening] = useState(false);
  /** What covers the change between the front page and the episode. */
  const [way, setWay] = useState<{ by: 'door' | 'lights'; entry: Stage['entry']; open: boolean; turn: number } | null>(null);
  const root = useRef<HTMLElement>(null), leaving = useRef(false);
  useArrival(root, turned ? 'turn' : onBack ? 'rise' : 'appear');

  useEffect(() => inside ? coverApp() : undefined, [!inside]);
  useEffect(() => { if (state) sounds.load(inside || way ? 'room' : 'menu'); }, [!state, !inside && !way]);
  // Fetched behind the front page, so the door opens at once. A failure is met again, and shown, on entering.
  useEffect(() => { if (state) { void fetch().catch(() => {}); loadDoor(episode); } }, [!state, fetch]);

  function go(entry: Stage['entry']) {
    if (way?.by === 'door' && !way.open) return;
    open(null); save.setIssue(''); sounds.setActive(true);
    // A new story comes in by its door. A saved one is only lit again, and so is anyone who asked for less movement.
    const by = entry && !reduced() ? 'door' : 'lights';
    setWay(last => ({ by, entry, open: false, turn: (last?.turn ?? 0) + 1 }));
    if (by === 'lights') step(entry);
  }
  const step = (entry: Stage['entry']) => enter(last => ({ entry, turn: (last?.turn ?? 0) + 1 }));
  const leave = () => { sounds.setActive(true); enter(null); setWay(last => ({ by: 'lights', entry: null, open: true, turn: (last?.turn ?? 0) + 1 })); };
  const back = onBack && (() => {
    if (leaving.current) return;
    leaving.current = true;
    // The app takes this page down by itself, uncovering the screen it was opened from.
    if (covering()) { onBack(); return; }
    const slide = anim(root.current, [{ translate: '0 0' }, { translate: '0 100%' }], { dur: 260, ease: 'inOut' });
    if (slide) slide.finished.then(onBack, onBack); else onBack();
  });
  const begin = () => guest ? open('name') : go({});
  async function resume() {
    // A second device may have saved more time since this front page opened.
    setOpening(true);
    const latest = await save.load();
    setOpening(false);
    if (latest?.run?.finished === null && !leaving.current) go(null);
  }
  async function ranking() {
    setOpening(true);
    if (await save.load()) open('ranking');
    setOpening(false);
  }
  return createPortal(<section ref={root} className="eg" aria-label={gameTitle}
    onClickCapture={e => { if ((e.target as Element).closest('.primary-button, .secondary-button, .icon-button, .eg-tool, .eg-shelf button, .setting-row, .hs-choices button')) sounds.play('tap'); }}>
    {!inside && <FrontPage episode={episode} choose={choose} gameTitle={gameTitle} state={state} onBack={back}
      show={open} ranking={ranking} sound={sounds.prefs.music || sounds.prefs.effects ? '켜짐' : '꺼짐'} disabled={!state || opening}
      actions={!error && <>
        {active && <button className="secondary-button" aria-label="처음부터 시작" disabled={opening} onClick={() => open('restart')}>처음부터</button>}
        <button className="primary-button" disabled={!state || opening} onClick={() => active ? void resume() : begin()}>
          {!state ? '준비 중…' : active ? '이어하기' : run ? '다시 도전' : chapter.enter}</button>
      </>}>
      <Failure save={save} onBack={back} />
    </FrontPage>}
    {inside && state && <Suspense fallback={<div className="eg-checking" role="status">문을 여는 중…</div>}>
      <Play key={inside.turn} save={save} sounds={sounds} names={state.names} gameTitle={gameTitle} entry={inside.entry} shut={way?.by === 'door' && !way.open} onBack={back}
        leave={leave} again={() => go({ name: guest ? run?.name : undefined })} ranking={ranking} choose={choose} />
    </Suspense>}
    {way?.by === 'door' && <Door key={way.turn} episode={episode} ready={fetch} sound={sounds.play} dark={() => step(way.entry)}
      open={() => setWay(now => now && { ...now, open: true })} done={() => setWay(null)} />}
    {way?.by === 'lights' && <Lights key={way.turn} done={() => setWay(null)} />}
    {panel && (state || panel === 'guide' || panel === 'settings') && <Modal title={titles[panel]} close={() => open(null)} busy={busy}>
      <div className="eg-content">
        {panel === 'name' && <NameForm previous={run?.name} start={name => go({ name })} />}
        {panel === 'restart' && <>
          <p>이 편의 진행 기록이 사라지고 처음부터 시작해요.<br />최고 기록은 그대로 남아요.</p>
          <button className="primary-button" onClick={() => go({ name: guest ? run?.name : undefined })}>처음부터 시작</button>
          <button className="eg-link" onClick={() => open(null)}>취소</button>
        </>}
        {panel === 'ranking' && state && <Ranking episode={episode} state={state} guest={guest} />}
        {panel === 'guide' && <><Guide guest={guest} /><button className="primary-button" onClick={() => open(null)}>알겠어요</button></>}
        {panel === 'settings' && <Settings sounds={sounds} close={() => open(null)} />}
      </div>
    </Modal>}
  </section>, document.body);
}
