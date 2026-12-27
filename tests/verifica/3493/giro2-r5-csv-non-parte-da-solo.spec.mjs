// #3493 giro 2 — un CSV non va mai da solo al modello, nemmeno quando Filo non lo divide in colonne.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { apri } from './aiuti.mjs';

const CASI = {
  'iscritti.csv': 'email\nanna.zq@example.org\nluca.zq@example.org\nsara.zq@example.org\n',
  'estratto.csv': 'Conto corrente zq\nIntestatario: Anna Zq\nPeriodo: dicembre\n\ndata;importo\n2026-12-01;12,50\n',
};

for (const [nome, testo] of Object.entries(CASI)) {
  test(`r5 ${nome} aperto col livello «Tutto in anticipo» non parte da solo`, async ({ app }) => {
    await app.evaluate(async () => {
      const models = Object.fromEntries(Object.values(globalThis.SN_CONST.ACTIONS).map((k) => [k, 'deepseek-flash']));
      await globalThis.SN_STORAGE.updateSettings({
        useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models, modelRegistry: globalThis.SN_TEST_MODELS.registry,
        security: { privacy: { livello: 'anticipo' } },
      });
      globalThis.__visti = [];
      const finto = async ({ attempts, messages }) => {
        globalThis.__visti.push(JSON.stringify(messages));
        return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: 'Un elenco.' };
      };
      globalThis.SN_PROVIDERS.completeWithFallback = finto;
      globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
    });
    const file = join(cartellaTemporanea('filo-3493-'), nome);
    writeFileSync(file, testo);
    const page = await apri(app, file);
    await page.waitForTimeout(3000);
    expect((await app.evaluate(() => globalThis.__visti)).filter((x) => /zq/i.test(x))).toEqual([]);
  });
}
