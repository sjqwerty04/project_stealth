import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { attachPageLog, dumpConsole, ensureAuthed, saveEvidence } from './helpers';

const TMDB_MOVIE = {
  id: 155,
  title: 'The Dark Knight',
  release_date: '2008-07-18',
  runtime: 152,
  poster_path: '/qJ2tW6WMUDux911r6m7haRef0WH.jpg',
  backdrop_path: '/qJ2tW6WMUDux911r6m7haRef0WH.jpg',
  overview: 'Batman faces the Joker.',
  genres: [{ name: 'Action' }, { name: 'Crime' }],
  vote_average: 8.5,
  vote_count: 10000,
  tagline: '',
};

const SAMPLE_Q = 'Is this the movie that started the Fast franchise?';
const FOLLOW_UP = 'Who directed it?';

async function stubFilmDetail(page: Page) {
  await page.route(/api\.themoviedb\.org\/3\/movie\/155\/watch\/providers/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      json: { results: { US: { link: '', flatrate: [], rent: [], buy: [] } } },
    }),
  );
  await page.route(/api\.themoviedb\.org\/3\/movie\/155\/credits/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      json: { crew: [{ job: 'Director', id: 525, name: 'Christopher Nolan' }], cast: [] },
    }),
  );
  await page.route(/api\.themoviedb\.org\/3\/movie\/155\/(videos|images|external_ids)/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      json: { results: [], logos: [], imdb_id: null },
    }),
  );
  await page.route(/api\.themoviedb\.org\/3\/movie\/155(\?|$)/, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', json: TMDB_MOVIE }),
  );
  await page.route('**/api/reddit-context**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      json: {
        suggestedQuestions: [SAMPLE_Q, 'What is the Joker actually after?'],
        snippets: [],
        blocked: false,
      },
    }),
  );
  await page.route('**/api/movie-known-for**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', json: { knownFor: '' } }),
  );
  await page.route('**/api/letterboxd-rating**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', json: { rating: null } }),
  );
  await page.route('**/api/imdb-techspecs**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      json: { isImax: false, isDolbyAtmos: false, isDolbyVision: false },
    }),
  );
  await page.route('**/api/movie-chat', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      json: {
        text: 'Yes. *The Dark Knight* (2008) is the Nolan film that defined this Batman.',
        recommendations: [],
      },
    }),
  );
}

async function shot(page: Page, testInfo: { project: { name: string } }, name: string) {
  const dir = path.join(process.cwd(), 'artifacts', 'verify', `movie-chat-sheet-${testInfo.project.name}`);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  return file;
}

