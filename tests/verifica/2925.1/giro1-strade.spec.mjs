// Verifica #2925.1 giro 1: una data lontana da oggi più di quattro mesi, senza anno, con l'anno di una delle sue due
// letture detto nella frase o nella pagina: sbagliata in quell'anno e giusta nell'altro, arriva al controllo ragionato
// col calendario dell'anno detto. Le date si calcolano da oggi, così la prova regge nei giri dopo.

import { test, expect } from '../../fixtures/electron.mjs';
import { batti } from '../../helpers/tastiera.mjs';
import { segniDi } from '../../helpers/segniDelCorrettore.mjs';

const NOMI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

// La lettura passata a circa sei mesi da oggi; la sua gemella arriva fra circa sei mesi. Giorno fra 2 e 28.
export function dataLontana() {
  const oggi = new Date();
  const p = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() - 182);
  while (p.getDate() < 2 || p.getDate() > 28 || p.getDate() === 8 || p.getDate() === 11) p.setDate(p.getDate() + 1);
  const f = new Date(p.getFullYear() + 1, p.getMonth(), p.getDate());
  return {
    anno: p.getFullYear(), altro: f.getFullYear(), numero: p.getDate(), mese: MESI[p.getMonth()],
    giornoDetto: NOMI[p.getDay()], giornoAltro: NOMI[f.getDay()],
  };
}

const PAGINA = (titolo, sopra = '') => `<!doctype html><meta charset="utf-8"><title>${titolo}</title>
<body style="margin:0;padding:20px;font:16px sans-serif">
${sopra}
<main><textarea id="ta" spellcheck="true" lang="it" style="display:block;width:760px;height:140px;font:22px monospace"></textarea></main>
</body>`;

export async function apri(app, openTab, testServer, html) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: true },
    });
    globalThis.__ocra = [];
    const finto = async ({ messages }) => {
      const t = JSON.stringify(messages);
      const fine = (text) => ({ text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} });
      if (t.includes('proponi SUGGERIMENTI')) globalThis.__ocra.push(messages[messages.length - 1].content);
      return fine('[][][][nessuno]');
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
  const page = await testServer.openReady(openTab, html, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  return page;
}

const v = dataLontana();
const frase = `${v.giornoAltro} ${v.numero} ${v.mese}, pioveva.`;

for (const [nome, html, testo, dove] of [
  ['l\'anno nella stessa frase', PAGINA('Note'), `nel ${v.anno}, ${frase}`, 'nel testo del campo'],
  ['l\'anno nel titolo della pagina', PAGINA(`Diario ${v.anno}`), frase, 'nel titolo'],
  ['l\'anno nell\'intestazione sopra il campo', PAGINA('Note', `<h1>Diario ${v.anno}</h1>`), frase, 'nella pagina prima del campo'],
]) {
  test(`${nome}: la data giusta solo nell'altro anno arriva al modello col calendario dell'anno detto`, async ({ app, openTab, testServer }) => {
    test.setTimeout(60_000);
    const page = await apri(app, openTab, testServer, html);
    await page.locator('#ta').click();
    await batti(page, testo);
    await expect.poll(() => app.evaluate(() => globalThis.__ocra.length), { timeout: 12_000 }).toBeGreaterThan(0);
    const prompt = (await app.evaluate(() => globalThis.__ocra)).at(-1);
    expect(prompt).toContain('DATE DA GIUDICARE');
    expect(prompt).toContain(`${v.numero} ${v.mese} ${v.anno} è ${v.giornoDetto} (anno scritto ${dove}`);
    expect(prompt).toContain(`${v.numero} ${v.mese} ${v.altro} è ${v.giornoAltro} (vicino a oggi)`);
    await expect(segniDi(page, '.sn-spell-overlay .sn-suggerimento')).toHaveCount(0);
  });
}

test('con l\'anno attaccato alla data si segna da sola, come prima', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await apri(app, openTab, testServer, PAGINA('Note'));
  await page.locator('#ta').click();
  await batti(page, `${v.giornoAltro} ${v.numero} ${v.mese} ${v.anno}, pioveva.`);
  await expect(segniDi(page, '.sn-spell-overlay .sn-suggerimento')).toHaveCount(1, { timeout: 12_000 });
});
