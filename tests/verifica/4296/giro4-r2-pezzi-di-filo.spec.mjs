// Giro 4 di #4296: cosa si perde nelle pagine e nei pezzi di Filo, e cosa non torna alla riapertura.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { chatAccanto, accantoAperta } from '../../helpers/chatAccanto.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { join, resolve, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { copyFileSync } from 'node:fs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOTS = join(ROOT, 'tests', '.shots');
const impedimento = (app) => app.evaluate(async (_e, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false }, { ultimo: true });
  return r ? r.codice : null;
}, join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js'));
const lancia = (dati, inPiu = []) => electron.launch({
  args: [...argomentiScala, '.', ...inPiu], cwd: ROOT, env: { ...process.env, FILO_USER_DATA: dati, NODE_ENV: 'test' },
});
const chiudiBene = (app) => app.evaluate(async (_e, f) => {
  await globalThis.SN_STORAGE.setRaw(globalThis.SN_CONST.STORAGE_KEYS.ULTIMO_AGGIORNAMENTO, { versione: '0.0.1' });
  return process.mainModule.require(f).chiudiBene(process.mainModule.require('electron').app.getVersion());
}, join(ROOT, 'src', 'main', 'chiusuraPerAggiornare.js'));
const comando = (app, c) => app.evaluate(async ({ BrowserWindow }, c) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
  win._filoTabs.chatAccanto.comanda('apri');
  return c;
}, c);
const dice = (...x) => console.log('ESITO |', ...x);
const incolla = async (app, p) => {
  await app.evaluate(({ clipboard, ClipboardItem, nativeImage }) => {
    const png = nativeImage.createFromBitmap(Buffer.alloc(40 * 40 * 4, 120), { width: 40, height: 40 }).toPNG();
    return clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
  });
  await p.keyboard.press('Control+v');
};

test('r2 home: testo, immagine, e la chat accanto', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const h = await home(app);
  await modelloFinto(app, [{ text: 'Ciao, eccomi.' }]);
  dice('home vuota', await impedimento(app));
  await h.locator('#input').click();
  await h.keyboard.type('scrivimi una lettera lunga a mia zia');
  await h.waitForTimeout(600);
  dice('home con testo', await impedimento(app));
  await h.locator('#input').fill('');
  await h.waitForTimeout(600);
  dice('home testo tolto', await impedimento(app));
  await h.locator('#input').click();
  await incolla(app, h);
  await h.waitForTimeout(1500);
  await h.screenshot({ path: join(SHOTS, 'g4-home-immagine.png') });
  dice('home con immagine allegata', await impedimento(app));
  await h.reload();
  await home(app);

  const p = await testServer.openReady(openTab, '<title>Sito</title><p>ciao</p>');
  await comando(app);
  const c = await chatAccanto(app);
  dice('chat accanto vuota', await impedimento(app));
  await c.locator('#input').click();
  await c.keyboard.type('una domanda lasciata a meta');
  await c.waitForTimeout(600);
  dice('chat accanto con testo', await impedimento(app));
  await c.keyboard.press('Enter');
  await expect(c.locator('.dash-bubble-filo').last()).toContainText('eccomi', { timeout: 10_000 });
  await c.waitForTimeout(3000);
  dice('chat accanto con conversazione', await impedimento(app), 'aperta', await accantoAperta(app));
  await c.screenshot({ path: join(SHOTS, 'g4-accanto.png') });
});

