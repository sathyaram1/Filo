import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apriCronologia, cliccaNellaCronologia, htmlNegliAppunti } from '../../helpers/cronologiaAppunti.mjs';

const dice = (k, v) => console.log(`>> ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const LINK = 'https://esempio.test/articolo';
const PAGINA = `<!doctype html><html><head><title>Prova</title></head><body style="padding:24px;font:16px sans-serif">
<p id="p">Parte da <a href="${LINK}">questo articolo</a> in <b>grassetto</b>.</p>
<video id="v" src="https://media.test/film.mp4" controls width="200" height="100"></video>
<div id="ricco" contenteditable="true" style="border:1px solid;min-height:40px"></div>
<div id="pm" contenteditable="true" style="border:1px solid;min-height:40px"></div>
<div id="solo" contenteditable="plaintext-only" style="border:1px solid;min-height:40px"></div>
<input id="s" style="width:400px"><input id="max" maxlength="10"><input id="num" type="number"><input id="cerca" type="search"><input id="pw" type="password">
<script>document.getElementById('pm').addEventListener('paste',(e)=>{e.preventDefault();window.__pm={t:e.clipboardData.getData('text/plain'),h:e.clipboardData.getData('text/html'),f:e.clipboardData.files.length};});</script>
</body></html>`;
const testo = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const valore = (l) => l.evaluate((el) => ('value' in el ? el.value : el.innerHTML));
const storia = (app) => app.evaluate(async () => {
  const A = globalThis.__filoAppunti || globalThis.process.mainModule.require('./src/main/services/cronologiaAppunti.js');
  return (await A.leggi()).map((v) => ({ t: v.type, x: (v.text || v.description || '').slice(0, 60), da: v.da, h: (v.html || '').slice(0, 80) }));
});

test('copie varie e campi vari', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  const page = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(({ clipboard }) => clipboard.clear());
  // video
  await page.locator('#v').click({ button: 'right', position: { x: 30, y: 30 } });
  const m = menuDi(page);
  await page.waitForTimeout(500);
  await m.superficie.screenshot({ path: 'tests/.shots/2557-g5-video.png' });
  for (const n of ['Copia URL video', 'Condividi', 'Copia']) if (await m.haVoce(n).catch(() => false)) dice('voce video', n);
  await m.scegli('Copia URL video').catch((e) => dice('video', String(e).slice(0, 200)));
  await page.waitForTimeout(500);
  dice('video testo', await testo(app));
  dice('video html', await htmlNegliAppunti(app));

  await page.locator('#p').selectText();
  await page.locator('#p').click({ button: 'right', position: { x: 12, y: 8 } });
  await m.icona('copy').click();
  await expect.poll(() => testo(app)).toContain('Parte da');
  for (const id of ['#pm', '#solo', '#s', '#max', '#num', '#cerca', '#pw']) {
    await page.locator(id).click({ button: 'right' });
    await m.incolla.click({ timeout: 3000 }).catch((e) => dice(`${id} no`, String(e).slice(0, 80)));
    await page.waitForTimeout(400);
    dice(`campo ${id}`, id === '#pm' ? await page.evaluate(() => window.__pm) : await valore(page.locator(id)));
  }
  dice('storia', await storia(app));

  // tolta dalla cronologia, ricopiata: rientra
  const s = await apriCronologia(app, page, '#s');
  dice('voci e forme', [s.voci.map((v) => [v.testo, v.da]), s.forme]);
  await m.superficie.screenshot({ path: 'tests/.shots/2557-g5-menu.png' });
  await cliccaNellaCronologia(page, s.voci[0].rimuovi, { volte: 2 });
  await page.waitForTimeout(500);
  dice('storia dopo x (doppio clic)', await storia(app));
});

test('due finestre, spenta mentre il menu è aperto, home', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  const page = await testServer.openReady(openTab, PAGINA);
  const home = await openTab('filo://newtab/');
  await app.evaluate(({ clipboard, ClipboardItem }, l) => clipboard.write([new ClipboardItem({
    'text/plain': new Blob(['vedi qui'], { type: 'text/plain' }), 'text/html': new Blob([`vedi <a href="${l}">qui</a>`], { type: 'text/html' }),
  })]), LINK);
  await home.waitForTimeout(1500);
  const campo = home.locator('textarea').first();
  await campo.click({ button: 'right' });
  await menuDi(home).incolla.click();
  await home.waitForTimeout(400);
  dice('home', await valore(campo));
  const s = await apriCronologia(app, home, 'textarea >> nth=0');
  dice('home forme', s.forme.map((f) => f.forma));
  await cliccaNellaCronologia(home, s.forme.find((f) => f.forma === 'parentesi').centro);
  await home.waitForTimeout(400);
  dice('home con parentesi', await valore(campo));
  await home.screenshot({ path: 'tests/.shots/2557-g5-home.png' });
  void page;
  // spenta: resta la voce di prima, il menu offre ancora l'elenco
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ cronologiaAppunti: 'spenta' }); });
  await home.waitForTimeout(500);
  await app.evaluate(({ clipboard }) => clipboard.writeText('a cronologia spenta'));
  await home.waitForTimeout(1500);
  await campo.click({ button: 'right' });
  await menuDi(home).incolla.click();
  await home.waitForTimeout(500);
  dice('storia con spenta dopo incolla', await storia(app));
});
