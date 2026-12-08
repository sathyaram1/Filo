// Verifica #2925.1 giro 1, rilievo 1: con tutti e due gli anni della data scritti intorno (quello della frase e l'altro
// nel titolo o più avanti), la data sbagliata nell'anno della sua frase e giusta nell'altro non la segna nessuno e non
// arriva al modello. Date calcolate da oggi, come in giro1-strade.

import { test, expect } from '../../fixtures/electron.mjs';
import { batti } from '../../helpers/tastiera.mjs';
import { segniDi } from '../../helpers/segniDelCorrettore.mjs';

const NOMI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

function dataLontana() {
  const oggi = new Date();
  const p = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() - 182);
  while (p.getDate() < 2 || p.getDate() > 28 || p.getDate() === 8 || p.getDate() === 11) p.setDate(p.getDate() + 1);
  const f = new Date(p.getFullYear() + 1, p.getMonth(), p.getDate());
  return {
    anno: p.getFullYear(), altro: f.getFullYear(), numero: p.getDate(), mese: MESI[p.getMonth()],
    giornoDetto: NOMI[p.getDay()], giornoAltro: NOMI[f.getDay()],
  };
}

const PAGINA = (titolo) => `<!doctype html><meta charset="utf-8"><title>${titolo}</title>
<body style="margin:0;padding:20px;font:16px sans-serif">
<main><textarea id="ta" spellcheck="true" lang="it" style="display:block;width:760px;height:140px;font:22px monospace"></textarea></main>
</body>`;

async function apri(app, openTab, testServer, html) {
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
const frase = `nel ${v.anno}, ${v.giornoAltro} ${v.numero} ${v.mese}, pioveva.`;

for (const [nome, html, testo] of [
  ['l\'altro anno nel titolo della pagina', PAGINA(`Diario ${v.altro}`), frase],
  ['l\'altro anno in una frase dopo', PAGINA('Note'), `${frase} Nel ${v.altro} ci torno.`],
]) {
  test(`r1 ${nome}: la data sbagliata nell'anno della sua frase si segna o arriva al modello con quell'anno`, async ({ app, openTab, testServer }) => {
    test.setTimeout(60_000);
    const page = await apri(app, openTab, testServer, html);
    await page.locator('#ta').click();
    await batti(page, testo);
    await expect.poll(() => app.evaluate(() => globalThis.__ocra.length), { timeout: 12_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(1500);
    const segni = await segniDi(page, '.sn-spell-overlay .sn-suggerimento').count();
    const prompt = (await app.evaluate(() => globalThis.__ocra)).at(-1);
    const alModello = prompt.includes(`${v.numero} ${v.mese} ${v.anno} è ${v.giornoDetto} (anno scritto nel testo del campo`);
    expect(segni > 0 || alModello, 'né un segno né la data al controllo ragionato').toBe(true);
  });
}
