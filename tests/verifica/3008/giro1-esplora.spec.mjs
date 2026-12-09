// Verifica #3008, giro 1: il menu aperto sulle x della regola prima della rilettura, nei casi che lo spec del lavoro
// non copre: il campo modificabile, il valore che il modello sa senza ricerca, la rilettura che non conferma, «Ignora».
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { riquadroDelSegno, segniDi } from '../../helpers/segniDelCorrettore.mjs';

const PAGINA = `<!doctype html><meta charset="utf-8">
<body style="margin:0;padding:60px 20px 20px;font:16px sans-serif">
<main>
  <textarea id="ta" lang="it" style="display:block;width:760px;height:140px;font:22px sans-serif;padding:24px 8px 8px"></textarea>
  <div id="ce" contenteditable="true" lang="it" style="width:760px;min-height:90px;font:22px sans-serif;border:1px solid #999;margin-top:40px;padding:24px 8px 8px"></div>
</main>
</body>`;

async function apri(app, openTab, testServer, opz = {}) {
  await app.evaluate(async (_e, opz) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: true },
      correttore: { modelloErrori: true, ripetizioni: true, pausaRagionatoMs: 1000, segnaposti: true, segnapostiWeb: true },
    });
    Object.assign(globalThis, {
      __ragionate: [], __ragionato: opz.ragionato || {}, __estrai: opz.estrai || '[][][][nessuno]',
      __fontiWeb: opz.fontiWeb || [], __trattieniRagionato: true, __inAttesaRagionato: [],
    });
    globalThis.__rilasciaRagionato = () => { globalThis.__trattieniRagionato = false; for (const r of globalThis.__inAttesaRagionato.splice(0)) r(); };
    const M = globalThis.SN_ESTERNO.marcature('TESTO_IN_PAGINA');
    const busta = (t, dopo) => {
      const i = t.indexOf(dopo);
      if (i < 0) return '';
      const a = t.indexOf(M.inizio, i) + M.inizio.length + 1;
      return t.slice(a, t.indexOf(M.fine, a) - 1);
    };
    const finto = async ({ messages }) => {
      const sistema = String(messages[0].content);
      const t = String(messages[messages.length - 1].content);
      const fine = (text) => ({ text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} });
      if (t.includes('Chi scrive ha messo delle x')) return fine(globalThis.__estrai);
      if (sistema.includes('Sei il controllo rapido')) return fine('NIENTE');
      if (sistema.includes('proponi SUGGERIMENTI')) {
        const nuovo = busta(t, 'TESTO DA RILEGGERE:\n');
        globalThis.__ragionate.push(nuovo);
        if (globalThis.__trattieniRagionato) await new Promise((r) => globalThis.__inAttesaRagionato.push(r));
        const out = Object.entries(globalThis.__ragionato).filter(([p]) => nuovo.includes(p)).flatMap(([, righe]) => righe);
        return fine(out.join('\n') || '[][][][nessuno]');
      }
      return fine('[][][][nessuno]');
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
    const F = globalThis.SN_FONTI_SEGNAPOSTO;
    F.wikipedia = async () => [];
    F.web = async () => globalThis.__fontiWeb;
  }, opz);
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  return page;
}

const P_E = {
  ragionato: { 'p/e di soli xx': ['[di soli xx][][Alphabet P/E ratio][cerca][web]'] },
  fontiWeb: [{ titolo: 'Alphabet PE ratio', sito: 'borsa.example', url: 'https://borsa.example/goog', data: '', testo: 'Alphabet P/E ratio: 27.1' }],
  estrai: '[27][Rapporto prezzo/utili di Alphabet][1][20 ottobre 2026]',
};
const ocra = (page, testo) => segniDi(page, '.sn-spell-overlay .sn-suggerimento', { hasText: testo });

async function menuPrimaDellaRilettura(app, page, campo, frase) {
  await page.locator(campo).click();
  await page.keyboard.type(frase);
  await expect(ocra(page, 'xx')).toHaveCount(1, { timeout: 8000 });
  await expect.poll(() => app.evaluate(() => globalThis.__inAttesaRagionato.length), { timeout: 8000 }).toBe(1);
  const b = await riquadroDelSegno(ocra(page, 'xx'));
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.pannelli.first()).toBeVisible({ timeout: 5000 });
  await expect(menu.locator('.sn-menu-segno')).toHaveText('Forse un dato da trovare.');
  return menu;
}

test('nel campo modificabile il menu aperto prima della rilettura mostra il valore trovato', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, P_E);
  const menu = await menuPrimaDellaRilettura(app, page, '#ce', 'Google ha un p/e di soli xx, davvero basso. ');
  await app.evaluate(() => globalThis.__rilasciaRagionato());
  await expect(menu.primaCorrezione).toHaveText(/27/, { timeout: 8000 });
  await expect(menu.voce('Apri la fonte')).toBeVisible();
  await menu.primaCorrezione.locator('.sn-menu-correction-main').click();
  await expect(page.locator('#ce')).toHaveText(/di soli 27, davvero/);
});

test('il valore che il modello sa senza ricerca arriva nel menu aperto', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, {
    ragionato: { 'nel 19xx': ['[nel 19xx][nel 1945][La seconda guerra mondiale finì nel 1945][segnaposto]'] },
  });
  const menu = await menuPrimaDellaRilettura(app, page, '#ta', 'La seconda guerra mondiale finì nel 19xx davvero. ');
  await app.evaluate(() => globalThis.__rilasciaRagionato());
  await expect(menu.primaCorrezione).toHaveText(/1945/, { timeout: 8000 });
});

test('dopo che il valore è arrivato, «Ignora» del menu aperto toglie il valore', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, P_E);
  const menu = await menuPrimaDellaRilettura(app, page, '#ta', 'Google ha un p/e di soli xx, davvero basso. ');
  await app.evaluate(() => globalThis.__rilasciaRagionato());
  await expect(menu.primaCorrezione).toHaveText(/27/, { timeout: 8000 });
  await menu.scegli('Ignora');
  await expect(segniDi(page, '.sn-spell-valori .sn-spell-valore', { hasText: '27' })).toHaveCount(0, { timeout: 5000 });
  await expect(ocra(page, 'xx')).toHaveCount(0, { timeout: 5000 });
});

test('la rilettura che non conferma il dato: cosa resta del menu aperto', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, {});
  const menu = await menuPrimaDellaRilettura(app, page, '#ta', 'Google ha un p/e di soli xx, davvero basso. ');
  await app.evaluate(() => globalThis.__rilasciaRagionato());
  await page.waitForTimeout(3000);
  const segni = await ocra(page, 'xx').count();
  const testo = await menu.locator('.sn-menu-segno').textContent().catch(() => null);
  const aperto = await menu.pannelli.first().isVisible().catch(() => false);
  console.log('ESPLORA rilettura muta:', JSON.stringify({ segni, testo, aperto }));
});
