// Con le animazioni tolte gli indicatori che dicono «sto lavorando» restano in moto, più lenti; il resto sta fermo
// (#1270). Che nessun indicatore resti escluso lo tiene tests/unit/motionSentinella.test.mjs.
import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = join(dirname(fileURLToPath(import.meta.url)), '.shots');

const azione = (app, a) => app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION(x), { type: 'IMPOSTA_ESTETICA', ...a });
const stile = (page, sel, prop) => page.evaluate(([s, p]) => {
  const el = document.querySelector(s);
  return el ? getComputedStyle(el)[p] : null;
}, [sel, prop]);
// Un elemento finto con le classi vere, per leggere come lo anima il foglio di stile della pagina.
const finto = (page, html) => page.evaluate((h) => {
  const box = document.createElement('div');
  box.className = 'prova-attesa';
  box.innerHTML = h;
  document.body.appendChild(box);
}, html);
// Gira davvero: la rotazione cambia fra due letture.
const gira = (page, sel) => page.evaluate(async (s) => {
  const el = document.querySelector(s);
  const a = getComputedStyle(el).transform;
  await new Promise((r) => setTimeout(r, 400));
  return a !== getComputedStyle(el).transform;
}, sel);

// Una pagina che non finisce mai di arrivare: la scheda resta «in caricamento».
async function serverCheNonRisponde() {
  const server = createServer(() => {});
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${server.address().port}/lenta`,
    chiudi: () => { server.closeAllConnections?.(); return new Promise((r) => server.close(r)); },
  };
}

test('animazioni tolte: la rotella della scheda che carica gira ancora, più lenta, e il passaggio sulle schede resta fermo', async ({ app, shell, openTab, testServer }) => {
  const lenta = await serverCheNonRisponde();
  try {
    const sito = await testServer.openReady(openTab, '<!doctype html><p>sito</p>');
    expect((await azione(app, { token: 'motion', valore: '0' })).executed).toBe(true);
    await expect.poll(() => stile(shell, '.tab', 'transitionDuration')).toBe('0s');

    await sito.evaluate((u) => { location.href = u; }, lenta.url);
    const rotella = '#tabs .tab .spinner';
    await expect(shell.locator(rotella)).toHaveCount(1, { timeout: 10_000 });
    expect(await stile(shell, rotella, 'animationDuration'), '0,6 s di serie, 2,5 volte più lenta').toBe('1.5s');
    expect(await gira(shell, rotella), 'la rotella è ferma').toBe(true);
    expect(await stile(shell, '.tab', 'transitionDuration'), 'la transizione decorativa resta tolta').toBe('0s');
    mkdirSync(SHOTS, { recursive: true });
    await shell.locator('#tabs').screenshot({ path: join(SHOTS, 'attesa-scheda-motion-0.png') });

    // La barra dei download senza percentuale, nella barra e nella pagina dei download.
    await finto(shell, '<div class="dl-row-bar indeterminate"><div class="dl-row-fill"></div></div>');
    expect(await stile(shell, '.prova-attesa .dl-row-fill', 'animationDuration')).toBe('2.75s');
    const scaricati = await openTab('filo://downloads/downloads.html');
    await finto(scaricati, '<div class="dl-bar indeterminate"><div class="dl-fill"></div></div>');
    await expect.poll(() => stile(scaricati, '.prova-attesa .dl-fill', 'animationDuration')).toBe('2.75s');

    // Con le animazioni più lente la rotella segue il moltiplicatore come prima.
    await azione(app, { token: 'motion', valore: '2' });
    await expect.poll(() => stile(shell, rotella, 'animationDuration')).toBe('1.2s');
    await azione(app, { token: 'motion', valore: 'predefinito' });
    await expect.poll(() => stile(shell, rotella, 'animationDuration')).toBe('0.6s');
    await expect.poll(() => stile(shell, '.tab', 'transitionDuration')).toBe('0.1s');
  } finally {
    await lenta.chiudi();
  }
});

test('animazioni tolte: la rotella del rinomina gira, il pallino che mostra la velocità sta fermo; col movimento ridotto del sistema la barra senza percentuale non si ferma', async ({ app, openTab }) => {
  const home = await openTab('filo://newtab/');
  await home.waitForSelector('.dash-carta');
  await finto(home, '<span class="sn-rinomina-rotella"></span><span class="sn-refine-sample-dot"></span>'
    + '<div class="dash-carta-avanza indeterminato"><i></i></div>'
    + '<button class="dash-send" data-modo="aspetta"></button>'
    + '<div class="sn-sidebar-input"><button type="submit" data-modo="aspetta"></button></div>');
  await azione(app, { token: 'motion', valore: '0' });
  await expect.poll(() => stile(home, '.prova-attesa .sn-rinomina-rotella', 'animationDuration')).toBe('2s');
  expect(await gira(home, '.prova-attesa .sn-rinomina-rotella')).toBe(true);
  // Invio premuto con le immagini ancora in preparazione, nella home e nell'Aiuto: il tasto gira lento come le altre rotelle.
  const prima = (s) => home.evaluate((x) => {
    const st = getComputedStyle(document.querySelector(x), '::before');
    return `${st.animationName} ${st.animationDuration}`;
  }, s);
  expect(await prima('.prova-attesa .dash-send')).toBe('sn-rinomina-gira 2s');
  expect(await prima('.prova-attesa .sn-sidebar-input button')).toBe('sn-sidebar-gira 2s');
  expect(await stile(home, '.prova-attesa .sn-refine-sample-dot', 'animationDuration'), 'decorativa: ferma').toBe('0s');

  await home.emulateMedia({ reducedMotion: 'reduce' });
  expect(await stile(home, '.prova-attesa .dash-carta-avanza > i', 'animationName')).toBe('dash-avanza-vai');
  expect(await stile(home, '.prova-attesa .dash-carta-avanza > i', 'animationDuration'), 'ridotto e tolte: lentissima ma in moto').toBe('8.75s');
  await azione(app, { token: 'motion', valore: 'predefinito' });
  await expect.poll(() => stile(home, '.prova-attesa .dash-carta-avanza > i', 'animationDuration')).toBe('3.5s');
  await home.emulateMedia({ reducedMotion: null });
});
