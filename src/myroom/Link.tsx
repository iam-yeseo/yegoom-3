import { useState } from 'react';
import { copy } from './invite';
import { Window } from './Window';

/** The address of a room that could not be put into the clipboard. */
export function LinkWindow({ link, close, copied }: { link: string; close: () => void; copied: () => void }) {
  const [failed, setFailed] = useState(0);
  return <Window title="링크를 직접 복사해 주세요" close={close} kind="mr-link" footer={<div className="mr-pair">
    <button type="button" className="mr-button quiet" onClick={close}>닫기</button>
    <button type="button" className="mr-button" onClick={() => void copy(link).then(done => { if (done) copied(); else setFailed(n => n + 1); })}>다시 복사</button></div>}>
    <p>자동으로 복사하지 못했어요. 클립보드 권한을 확인하고 다시 시도해 주세요.</p>
    <p className="mr-address" data-notouchfx="">{link}</p>
    <p className="mr-small" role={failed ? 'alert' : undefined} key={failed}>{failed ? '아직 복사하지 못했어요. 잠시 후 다시 시도해 주세요.' : '로그인한 예굼방 플레이어만 들어올 수 있어요.'}</p>
  </Window>;
}
