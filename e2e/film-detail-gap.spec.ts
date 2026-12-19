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

async function stubFilmDetail(page: Page) {
  await page.route(/api\.themoviedb\.org\/3\/movie\/155\/watch\/providers/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      json: {
        results: {
          US: {
            link: 'https://www.themoviedb.org/movie/155/watch?locale=US',
            flatrate: [
              { provider_id: 8, provider_name: 'Netflix', logo_path: '/netflix.jpg', display_priority: 1 },
              { provider_id: 119, provider_name: 'Amazon Prime Video', logo_path: '/prime.jpg', display_priority: 2 },
            ],
            rent: [{ provider_id: 2, provider_name: 'Apple TV Store', logo_path: '/apple.jpg', display_priority: 1 }],
            buy: [{ provider_id: 9, provider_name: 'Amazon Video', logo_path: '/amazon.jpg', display_priority: 1 }],
          },
        },
      },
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
}

test.describe('film detail gap', () => {
  test.describe.configure({ timeout: 180_000 });

  test.afterEach(async ({}, testInfo) => {
    await saveEvidence(testInfo, 'film-detail-gap');
  });

  test('Orbit/Ask AI sits tight above Where to watch', async ({ page }, testInfo) => {
    const logs = await attachPageLog(page);
    await ensureAuthed(page);
    await stubFilmDetail(page);
    await page.goto('/movie/155');
    await expect(page.getByTestId('orbit-cta')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('where-to-watch')).toBeVisible({ timeout: 20_000 });

    await page.getByTestId('orbit-cta').evaluate((node) => {
      node.scrollIntoView({ block: 'center', inline: 'nearest' });
    });
    const gap = await page.evaluate(() => {
      const orbit = document.querySelector('[data-testid="orbit-cta"]');
      const watch = document.querySelector('[data-testid="where-to-watch"]');
      if (!orbit || !watch) return null;
      const orbitRow = orbit.parentElement ?? orbit;
      return Math.round(watch.getBoundingClientRect().top - orbitRow.getBoundingClientRect().bottom);
    });

    expect(gap, `gap between Orbit row and Where to watch was ${gap}px`).not.toBeNull();
    expect(gap!, `gap between Orbit row and Where to watch was ${gap}px`).toBeGreaterThanOrEqual(0);
    expect(gap!, `gap between Orbit row and Where to watch was ${gap}px`).toBeLessThan(48);

    const dir = path.join(process.cwd(), 'artifacts', 'verify', `film-detail-gap-${testInfo.project.name}`);
    fs.mkdirSync(dir, { recursive: true });
    const afterPath = path.join(dir, 'after.png');
    await page.screenshot({ path: afterPath });
    await testInfo.attach('after', { path: afterPath, contentType: 'image/png' });
    await dumpConsole(page, 'film-detail-gap', testInfo.project.name, logs);
  });
});