test.describe('Ask AI chat sheet', () => {
  test.describe.configure({ timeout: 180_000 });

  test.afterEach(async ({}, testInfo) => {
    await saveEvidence(testInfo, 'movie-chat-sheet');
  });

  test('sample question opens the sheet with a usable composer above the tab bar', async ({ page }, testInfo) => {
    const logs = await attachPageLog(page);
    await ensureAuthed(page);
    await stubFilmDetail(page);
    await page.goto('/movie/155');
    await expect(page.getByTestId('orbit-cta')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('starter-prompt').first()).toBeVisible({ timeout: 20_000 });

    const before = await shot(page, testInfo, 'before-open');
    await testInfo.attach('before-open', { path: before, contentType: 'image/png' });

    await page.getByTestId('starter-prompt').first().click();
    const sheet = page.locator('[data-testid="movie-chat-sheet"][data-open="true"]');
    await expect(sheet).toBeVisible();
    const input = page.getByTestId('movie-chat-input');
    const send = page.getByTestId('movie-chat-send');
    await expect(input).toBeVisible();
    await expect(send).toBeVisible();
    await expect.poll(async () => {
      return page.evaluate(() => {
        const el = document.querySelector('[data-testid="movie-chat-composer"]');
        if (!el) return 9999;
        const box = el.getBoundingClientRect();
        return Math.max(0, box.bottom - window.innerHeight);
      });
    }).toBe(0);

    const layout = await page.evaluate(() => {
      const inputEl = document.querySelector('[data-testid="movie-chat-input"]') as HTMLElement | null;
      const composer = document.querySelector('[data-testid="movie-chat-composer"]') as HTMLElement | null;
      const tab = document.querySelector('[data-testid="tab-bar"]') as HTMLElement | null;
      const sheetEl = document.querySelector('[data-testid="movie-chat-sheet"]') as HTMLElement | null;
      if (!inputEl || !composer || !tab || !sheetEl) return null;
      const inputBox = inputEl.getBoundingClientRect();
      const hitX = Math.round(inputBox.left + inputBox.width / 2);
      const hitY = Math.round(inputBox.top + inputBox.height / 2);
      const hit = document.elementFromPoint(hitX, hitY);
      return {
        inputBox: { top: inputBox.top, bottom: inputBox.bottom, left: inputBox.left, right: inputBox.right },
        sheetZ: Number(getComputedStyle(sheetEl).zIndex),
        tabZ: Number(getComputedStyle(tab).zIndex),
        viewH: window.innerHeight,
        viewW: window.innerWidth,
        hitComposer: Boolean(hit?.closest('[data-testid="movie-chat-composer"]')),
        hitTab: Boolean(hit?.closest('[data-testid="tab-bar"]')),
      };
    });

    expect(layout, 'composer, input, sheet, and tab bar should all be in the DOM').not.toBeNull();
    expect(layout!.sheetZ).toBeGreaterThan(layout!.tabZ);
    expect(layout!.inputBox.top).toBeGreaterThan(0);
    expect(layout!.inputBox.bottom).toBeLessThanOrEqual(layout!.viewH + 2);
    expect(layout!.inputBox.left).toBeGreaterThanOrEqual(0);
    expect(layout!.inputBox.right).toBeLessThanOrEqual(layout!.viewW + 2);
    expect(layout!.hitTab, 'tab bar must not steal taps from the composer').toBe(false);
    expect(layout!.hitComposer, 'taps on the input must hit the Ask AI composer').toBe(true);

    await expect(page.getByTestId('movie-chat-user')).toContainText(SAMPLE_Q);
    await expect(page.getByTestId('movie-chat-reply').locator('em')).toHaveText('The Dark Knight');
    await expect(page.getByTestId('movie-chat-reply')).not.toContainText('*The Dark Knight*');

    await input.fill(FOLLOW_UP);
    await send.click();
    await expect(page.getByTestId('movie-chat-user').nth(1)).toContainText(FOLLOW_UP);

    const after = await shot(page, testInfo, 'after-follow-up');
    await testInfo.attach('after-follow-up', { path: after, contentType: 'image/png' });
    await dumpConsole(page, 'movie-chat-sheet', testInfo.project.name, logs);
  });

  test('Ask AI button and in-sheet sample questions keep the composer usable', async ({ page }, testInfo) => {
    const logs = await attachPageLog(page);
    await ensureAuthed(page);
    await stubFilmDetail(page);
    await page.goto('/movie/155');
    await expect(page.getByTestId('ask-ai-cta')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('ask-ai-cta').click();

    const sheet = page.locator('[data-testid="movie-chat-sheet"][data-open="true"]');
    await expect(sheet).toBeVisible();
    await expect(page.getByTestId('movie-chat-input')).toBeVisible();
    await expect.poll(async () => {
      return page.evaluate(() => {
        const el = document.querySelector('[data-testid="movie-chat-composer"]');
        if (!el) return 9999;
        const box = el.getBoundingClientRect();
        return Math.max(0, Math.round(box.bottom - window.innerHeight));
      });
    }).toBe(0);
    await expect(page.getByTestId('movie-chat-starters').getByTestId('starter-prompt').first()).toBeVisible();

    await page.getByTestId('movie-chat-starters').getByTestId('starter-prompt').first().click();
    await expect(page.getByTestId('movie-chat-user')).toContainText(SAMPLE_Q);
    await expect(page.getByTestId('movie-chat-input')).toBeVisible();
    await expect(page.getByTestId('movie-chat-send')).toBeVisible();

    const after = await shot(page, testInfo, 'ask-ai-button');
    await testInfo.attach('ask-ai-button', { path: after, contentType: 'image/png' });
    await dumpConsole(page, 'movie-chat-sheet', testInfo.project.name, logs);
  });
});
