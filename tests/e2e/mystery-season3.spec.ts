import { expect, test, type Page } from '@playwright/test';
import { FEATURES } from '../../shared/balance';
import { EPISODES } from '../../shared/mystery/episodes';
import { PUZZLE_IDS, SCENE_ORDER, type PuzzleAnswer } from '../../shared/mystery/types';
import { SEASONS } from '../../src/mystery/episodes';
import type { EpisodePublic, Widget } from '../../src/mystery/episodes/types';
import { recordKey, saveKey } from '../../src/mystery/local-client';
import { MYSTERY_ROUTES } from '../mystery-routes';
import { accuse, arrange, close, combine, dialog, enter, face, open, readAll, startRun, useFromBag } from './mystery-steps';

test.skip(!FEATURES.mystery, '예굼탐정단 is closed (FEATURES.mystery is off)');
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true });
const season = SEASONS.find(entry => entry.id === 's3')!;
const direction = { north: '북쪽', east: '동쪽', south: '남쪽', west: '서쪽' } as const;

async function picture(page: Page, episode: EpisodePublic, file: string) {
  const image = page.locator(`img[src="/mystery/${episode.episodeId}/${file}.webp"]`);
  await expect(image).toBeVisible();
  await expect(image).toHaveJSProperty('complete', true);
  expect(await image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
}

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
    [...document.querySelectorAll('dialog[open], .mystery-bottom')].every(node => node.scrollWidth <= node.clientWidth + 1))).toBe(true);
}

/** Survey all four walls using the objects in the artwork, then use the target list for return visits. */
async function survey(page: Page, episode: EpisodePublic) {
  for (const scene of SCENE_ORDER) {
    await face(page, direction[scene]);
    await picture(page, episode, `room-${scene}`);
    await expect(page.locator('.mystery-hotspot')).toHaveCount(3);
    const reveal = page.locator('.mystery-toggle');
    await reveal.click();
    await expect(page.locator('.mystery-hotspot-label:visible')).toHaveCount(3);
    expect(await page.locator('.mystery-hotspot-label').evaluateAll(labels => labels.every(label => {
      const box = label.parentElement!.getBoundingClientRect(), rect = label.getBoundingClientRect();
      return box.left <= rect.left && box.right >= rect.right && label.scrollWidth <= label.clientWidth + 1;
    }))).toBe(true);
    await reveal.click();
    for (const spot of episode.hotspots.filter(spot => spot.sceneId === scene)) {
      const view = episode.views[spot.id]!;
      await page.locator('.mystery-scene').getByRole('button', { name: `${spot.label} 조사`, exact: true }).click();
      await expect(dialog(page).locator('h2')).toHaveText(view.title);
      if (view.widget?.kind === 'statements') {
        for (const _ of episode.suspects) await dialog(page).getByRole('button', { name: '진술 듣기' }).first().click();
        await expect(dialog(page).locator('q')).toHaveCount(3);
      }
      if (spot.id === 'ep13_north_phones') {
        await dialog(page).getByRole('button', { name: /소리 재생/ }).first().click();
        await expect(dialog(page).getByRole('button', { name: /재생 중지/ })).toBeVisible();
      }
      await fits(page);
      await close(page);
    }
  }
}

async function submit(page: Page, widget: Widget, answer: PuzzleAnswer, spotId: string) {
  const panel = dialog(page);
  if (widget.kind === 'choice' && 'choices' in answer) {
    for (const field of widget.fields) {
      const label = field.options.find(option => option.id === answer.choices[field.id])!.label;
      await panel.getByRole('radiogroup', { name: field.label, exact: true }).getByRole('radio', { name: label, exact: true }).click();
    }
    if (widget.preview) {
      const key = widget.preview.fields.map(field => answer.choices[field]).join('|');
      await expect(panel.locator('.mystery-preview')).toContainText(widget.preview.frames[key]!);
    }
    if (['ep13_north_deck', 'ep14_east_bells', 'ep15_west_player', 'ep16_north_can', 'ep17_north_deck', 'ep18_north_mixer'].includes(spotId)) {
      const listen = panel.getByRole('button', { name: '선택 듣기', exact: true });
      await listen.click();
      // This only exists after every buffer was decoded and scheduled.
      await expect(panel.locator('.mystery-listening-time')).toHaveCount(1);
      await panel.getByRole('button', { name: '재생 중지', exact: true }).click();
      await expect(listen).toBeVisible();
    }
    await panel.getByRole('button', { name: widget.submit, exact: true }).click();
  } else if (widget.kind === 'pick' && 'picks' in answer) {
    for (const id of answer.picks) {
      const label = widget.options.find(option => option.id === id)!.label;
      await panel.getByRole('checkbox', { name: label, exact: true }).click();
    }
    await panel.getByRole('button', { name: widget.submit, exact: true }).click();
  } else if (widget.kind === 'order' && 'order' in answer) {
    await arrange(page, answer.order.map(id => widget.cards.find(card => card.id === id)!.label), widget.submit);
  } else if (widget.kind === 'code' && 'code' in answer) {
    await enter(page, answer.code);
  } else throw new Error(`Unexpected puzzle input for ${widget.kind}`);
}

