import { useEffect, useState } from 'react';
import { formatClock, score, type EscapeRun } from '../../shared/escape';
import type { Clock } from './clock';
import { Icon } from './Icon';

type Props = { run: EscapeRun; clock: Clock };

// The room stays visible during the ending dialogue, after the record is final.
export function Timer({ run, clock }: Props) {
  return <time className="eg-time"><Icon name="time" size={24} />
    {run.finished === null ? <RunningTime run={run} clock={clock} /> : formatClock(score(run))}
  </time>;
}

// Drawn once a second, as the second turns. The result shows the exact time.
function RunningTime({ run, clock }: Props) {
  const [shown, show] = useState(() => score(run) + clock.time());
  useEffect(() => {
    let timer = 0;
    const tick = () => {
      const ms = score(run) + clock.time();
      show(ms);
      timer = window.setTimeout(tick, 1000 - ms % 1000);
    };
    tick();
    return () => clearTimeout(timer);
  }, [run, clock]);
  return formatClock(shown);
}
