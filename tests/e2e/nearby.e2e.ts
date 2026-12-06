import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const CORS = { 'access-control-allow-origin': '*' };
// 1x1 transparent PNG
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);
const FIXTURE = {
  total_results: 2,
  results: [
    {
      count: 17,
      taxon: {
        id: 3017,
        name: 'Columba livia',
        preferred_common_name: 'Rock Pigeon',
        default_photo: {
          square_url:
            'https://inaturalist-open-data.s3.amazonaws.com/photos/1/square.jpg',
          attribution: '(c) Jane Doe, some rights reserved (CC BY-NC)',
        },
      },
    },
    { count: 1, taxon: { id: 48484, name: 'Harmonia axyridis' } },
  ],
};

interface Counts {
  seen: number;
  fulfilled: number;
  urls: string[];
}

// Every iNaturalist request must be answered by a mock; the real service is never hit
const mockInaturalist = async (page: Page): Promise<Counts> => {
  const counts: Counts = { seen: 0, fulfilled: 0, urls: [] };
  page.on('request', (request) => {
    if (request.url().includes('inaturalist')) counts.seen += 1;
  });
  await page.route('https://api.inaturalist.org/**', async (route) => {
    counts.fulfilled += 1;
    counts.urls.push(route.request().url());
    await route.fulfill({
      status: 200,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(FIXTURE),
    });
  });
  await page.route(
    'https://inaturalist-open-data.s3.amazonaws.com/**',
    async (route) => {
      counts.fulfilled += 1;
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: PIXEL,
      });
    }
  );
  return counts;
};

const openSheet = async (page: Page): Promise<void> => {
  await page.goto('/en/?lat=52.3731&lon=4.8926&date=2026-06-21&time=12:00');
  await expect(page.locator('.ol-viewport')).toBeAttached();
  const toggle = page.getByRole('button', { name: 'More' });
  if (await toggle.isVisible()) await toggle.click();
};

test('shows what lives here only after asking, then lists species', async ({
  page,
}) => {
  const counts = await mockInaturalist(page);
  await openSheet(page);
  await expect(
    page.getByRole('heading', { name: 'What lives here' })
  ).toBeVisible();
  expect(counts.seen).toBe(0);

  await page.getByRole('button', { name: 'Show what lives here' }).click();
  const list = page.getByRole('list', { name: 'Species near this point' });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(
    page.getByRole('status').filter({ hasText: 'species seen' })
  ).toHaveText('2 species seen within 3 km, most seen first');
  await expect(
    list.getByRole('img', { name: 'Photo of Rock Pigeon' })
  ).toBeVisible();
  expect(counts.urls[0]).toContain('lat=52.37&lng=4.89');
  expect(counts.fulfilled).toBe(counts.seen);

  const results = await new AxeBuilder({ page }).include('.nearby').analyze();
  const serious = results.violations.filter(
    (violation) =>
      violation.impact === 'serious' || violation.impact === 'critical'
  );
  expect(serious.map((violation) => violation.id)).toEqual([]);
});

test('fits a 360 px screen with the list open', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await mockInaturalist(page);
  await openSheet(page);
  await page.getByRole('button', { name: 'Show what lives here' }).click();
  await expect(
    page.getByRole('list', { name: 'Species near this point' })
  ).toBeVisible();
  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(overflow.scroll).toBeLessThanOrEqual(overflow.inner);
});