/** Routes supply the selections. Every action that advances the case goes through the UI. */
async function solve(page: Page, episode: EpisodePublic) {
  const { secrets } = EPISODES[episode.episodeId]!;
  const route = MYSTERY_ROUTES[episode.episodeId]!;
  for (const puzzle of PUZZLE_IDS) {
    for (const action of route[puzzle]) {
      if (action.type === 'useItem') {
        const spot = episode.hotspots.find(entry => entry.id === action.target.id)!;
        await useFromBag(page, secrets.items[action.itemId]!.name);
        await open(page, direction[spot.sceneId], spot.label);
        await expect(dialog(page).locator('.mystery-gains')).toBeVisible();
      } else if (action.type === 'combine') {
        const [a, b] = action.itemIds;
        await combine(page, secrets.items[a]!.name, secrets.items[b]!.name);
        await expect(dialog(page).locator('.mystery-paper')).toBeVisible();
      } else if (action.type === 'submitPuzzle') {
        const { answer } = action;
        if ('claimId' in answer) {
          await readAll(page);
          const claim = episode.deduction.claims!.find(entry => entry.id === answer.claimId)!;
          await accuse(page, claim.label, answer.clueIds.map(id => secrets.clues[id]!.name));
          await expect(dialog(page).locator('.mystery-solved-mark')).toBeVisible();
        } else {
          const spot = episode.hotspots.find(entry => {
            const widget = episode.views[entry.id]!.widget;
            return widget && 'puzzleId' in widget && widget.puzzleId === puzzle;
          })!;
          const view = episode.views[spot.id]!;
          await open(page, direction[spot.sceneId], spot.label);
          await submit(page, view.widget!, answer, spot.id);
          if (view.exit) {
            await dialog(page).getByRole('button', { name: view.exit.confirm!, exact: true }).click();
            return;
          }
          await expect(dialog(page).locator('.mystery-gains')).toBeVisible();
        }
      } else continue; // Inspections and statements were covered on the tour, records in the notebook.
      await close(page);
    }
  }
}

test('예굼탐정단 시즌 3: a returning player can investigate EP.13–18 through the finale on a phone', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  // Only previous seasons are seeded. Ordinary endings must be enough to open this season.
  await page.addInitScript(keys => {
    for (const key of keys) localStorage.setItem(key, JSON.stringify({
      firstStartedAt: 1000, endingsSeen: ['normal'],
      firstClear: { runId: key, ending: 'normal', clearedAt: 61000, elapsedMs: 60000, activeMs: 60000, hintSteps: 0, wrongAttempts: 0, rewardGold: 0 },
    }));
  }, SEASONS.slice(0, 2).flatMap(entry => entry.episodes.map(episode => recordKey('preview', episode.episodeId))));
  await page.goto('/#/preview/play/mystery');
  // The season with a case to solve is the one that opens.
  await expect(page.getByRole('tab', { name: '시즌 3' })).toHaveAttribute('aria-selected', 'true');
  const cards = page.locator('.mystery-episode');
  await expect(cards).toHaveCount(6);
  await expect(cards.and(page.locator(':disabled'))).toHaveCount(5);
  await cards.first().click();
  for (const [index, episode] of season.episodes.entries()) await test.step(episode.number, async () => {
    await expect(page.locator('.mystery-lobby h2')).toHaveText(episode.title);
    await picture(page, episode, 'cover');
    await startRun(page);
    await survey(page, episode);
    await solve(page, episode);
    await expect(page.locator('.mystery-ending')).toBeVisible();
    await picture(page, episode, 'ending-true');
    await fits(page);
    const run = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null'), saveKey('preview', episode.episodeId));
    expect(run).toMatchObject({ status: 'completed', ending: 'true', solvedPuzzleIds: [...PUZZLE_IDS] });
    expect(run.wrongAttempts).toEqual({});
    const next = season.episodes[index + 1];
    if (next) {
      await expect(page.locator('.mystery-bridge')).toBeVisible();
      await page.getByRole('button', { name: `다음 사건: ${next.number} ${next.title}`, exact: true }).click();
    } else {
      const ending = page.locator('.mystery-ending');
      await ending.getByRole('button', { name: '소리 재생' }).click();
      await expect(ending.locator('.mystery-listening-time')).toHaveCount(1);
      await ending.getByRole('button', { name: '재생 중지' }).click();
      await expect(page.locator('.mystery-bridge.is-finale')).toContainText('시즌 3');
      await expect(page.getByRole('button', { name: /다음 사건/ })).toHaveCount(0);
    }
  });
  expect(errors).toEqual([]);
});
