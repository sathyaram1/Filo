// #4316: il testo lungo di «In breve:» si deve poter leggere nel menu del tasto destro, non a quattro righe per volta.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { seleziona } from '../../helpers/selezione.mjs';

const BREVE = 'In breve: foglio di un anticoagulante, il warfarin. Dose iniziale abituale 5 mg al giorno, massimo 10 mg in un giorno; sopra i 75 anni si parte da 2,5 mg. Non usarlo in gravidanza, in grave malattia del fegato o entro 72 ore da un intervento maggiore. Feci nere o sanguinamento che dura oltre 10 minuti: chiama subito un medico. Se dimentichi una dose, prendila entro 8 ore, mai raddoppiare la successiva. Avvisa il dentista almeno 5 giorni prima.';
const PAGINA = '<!doctype html><meta charset="utf-8"><title>Foglio</title><body style="margin:0"><p id="t" style="font:16px/24px serif;width:760px;margin:170px 0 0 260px">'
  + 'Take one tablet every day and never double the next dose. '.repeat(30) + '</p>';

test('r2 selezione lunga che comincia in alto: almeno metà della spiegazione si vede senza scorrere', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await app.evaluate(async (_e, testo) => {
    const C = globalThis.SN_CONST;
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: T.registry, models: { ...T.models, [C.ACTIONS.EXPLAIN]: 'deepseek-flash' } });
    const r = async (o) => {
      await new Promise((ok) => setTimeout(ok, 1500));
      try { o.onDelta && o.onDelta(testo); } catch (_) {}
      return { text: testo, model: o.attempts[0].model, provider: o.attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = r;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = r;
  }, BREVE);
  const page = await testServer.openReady(openTab, PAGINA);
  const p = page.locator('#t');
  await seleziona(p, 'Take one tablet every day and never double the next dose. '.repeat(30).trim());
  await p.click({ button: 'right', position: { x: 40, y: 12 } });
  const menu = menuDi(page);
  await expect(menu.locator('.sn-menu-inline-explain')).toContainText('dentista', { timeout: 20_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'tests/.shots/4316-r2.png' }).catch(() => {});
  const visto = await menu.valuta(() => {
    const testo = document.querySelector('.sn-menu-inline-explain .sn-menu-inline-body').getBoundingClientRect();
    const r = document.querySelector('.sn-menu:not(.sn-menu-sub)').getBoundingClientRect();
    return { parte: (Math.min(testo.bottom, r.bottom) - Math.max(testo.top, r.top)) / testo.height, menu: r.height, testo: testo.height, finestra: innerHeight };
  });
  console.log('VISTO', JSON.stringify(visto));
  expect(visto.parte).toBeGreaterThan(0.5);
});
