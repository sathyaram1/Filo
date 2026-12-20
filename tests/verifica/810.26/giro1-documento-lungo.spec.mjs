// Verifica #810.26 giro 1: scrivere in fondo a un documento lungo (mail con lungo storico, wiki) senza pause di
// secondi, col correttore acceso che segna ancora la parola sbagliata scritta in fondo.
import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDelMenu } from '../../helpers/menuContestuale.mjs';
import { segniDi } from '../../helpers/segniDelCorrettore.mjs';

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

async function cursoreInFondo(page) {
  await page.locator('#ed').focus();
  await page.evaluate(() => {
    const ed = document.getElementById('ed');
    const r = document.createRange();
    r.selectNodeContents(ed);
    r.collapse(false);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
    window.__lunghi = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lunghi.push(Math.round(e.duration)); }).observe({ type: 'longtask' });
  });
}

// Una mail con lo storico: righe separate da <br>, citazioni annidate, niente <p>. Con 40 citazioni annidate è
// Chromium stesso, senza Filo, a bloccarsi quando il cursore va in fondo: qui cinque.
function mailLunga() {
  const righe = (n, k) => Array.from({ length: n }, (_, i) => `Riga ${k}.${i} del messaggio precedente, con qualche parola in più.`).join('<br>');
  let storico = '';
  for (let k = 0; k < 5; k++) storico = `<blockquote><div>Il ${k} ha scritto:</div><div>${righe(1600, k)}</div>${storico}</blockquote>`;
  return `<div id="ed" contenteditable="true"><div>Ciao, ti rispondo qui sotto.</div>${storico}<div><br></div></div>`;
}

test('in fondo a una mail con un lungo storico le lettere arrivano senza pause, e la parola sbagliata si segna', async ({ app, openTab, testServer }) => {
  test.setTimeout(240_000);
  const page = await apri(app, openTab, testServer, mailLunga());
  await cursoreInFondo(page);
  const frase = 'Una risposta scritta in fondo con quseta dentro.';
  const t0 = Date.now();
  await page.keyboard.type(frase, { delay: 30 });
  const durata = Date.now() - t0;
  const lunghi = await page.evaluate(() => window.__lunghi);
  console.log(`mail: ${frase.length} lettere in ${durata} ms; compiti lunghi: ${lunghi.join(', ') || 'nessuno'}`);
  await expect(page.locator('#ed')).toContainText(frase);
  expect(Math.max(0, ...lunghi), 'la pagina resta ferma più di mezzo secondo mentre si scrive').toBeLessThan(500);
  expect(durata, 'la frase ci mette molto più del tempo di battitura').toBeLessThan(frase.length * 30 * 3);
  await expect(segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'quseta' }).first()).toBeVisible({ timeout: 15_000 });
});

test('in fondo a un wiki lungo si va a capo e si scrive senza pause, e la parola sbagliata nel paragrafo nuovo si segna', async ({ app, openTab, testServer }) => {
  test.setTimeout(240_000);
  const par = Array.from({ length: 8000 }, (_, i) => `<h3>Voce ${i}</h3><p>Descrizione della voce ${i}, scritta come in un wiki qualunque.</p>`).join('');
  const page = await apri(app, openTab, testServer, `<div id="ed" contenteditable="true">${par}</div>`);
  await cursoreInFondo(page);
  const t0 = Date.now();
  await page.keyboard.press('Enter');
  await page.keyboard.type('Primo paragrafo nuovo.', { delay: 30 });
  await page.keyboard.press('Enter');
  await page.keyboard.type('Secondo con quseta.', { delay: 30 });
  const durata = Date.now() - t0;
  const lunghi = await page.evaluate(() => window.__lunghi);
  console.log(`wiki: in ${durata} ms; compiti lunghi: ${lunghi.join(', ') || 'nessuno'}`);
  await expect(page.locator('#ed')).toContainText('Secondo con quseta.');
  expect(Math.max(0, ...lunghi), 'la pagina resta ferma più di mezzo secondo mentre si scrive').toBeLessThan(500);
  await expect(segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'quseta' }).first()).toBeVisible({ timeout: 15_000 });
});
