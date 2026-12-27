// #3493 giro 2 — una password scritta in un messaggio di prima non finisce sopra un'altra chiave del file.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { apri, casella } from './aiuti.mjs';

test('r4 un commento chiesto sopra la chiave dopo aver cambiato la password lascia la chiave com\'è', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-3493-'), '.env');
  writeFileSync(file, 'DB_PASSWORD=vecchiaPass2024\nPORT=3000\nSTRIPE_API_KEY=chiaveVera998877\n');
  await app.evaluate(async () => {
    const models = Object.fromEntries(Object.values(globalThis.SN_CONST.ACTIONS).map((k) => [k, 'deepseek-flash']));
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models, modelRegistry: globalThis.SN_TEST_MODELS.registry, lettore: { spiega: 'mai' },
    });
    const S = '[dato riservato]';
    const finto = async ({ attempts, messages }) => {
      const formatta = JSON.stringify(messages).includes('metti un commento')
        ? [{ op: 'sostituisci', cerca: `STRIPE_API_KEY=${S}`, con: `# chiave dei pagamenti\nSTRIPE_API_KEY=${S}` }]
        : [{ op: 'sostituisci', cerca: `DB_PASSWORD=${S}`, con: `DB_PASSWORD=${S}` }];
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: JSON.stringify({ text: 'Fatto.', status: 'done', formatta }) };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
  const page = await apri(app, file);
  await casella(page).fill('cambia la password del database in Nuov4Chiave!88');
  await casella(page).press('Enter');
  await expect.poll(() => readFileSync(file, 'utf8'), { timeout: 10_000 }).toContain('DB_PASSWORD=Nuov4Chiave!88');
  await page.waitForTimeout(800);
  await casella(page).fill('metti un commento sopra la chiave dei pagamenti');
  await casella(page).press('Enter');
  await page.waitForTimeout(4000);
  await page.screenshot({ path: 'tests/.shots/giro2-r4.png' }).catch(() => {});
  expect(readFileSync(file, 'utf8')).toContain('STRIPE_API_KEY=chiaveVera998877');
  expect(readFileSync(file, 'utf8')).toContain('# chiave dei pagamenti');
});
