// Verifica #2925, giro 2, rilievo 1: su una pagina delicata un anno scritto nella pagina (che al modello non parte)
// non deve lasciare senza segno una data col giorno sbagliato per ogni anno possibile.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { batti } from '../../helpers/tastiera.mjs';

const NOMI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
function noveOttobreVicino() {
  const oggi = new Date();
  const y = oggi.getFullYear();
  const d = [y - 1, y, y + 1].map((a) => new Date(a, 9, 9)).sort((p, q) => Math.abs(p - oggi) - Math.abs(q - oggi))[0];
  return { anno: d.getFullYear(), giorno: NOMI[d.getDay()] };
}

test('r1 pagina delicata con «Diario 2024» nell\'intestazione: la data sbagliata per ogni anno si segna dopo «Controlla»', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const v = noveOttobreVicino();
  // Sbagliato sia vicino a oggi sia nel 2024 (il 9 ottobre 2024 era mercoledì).
  const sbagliato = NOMI[[1, 2, 3, 4, 5, 6, 0].find((g) => NOMI[g] !== v.giorno && g !== 3)];
  await app.evaluate(async (_e, { riga, risposta }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: true },
      security: { pagineDelicate: { siti: ['sito-pubblico.test'] } },
    });
    globalThis.__ocra = [];
    // Il modello finto segna la data solo se gli arriva fra quelle da giudicare: così vale sia il segno del codice sia
    // quello del modello.
    const finto = async ({ messages }) => {
      const t = JSON.stringify(messages);
      const fine = (text) => ({ text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} });
      if (t.includes('proponi SUGGERIMENTI')) {
        const ultimo = String(messages[messages.length - 1].content);
        globalThis.__ocra.push(ultimo);
        if (ultimo.includes(riga)) return fine(risposta);
      }
      return fine('[][][][nessuno]');
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, {
    riga: `- «${sbagliato} 9 ottobre»:`,
    risposta: `[${sbagliato} 9 ottobre][${v.giorno} 9 ottobre][Il 9 ottobre ${v.anno} è ${v.giorno}.][suggerimento]`,
  });
  const html = `<!doctype html><meta charset="utf-8"><title>Note</title>
<body style="margin:0;padding:20px;font:16px sans-serif">
<header><h1>Diario 2024</h1></header>
<main><textarea id="ta" spellcheck="true" lang="it" style="display:block;width:760px;height:140px;font:22px monospace"></textarea></main>
</body>`;
  const page = await testServer.openReady(openTab, html, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await page.locator('#ta').click();
  await batti(page, `certo, ${sbagliato} 9 ottobre, pioveva.`);
  await page.waitForTimeout(1500);
  await page.locator('#ta').click({ button: 'right' });
  await menuDi(page).scegli('Controlla');
  await expect.poll(() => app.evaluate(() => globalThis.__ocra.length), { timeout: 12_000 }).toBeGreaterThan(0);
  const ocra = segniDi(page, '.sn-spell-overlay .sn-suggerimento');
  await expect(ocra.first(), 'la data sbagliata in ogni anno resta senza segno').toBeVisible({ timeout: 8000 });
  await expect(ocra.first()).toContainText(sbagliato);
});
