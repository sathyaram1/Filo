// #810.26 — scrivere in fondo a un documento lungo in un editor della pagina: le lettere arrivano senza pause e il
// correttore lavora ancora (segna la parola sbagliata scritta in fondo, dà a ogni paragrafo la sua lingua).
import { test, expect } from './fixtures/electron.mjs';
import { nelMondoDelMenu } from './helpers/menuContestuale.mjs';
import { segniDi } from './helpers/segniDelCorrettore.mjs';

async function apri(app, openTab, testServer, corpo) {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: false },
    });
  });
  const page = await testServer.openReady(openTab, `<!doctype html><meta charset="utf-8"><body lang="it">${corpo}</body>`, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
  return page;
}

test('in fondo a ottomila paragrafi le lettere arrivano senza pause, e la parola sbagliata si segna', async ({ app, openTab, testServer }) => {
  test.setTimeout(240_000);
  const par = Array.from({ length: 8000 }, (_, i) => `<p>Paragrafo ${i} con un po' di testo per fare volume, parole e ancora parole qui.</p>`).join('');
  const page = await apri(app, openTab, testServer, `<div id="ed" contenteditable="true">${par}</div>`);
  await page.locator('#ed').focus();
  await page.evaluate(() => {
    const ed = document.getElementById('ed');
    const r = document.createRange();
    r.selectNodeContents(ed.lastElementChild);
    r.collapse(false);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
    window.__lunghi = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lunghi.push(Math.round(e.duration)); }).observe({ type: 'longtask' });
  });
  const frase = ' Una frase scritta in fondo con quseta dentro.';
  const t0 = Date.now();
  await page.keyboard.type(frase, { delay: 30 });
  const durata = Date.now() - t0;
  const lunghi = await page.evaluate(() => window.__lunghi);
  console.log(`${frase.length} lettere in ${durata} ms; compiti lunghi: ${lunghi.join(', ') || 'nessuno'}`);
  await expect(page.locator('#ed p').last()).toContainText(frase.trim());
  expect(Math.max(0, ...lunghi), 'la pagina resta ferma più di mezzo secondo mentre si scrive').toBeLessThan(500);
  await expect(segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'quseta' }).first()).toBeVisible({ timeout: 15_000 });
});

test('ogni paragrafo ha la sua lingua, e un a capo che sposta solo i paragrafi cambia il testo letto', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer,
    '<div id="ed" contenteditable="true"><p>I think this is really great.</p><p>Penso che sia davvero bello.</p></div>');
  await page.locator('#ed p').first().click();
  const nelCampo = (codice) => nelMondoDelMenu(app, page, `(() => { const ed = document.getElementById('ed'); return ${codice}; })()`);
  // Prima i paragrafi diventavano una frase sola («great.Penso»), tutta della lingua che vinceva.
  expect(await nelCampo('globalThis.SN_SPELLCHECK.linguaNelCampo(ed, 5)')).toBe('en');
  expect(await nelCampo('globalThis.SN_SPELLCHECK.linguaNelCampo(ed, 35)')).toBe('it');
  expect(await nelCampo('globalThis.SN_SPELLCHECK.testoDelCampo(ed)')).toBe('I think this is really great.\nPenso che sia davvero bello.');
  // Il testo del campo resta uguale lettera per lettera: la lettura ricordata non vale più lo stesso.
  await page.evaluate(() => {
    const p = document.querySelector('#ed p');
    const nuovo = document.createElement('p');
    nuovo.appendChild(p.firstChild.splitText(8));
    p.after(nuovo);
  });
  expect(await nelCampo('globalThis.SN_SPELLCHECK.testoDelCampo(ed)')).toBe('I think \nthis is really great.\nPenso che sia davvero bello.');
});
