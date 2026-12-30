import { floorOf, glass, inRoom, load, shadow, spriteSrc, wallsOf, type Looks } from './art';
import { posed, standing } from './figure';
import { ids, type Layout } from './layout';

/** What a look is made of. Without all of it the room would show a hole for a moment. */
export const dressed = (layout: Layout): string[] => [floorOf(layout), wallsOf(layout), ...standing(layout.look, 's').map(({ name }) => name)];
/** Loads what a look is made of, and once more when it has become another one meanwhile. */
export async function gather(next: () => Layout) {
  for (let had = '';;) {
    const names = dressed(next());
    if (names.join() === had) return;
    had = names.join();
    await Promise.all(names.map(name => load(spriteSrc(name))));
  }
}
/** Everything the room needs before it can be shown whole. */
export function needed(layout: Layout, looks: Looks) {
  const names = [...dressed(layout), ...posed(layout), 'girl.shadow'];
  for (const id of ids) if (id !== 'girl' && !layout[id].stored) names.push(inRoom(id, layout[id].turn, looks), shadow(id, layout[id]).name);
  if (!layout.dome.stored) names.push(glass);
  return names;
}
/** What small pictures of these rooms need. They are shown without it too, only not whole. */
export const pictures = (rooms: Layout[]) => Promise.race([
  Promise.all(rooms.flatMap(room => needed(room, {})).map(name => load(spriteSrc(name)).catch(() => {}))),
  new Promise(resolve => setTimeout(resolve, 4000)),
]);
