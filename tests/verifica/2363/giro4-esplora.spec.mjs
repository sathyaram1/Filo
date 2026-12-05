import { test } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

test('foto della home', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'tests/.shots/g4-home.png' });
});