test('r2 riquadro della segnalazione e foto a metà', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const h = await home(app);
  await h.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1');
  await h.evaluate(() => window.SN_FEEDBACK_UI.open());
  await h.locator('.sn-fb-text').click();
  await h.keyboard.type('Il tasto non funziona quando apro la pagina della posta');
  await h.waitForTimeout(600);
  dice('segnalazione a meta nella home', await impedimento(app));
  await h.reload(); await home(app);
  const p = await testServer.openReady(openTab, '<title>Sito</title><p>ciao</p>');
  await app.evaluate(({ BrowserWindow }) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const wc = t.tabs.find((x) => x.id === t.activeId).view.webContents;
    return wc.executeJavaScriptInIsolatedWorld(process.mainModule.require('./../preload/mondo-esente.js').MONDO, [{ code: 'SN_FEEDBACK_UI.open()' }]);
  }).catch((e) => dice('feedback sul sito non aperto', e.message.slice(0, 200)));
  let r = null;
  for (let i = 0; i < 20 && !r; i++) { r = app.windows().find((w) => w.url().startsWith('filo://riquadri')); await p.waitForTimeout(200); }
  if (r) {
    await r.waitForTimeout(1000);
    const ok = await app.evaluate(({ webContents }) => {
      const wc = webContents.getAllWebContents().find((w) => w.getURL().startsWith('filo://riquadri'));
      wc.focus();
      for (const c of 'il sito si vede male') wc.sendInputEvent({ type: 'char', keyCode: c });
      return true;
    });
    await r.waitForTimeout(600);
    await r.screenshot({ path: join(SHOTS, 'g4-segnala-sito.png') }).catch(() => {});
    dice('segnalazione a meta su un sito', ok, await impedimento(app));
  }
  await app.evaluate(({ BrowserWindow }) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; for (const s of [...t.tabs]) if (!s.isInternal) t.closeTab(s.id); });
  // Una foto ritoccata.
  const d = cartellaTemporanea('foto-g4-');
  const f = join(d, 'foto.jpg');
  const { readdirSync } = await import('node:fs');
  const marchi = join(ROOT, 'tests', 'fixtures', 'marchi');
  const una = readdirSync(marchi).find((x) => /\.(jpe?g|png)$/i.test(x));
  copyFileSync(join(marchi, una), f);
  await app.evaluate(({ BrowserWindow }, url) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(url, { fileDelComputer: true }); }, pathToFileURL(f).href);
  let foto = null;
  await expect.poll(() => { foto = app.windows().find((w) => w.url().includes('foto.html?f=')); return !!foto; }, { timeout: 15_000 }).toBe(true);
  await expect.poll(() => foto.evaluate(() => !!window.SN_FOTO_RITOCCO?.attiva()?.pronta()), { timeout: 15_000 }).toBe(true);
  dice('foto appena aperta', await impedimento(app));
  dice('strumenti', await foto.locator('.fc-tasto').evaluateAll((n) => n.map((x) => x.dataset.id).join(',')));
  await foto.locator('.fc-tasto[data-id="copri"], .fc-tasto[data-id="disegna"], .fc-tasto[data-id="penna"]').first().click();
  const b = await foto.locator('canvas, img').first().boundingBox();
  await foto.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.3); await foto.mouse.down();
  await foto.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.6, { steps: 6 }); await foto.mouse.up();
  await foto.waitForTimeout(2000);
  await foto.screenshot({ path: join(SHOTS, 'g4-foto.png') });
  dice('foto ritoccata', await impedimento(app), JSON.stringify(await foto.evaluate(() => window.SN_FOTO_RITOCCO.attiva().stato())).slice(0, 300));
  const url = foto.url();
  await foto.reload();
  await expect.poll(() => foto.evaluate(() => !!window.SN_FOTO_RITOCCO?.attiva()?.pronta()), { timeout: 15_000 }).toBe(true);
  await foto.waitForTimeout(1500);
  dice('foto ricaricata', url === foto.url(), JSON.stringify(await foto.evaluate(() => window.SN_FOTO_RITOCCO.attiva().stato())).slice(0, 300));
});

test('r2 riapertura: indietro, zoom, blocco, chat della home, chat accanto', async ({ testServer }) => {
  test.setTimeout(120_000);
  const dati = cartellaTemporanea('filo-g4-');
  const uno = testServer.html('<title>Uno</title><p>uno</p>');
  const due = testServer.html('<title>Due</title><p>due</p>');
  let app = await lancia(dati);
  const stato = (a) => a.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const t = w._filoTabs;
    return { schede: t.tabs.map((s) => ({ url: s.url, titolo: s.title, back: s.canBack, zoom: s.view.webContents.getZoomFactor(), blocco: !!s.bloccata })), accanto: !!t.chatAccanto.aperta, davanti: t.tabs.find((s) => s.id === t.activeId)?.url, larga: w.isMaximized(), barra: w._filoTabs.shellHeight };
  });
  try {
    const shell = await primaFinestra(app);
    const h = await home(app);
    await modelloFinto(app, [{ text: 'La capitale è Canberra.' }]);
    await chiedi(h, 'capitale australia?');
    await expect(h.locator('.dash-bubble-filo').last()).toContainText('Canberra', { timeout: 10_000 });
    await h.waitForTimeout(1500);
    await h.screenshot({ path: join(SHOTS, 'g4-home-prima.png') });
    await shell.evaluate((x) => window.filoShell.tabs.open(x), uno);
    let p = null;
    await expect.poll(() => { p = app.windows().find((w) => w.url() === uno); return !!p; }).toBe(true);
    await p.evaluate((u) => { const a = document.createElement('a'); a.href = u; a.id = 'a'; a.textContent = 'vai'; document.body.append(a); }, due);
    await p.locator('#a').click();
    await expect.poll(() => p.url()).toBe(due);
    await p.waitForTimeout(800);
    await p.bringToFront();
    await p.keyboard.press('Control+=');
    await p.keyboard.press('Control+=');
    await p.waitForTimeout(500);
    await app.evaluate(({ BrowserWindow }, u) => {
      const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const s = t.tabs.find((x) => x.url === u);
      if (t.toggleBlocco) t.toggleBlocco(s.id); else s.bloccata = true;
      t.activate(t.tabs[0].id);
    }, due);
    await p.waitForTimeout(300);
    dice('prima', JSON.stringify(await stato(app)));
    dice('impedimento', await impedimento(app));
    expect(await chiudiBene(app)).toBe(true);
    await chiudiApp(app);
    app = await lancia(dati, ['--updated']);
    await primaFinestra(app);
    const h2 = await home(app);
    await h2.waitForTimeout(4000);
    dice('dopo', JSON.stringify(await stato(app)));
    dice('la conversazione della home', await h2.locator('.dash-bubble-filo', { hasText: 'Canberra' }).count(), 'visibile', await h2.locator('.dash-bubble-filo', { hasText: 'Canberra' }).first().isVisible().catch(() => false));
    await h2.screenshot({ path: join(SHOTS, 'g4-home-dopo.png') });
  } finally { await chiudiApp(app); }
});
