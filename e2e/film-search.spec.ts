import { test, expect } from '@playwright/test';
import { ensureAuthed, attachPageLog, dumpConsole, saveEvidence } from './helpers';

test.afterEach(async ({}, testInfo) => {
  const id = testInfo.title.includes('Dark Knight') ? 'film-search-dark-knight' : 'film-search-doomsday';
  await saveEvidence(testInfo, id);
});

test('Hunt search finds Avengers: Doomsday so a night can be logged', async ({ page }, testInfo) => {
  const logs = await attachPageLog(page);
  await ensureAuthed(page);
  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  await page.goto(`/discover?date=${date}`);
  const search = page.getByTestId('orbit-search');
  await expect(search).toBeVisible();
  await search.fill('Avengers: Doomsday');
  const hit = page.getByRole('button', { name: /Avengers:\s*Doomsday/i }).first();
  await expect(hit).toBeVisible({ timeout: 20000 });
  await page.screenshot({ path: `artifacts/verify/film-search-doomsday-${testInfo.project.name}/still-doomsday.png`, fullPage: true });
  await dumpConsole(page, 'film-search-doomsday', testInfo.project.name, logs);
});

test('Hunt search finds 3-word titles on TMDB, not an AI substitute list', async ({ page }, testInfo) => {
  const logs = await attachPageLog(page);
  await ensureAuthed(page);
  await page.goto('/discover');
  await page.getByTestId('orbit-search').fill('The Dark Knight');
  await expect(page.getByRole('button', { name: /The Dark Knight/i }).first()).toBeVisible({ timeout: 20000 });
  await dumpConsole(page, 'film-search-dark-knight', testInfo.project.name, logs);
});
