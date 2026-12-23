import { Suspense, useCallback, useEffect, useState, type ComponentType } from 'react';
import { createPortal } from 'react-dom';
import type { Names } from '../../shared/escape';
import { chapterOf, chapters, type Episode } from '../../shared/season';
import { lazyScreen } from '../components/ScreenLoadBoundary';
import { coverApp } from '../motion';
import { useSounds, type Sounds } from './audio';
import { Icon } from './Icon';
import { Failure, FrontPage, Modal, NameForm, Ranking, Settings } from './Panels';
import { useSave, type Save } from './save';
import './escape.css';

/** What an episode is given once its door opens. */
export interface Stage {
  save: Save; sounds: Sounds; names: Names; gameTitle: string;
  /** Null picks up the saved run. Otherwise a new one begins, under this name if a guest plays. */
  entry: { name?: string } | null;
  onBack?: () => void; leave: () => void; again: () => void; ranking: () => void; choose: (id: Episode) => void;
}
// One file per episode, so a visit downloads only the one it plays.
const play = (fetch: () => Promise<{ default: ComponentType<Stage> }>) => ({ fetch, Play: lazyScreen(fetch) });
const files: Record<Episode, ReturnType<typeof play>> = { 101: play(() => import('./house/Episode1')), 102: play(() => import('./house/Episode2')) };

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
  // Remount to drop the other episode's requests, sheets and screen.
  return <EpisodeGame key={episode} {...props} episode={episode} choose={choose} sounds={sounds} />;
}

const titles = { name: '방명록에 이름 남기기', restart: '처음부터 시작할까?', ranking: '시간 랭킹', settings: '설정' };

function EpisodeGame({ account, onBack, onAccountChanged, gameTitle = '방탈출', episode, choose, sounds }: Entry & {
  episode: Episode; choose: (id: Episode) => void; sounds: Sounds;
}) {
  const guest = account === undefined, chapter = chapterOf(episode), { fetch, Play } = files[episode];
  const save = useSave(episode, account, () => sounds.play('oops'), onAccountChanged);
  const { state, busy, error } = save, run = state?.run, active = !!run && run.finished === null;
  const [panel, open] = useState<keyof typeof titles | null>(null);
  const [inside, enter] = useState<{ entry: Stage['entry']; turn: number } | null>(null);
  const [opening, setOpening] = useState(false);

  useEffect(() => inside ? coverApp() : undefined, [!inside]);
  useEffect(() => { if (state) sounds.load(inside ? 'room' : 'menu'); }, [!state, !inside]);
  // Fetched behind the front page, so the door opens at once. A failure is met again, and shown, on entering.
  useEffect(() => { if (state) void fetch().catch(() => {}); }, [!state, fetch]);

  function go(entry: Stage['entry']) {
    open(null); save.setIssue(''); sounds.setActive(true);
    enter(last => ({ entry, turn: (last?.turn ?? 0) + 1 }));
  }
  const leave = () => { sounds.setActive(false); enter(null); };
  const begin = () => guest ? open('name') : go({});
  async function ranking() {
    setOpening(true);
    if (await save.load()) open('ranking');
    setOpening(false);
  }
  return createPortal(<section className="eg" aria-label={gameTitle} onPointerDown={sounds.unlock} onPointerUp={sounds.unlock} onKeyDown={sounds.unlock}
    onClickCapture={e => { if ((e.target as Element).closest('.primary-button, .secondary-button, .icon-button, .eg-tool, .eg-shelf button, .hs-choices button')) sounds.play('tap'); }}>
    {!inside && <FrontPage episode={episode} choose={choose} gameTitle={gameTitle} guest={guest} state={state} onBack={onBack}
      settings={() => open('settings')} disabled={!state && !error}>
      <Failure save={save} onBack={onBack} />
      {!error && <div className="eg-actions">
        <div className="eg-pair">
          <button className="primary-button" disabled={!state || opening} onClick={() => active ? go(null) : begin()}>
            {!state ? '준비 중…' : active ? '이어하기' : run ? '다시 도전' : chapter.enter}</button>
          <button className="secondary-button" disabled={!state || opening} onClick={ranking}><Icon name="cup" size={25} />랭킹</button>
        </div>
        {active && <button className="eg-link" onClick={() => open('restart')}>처음부터 시작</button>}
      </div>}
    </FrontPage>}
    {inside && state && <Suspense fallback={<div className="eg-checking" role="status">문을 여는 중…</div>}>
      <Play key={inside.turn} save={save} sounds={sounds} names={state.names} gameTitle={gameTitle} entry={inside.entry} onBack={onBack}
        leave={leave} again={() => go({ name: guest ? run?.name : undefined })} ranking={ranking} choose={choose} />
    </Suspense>}
    {panel && state && <Modal title={titles[panel]} close={() => open(null)} busy={busy}>
      <div className="eg-content">
        {panel === 'name' && <NameForm previous={run?.name} start={name => go({ name })} />}
        {panel === 'restart' && <>
          <p>이 편의 진행 기록이 사라지고 처음부터 시작해요.<br />최고 기록은 그대로 남아요.</p>
          <button className="primary-button" onClick={() => go({ name: guest ? run?.name : undefined })}>처음부터 시작</button>
          <button className="eg-link" onClick={() => open(null)}>취소</button>
        </>}
        {panel === 'ranking' && <Ranking episode={episode} state={state} guest={guest} />}
        {panel === 'settings' && <Settings sounds={sounds} close={() => open(null)} />}
      </div>
    </Modal>}
  </section>, document.body);
}
