import { OLYMPICS, OLYMPIC_END } from '../../shared/olympics/rules';
import { tabs } from '../components/UI';

/** Shares the header and dashboard layout, without loading their data or controls. */
export function DesktopHeaderSkeleton() {
  return <div className="pc-header pc-loading-head" aria-hidden="true"><div>
    <span className="pc-actions"><i className="home-icon"/><i className="pc-line-ghost"/></span>
    <span className="pc-menu-ghost">{tabs.map(tab => <i key={tab.path}/>)}</span>
    <span className="pc-actions"><i className="pc-line-ghost"/><i/><i/><i/></span>
  </div></div>;
}

function TileCard({ count }: { count: number }) {
  return <div className="home-section">
    <div className="home-section-title"><i className="pc-line-ghost"/></div>
    <div className="home-grid five">
      {Array.from({ length: count }, (_, i) => <div className="home-tile" key={i}>
        <i className="home-icon"/><i className="pc-line-ghost"/>
      </div>)}
    </div>
  </div>;
}

function Task() {
  return <><i className="home-icon"/><span><i className="pc-line-ghost"/><i className="pc-line-ghost"/></span><i className="pc-action-ghost"/></>;
}

// Once bootstrap arrives, the server's summary determines whether the event card is present.
export function DesktopSkeleton({ event = Date.now() < OLYMPIC_END + OLYMPICS.afterglowMs }: { event?: boolean }) {
  return <div className="pc-main-grid pc-loading" role="status" aria-label="불러오는 중">
    <div className="pc-stack" aria-hidden="true">
      <div className="pc-hero">
        <div><i/><i/><i/><i/></div>
        <div className="pc-home-room"/>
      </div>
      {event && <div className="card olympics-card"><Task/></div>}
      <TileCard count={10}/>
      <TileCard count={5}/>
    </div>
    <div className="pc-rail" aria-hidden="true">
      <div className="home-section">
        <div className="home-section-title"><i className="pc-line-ghost"/></div>
        <div className="todo-card">
          <ul className="todo-list">{[0, 1, 2].map(i => <li className="todo-row" key={i}><Task/></li>)}</ul>
          <div className="home-expand"/>
        </div>
      </div>
      <div className="home-section">
        <div className="home-section-title"><i className="pc-line-ghost"/></div>
        <div className="ranking-preview">{[0, 1, 2, 3].map(i =>
          <div key={i} className="ranking-preview-row"><i/><i className="pc-line-ghost"/><i className="pc-line-ghost"/></div>)}</div>
      </div>
      <div className="home-section">
        <div className="home-section-title"><i className="pc-line-ghost"/></div>
        <div className="pc-messages">{[0, 1].map(i => <span key={i}><i/><i className="pc-line-ghost"/></span>)}</div>
      </div>
    </div>
  </div>;
}
