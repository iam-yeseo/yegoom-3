import { useCallback, useState } from 'react';
import { stockInfo } from '../../shared/stocks';
import type { StockMarketView } from '../../shared/stock-types';
import { ApiFailure } from '../api';
import { StockBadge } from '../components/StockBadge';
import {
  clockText, dayChange, holdingMetrics, holdingsTotal, marketStatus, percent, pricedAt, signed, tradedToday, upDown, won, type Holding,
} from '../stock-portfolio';
import type { StockClient } from '../stock-preview';
import { useTickPolling, type Clocked } from '../useTickPolling';
import { Icon } from './Icons';
import { Message, Waiting, Window } from './Window';

export type BoardMarket = StockClient['market'];

function HoldingRow({ stock }: { stock: Holding }) {
  const company = stockInfo(stock.ticker);
  const { average, value, pnl, rate } = holdingMetrics(stock);
  const delisted = stock.status === 'delisted';
  const tag = delisted ? '상장폐지' : stock.halted ? '거래 정지' : null;
  return <li data-ticker={stock.ticker}>
    {company && <StockBadge stock={company} gray={delisted}/>}
    <div>
      <strong>{company?.name ?? stock.ticker}{tag && <i>{tag}</i>}</strong>
      <small>{won(stock.held)}주<span> · 평균 {won(average)}G</span></small>
    </div>
    <div className="mr-worth">
      <strong>{won(value)}G</strong>
      <small data-change={upDown(pnl)}>{signed(pnl)}G ({percent(rate)})</small>
    </div>
  </li>;
}

export function StockBoard({ market, close }: { market: BoardMarket; close: () => void }) {
  const [view, setView] = useState<StockMarketView | null>(null);
  const [error, setError] = useState<{ moved?: string } | null>(null);

  // Only mounted after arrival. Read the whole portfolio so a purchase at
  // an unchanged price is reflected on the next visit or manual refresh.
  const load = useCallback(async (current: () => boolean): Promise<Clocked> => {
    try {
      const result = await market();
      if (!current()) return null;
      if ('unchanged' in result || !Array.isArray(result.stocks)) throw new Error();
      setView(result);
      setError(null);
      return result;
    } catch (failure) {
      if (!current()) return null;
      // An old price must not look like the current one.
      setView(null);
      setError({ moved: failure instanceof ApiFailure && failure.code === 'ACCOUNT_CHANGED' ? failure.message : undefined });
      return null;
    }
  }, [market]);
  const { refresh, refreshing } = useTickPolling(load);

  if (!view) {
    const failed = error && !refreshing;
    return <Window key="room" title="주식 전광판" close={close} kind="mr-stocks" footer={failed &&
      <button type="button" className="mr-button" onClick={refresh}>시세 다시 불러오기</button>}>
      {failed ? <Message alert title="시세를 새로 불러오지 못했어요">{error.moved ?? <>가진 주식은 그대로 있어요.<br/>잠시 뒤 다시 불러와 주세요.</>}</Message>
        : <Waiting>시세를 불러오는 중…</Waiting>}
    </Window>;
  }
  const mine = view.stocks.filter(stock => stock.held > 0);
  if (!mine.length) return <Window key="room" title="주식 전광판" close={close} kind="mr-stocks"
    footer={<button type="button" className="mr-button" onClick={close}>방으로 돌아가기</button>}>
    <Message icon={<Icon name="chart" size={34}/>} title="아직 가진 주식이 없어요.">주식을 사면 여기에 모여요.<br/>사고파는 건 주식 시장에서 해요.</Message>
  </Window>;

  const totals = holdingsTotal(mine), today = dayChange(mine), { open, opensAt, closesAt } = view.market;
  return <Window key="room" title="주식 전광판" close={close} kind="mr-stocks" footer={<div className="mr-as-of">
    <span role="status">{refreshing ? '시세를 불러오는 중…' : pricedAt(view)}</span>
    <button type="button" className="mr-text-button" onClick={refresh} disabled={refreshing}>새로고침</button>
  </div>}>
    <div className="mr-portfolio">
      <div className="mr-total">
        <p><span>내 주식</span><strong>{won(totals.value)}<b>G</b></strong></p>
        <dl>
          <div><dt>평가손익</dt><dd data-change={upDown(totals.pnl)}>{signed(totals.pnl)}G</dd></div>
          <div><dt>{tradedToday(view.market, view.serverTime) ? '오늘' : '지난 거래일'}</dt><dd data-change={upDown(today)}>{signed(today)}G</dd></div>
        </dl>
        <p className="mr-market" data-open={open}><strong>{marketStatus(view.market, view.serverTime)}</strong>
          {open && <span>{clockText(opensAt)}~{clockText(closesAt)}</span>}</p>
      </div>
      <div className="mr-own">
        <p className="mr-list-head"><strong>{mine.length}종목</strong><span>수익률 <b data-change={upDown(totals.pnl)}>{percent(totals.rate)}</b></span></p>
        <ul className="mr-holdings mr-scroll" aria-label="내 보유 주식" tabIndex={0}>
          {mine.map(stock => <HoldingRow key={stock.ticker} stock={stock}/>)}
        </ul>
      </div>
    </div>
  </Window>;
}
