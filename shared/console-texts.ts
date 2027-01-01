import type { Card, Subject, TableField } from './console';
import { closedProblem, guideProblem, GUIDES, isClosable, isGuided, originalClosed, type ClosableId, type GuideId } from './guides';

/** What players read about a game or a product, one field each. Null is the original (shared/guides.ts). */
const guide = (id: GuideId): TableField => ({ type: 'table', key: `text.guide.${id}`, label: '게임 방법 글', valid: value => guideProblem(id, value),
  rows: value => ((value as string[] | null) ?? GUIDES[id].lines({})).map(line => line.replaceAll('**', '').replace('\n', ': ')) });
const closed = (id: ClosableId, why: 'rest' | 'off'): TableField => ({ type: 'table', key: `text.${why}.${id}`, label: why === 'rest' ? '쉬는 날 글' : '꺼졌을 때 글', valid: closedProblem,
  rows: value => [((value as string | null) ?? originalClosed(id, why)).replaceAll('\n', ' / ')] });
export const textCard = (id: string): Card | undefined => isClosable(id) ? { title: '설명 글', when: 'now', lines: [...(isGuided(id) ? [guide(id)] : []), closed(id, 'rest'), closed(id, 'off')] } : undefined;
export const withTexts = (subject: Subject): Subject => ({ ...subject, texts: textCard(subject.id) });
