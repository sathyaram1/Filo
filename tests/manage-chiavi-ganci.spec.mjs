// Prova di passaggio per #1848, da togliere: le chiavi dei ganci di Gestione dopo l'avvio, scritte fuori dal repo.
import { test } from './fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { basename } from 'node:path';

test('chiavi dei ganci di Gestione', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest && typeof window.__mgTest.whenReady === 'function');
  await page.evaluate(() => window.__mgTest.whenReady());
  const chiavi = await page.evaluate(() => Object.keys(window.__mgTest).sort());
  writeFileSync(`/tmp/claude-0/-home-user/dc26e6f2-453a-59d1-99cd-355349cf263a/scratchpad/chiavi-${basename(process.cwd())}.json`, JSON.stringify(chiavi, null, 1));
});
