import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apriCronologia, cliccaNellaCronologia, htmlNegliAppunti } from '../../helpers/cronologiaAppunti.mjs';

const LINK = 'https://esempio.test/articolo?a=1&b=2';
const H = LINK.replace(/&/g, '&amp;');
const PAGINA = `<!doctype html><html><head><title>Prova</title></head><body style="margin:0;padding:24px;font:16px sans-serif">
  <p><a id="link" href="${H}">leggi &lt;b&gt;di più 🎉</a> <a id="vuoto" href="${H}" aria-label="icona" style="display:inline-block;width:40px;height:20px;background:red"></a></p>
  <p id="testo">Parte da <a href="${H}">questo articolo</a> in <b>grassetto</b>.</p>
  <div id="ricco" contenteditable="true" style="border:1px solid;min-height:40px;margin:12px 0"></div>
  <div id="pieno" contenteditable="true" style="border:1px solid;min-height:40px;margin:12px 0">prima <a href="${H}">del collegamento</a> dopo</div>
  <p><input id="indirizzo" type="url" style="width:420px"></p>
  <p><input id="semplice" type="text" style="width:420px"></p>
  <p><textarea id="area" style="width:420px;height:80px"></textarea></p>
  <div id="ombra"></div>
  <iframe id="dentro" srcdoc='<body><div id="r" contenteditable="true" style="border:1px solid;min-height:40px"></div><input id="u" type="url"></body>' style="width:420px;height:120px"></iframe>
  <script>const s=document.getElementById('ombra').attachShadow({mode:'open'});s.innerHTML='<input id="ou" type="url" style="width:300px"><div id="or" contenteditable="true" style="border:1px solid;min-height:30px"></div>';</script>
</body></html>`;

const testo = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const dice = (k, v) => console.log(`>> ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const valore = (l) => l.evaluate((el) => ('value' in el ? el.value : el.innerHTML));
async function apri(app, openTab, testServer) {
  const page = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(({ clipboard }) => clipboard.clear());
  return page;
}
const scrivi = (app, t, h) => app.evaluate(({ clipboard, ClipboardItem }, [a, b]) => clipboard.write([new ClipboardItem({
  'text/plain': new Blob([a], { type: 'text/plain' }), ...(b ? { 'text/html': new Blob([b], { type: 'text/html' }) } : {}),
})]), [t, h]);
async function ctrlV(app, page, l) {
  await l.click();
  await app.evaluate(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u).paste(), page.url());
  await page.waitForTimeout(400);
}
async function incolla(page, l) {
  await l.click({ button: 'right' });
  await menuDi(page).incolla.click();
  await page.waitForTimeout(500);
}

test('primo gesto: Ctrl+V nel campo indirizzo', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer);
  await scrivi(app, 'Parte da questo articolo', `Parte da <a href="${H}">questo articolo</a>`);
  await ctrlV(app, page, page.locator('#indirizzo'));
  dice('primo ctrlV url', await valore(page.locator('#indirizzo')));
  await ctrlV(app, page, page.locator('#ombra #ou'));
  dice('ctrlV ombra url', await valore(page.locator('#ombra #ou')));
  await incolla(page, page.locator('#ombra #ou'));
  dice('incolla ombra url (dopo)', await valore(page.locator('#ombra #ou')));
  await incolla(page, page.locator('#ombra #or'));
  dice('incolla ombra ricco', await valore(page.locator('#ombra #or')));
  const f = page.frameLocator('#dentro');
  await f.locator('#u').click({ button: 'right' });
  await menuDi(page).incolla.click();
  await page.waitForTimeout(500);
  dice('incolla iframe url', await valore(f.locator('#u')));
  await f.locator('#r').click({ button: 'right' });
  await menuDi(page).incolla.click();
  await page.waitForTimeout(500);
  dice('incolla iframe ricco', await valore(f.locator('#r')));
  await ctrlV(app, page, page.locator('#area'));
  dice('ctrlV area', await valore(page.locator('#area')));
});

test('taglia, annulla, link strani', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer);
  await page.locator('#pieno').evaluate((el) => { el.focus(); const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); });
  await page.locator('#pieno').click({ button: 'right', position: { x: 12, y: 10 } });
  await menuDi(page).icona('cut').click();
  await page.waitForTimeout(500);
  dice('taglia testo', await testo(app));
  dice('taglia html', await htmlNegliAppunti(app));
  dice('pieno dopo', await valore(page.locator('#pieno')));
  await incolla(page, page.locator('#ricco'));
  dice('ricco', await valore(page.locator('#ricco')));
  await app.evaluate(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u).undo(), page.url());
  await page.waitForTimeout(300);
  dice('ricco dopo annulla', await valore(page.locator('#ricco')));

  for (const id of ['#link', '#vuoto']) {
    await page.locator('#ricco').evaluate((el) => { el.innerHTML = ''; });
    await page.locator(id).click({ button: 'right' });
    await menuDi(page).scegli('Condividi');
    await page.waitForTimeout(400);
    dice(`${id} testo`, await testo(app));
    dice(`${id} html`, await htmlNegliAppunti(app));
    await incolla(page, page.locator('#ricco'));
    dice(`${id} ricco`, await valore(page.locator('#ricco')));
  }
});

test('testo enorme e cronologia lunga', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await apri(app, openTab, testServer);
  await app.evaluate(async () => {
    const A = globalThis.__filoAppunti;
    await A.importa(Array.from({ length: 200 }, (_, i) => ({ type: 'text', text: `voce numero ${i} ${'x'.repeat(200)}`, html: `voce <a href="https://a.test/${i}">numero ${i}</a>`, da: 'sito:a.test', ts: Date.now() - i })));
  });
  let t0 = Date.now();
  const s = await apriCronologia(app, page, '#semplice');
  dice('apertura 200 voci ms', Date.now() - t0);
  dice('voci', s.voci.length);
  await menuDi(page).superficie.screenshot({ path: 'tests/.shots/2557-g5-200.png' });
  await cliccaNellaCronologia(page, s.voci[3].incolla);
  await page.waitForTimeout(500);
  dice('scelta la 3', (await valore(page.locator('#semplice'))).slice(0, 40));
  // la stessa voce in un campo formattato e in uno di indirizzo
  for (const id of ['#ricco', '#indirizzo']) {
    const c = await apriCronologia(app, page, id);
    await cliccaNellaCronologia(page, c.voci[2].incolla);
    await page.waitForTimeout(500);
    dice(`storia in ${id}`, await valore(page.locator(id)));
  }
  await scrivi(app, 'parola '.repeat(300000), '');
  await page.waitForTimeout(1500);
  t0 = Date.now();
  await page.locator('#area').click({ button: 'right' });
  await menuDi(page).incolla.click();
  await expect.poll(async () => (await valore(page.locator('#area'))).length, { timeout: 30000 }).toBeGreaterThan(2_000_000);
  dice('2MB incollati ms', Date.now() - t0);
});

test('Filo spento sul sito', async ({ app, openTab, testServer }) => {
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ blocklist: ['127.0.0.1', 'localhost'] }); });
  const page = await testServer.openReady(openTab, PAGINA).catch((e) => { dice('apertura', String(e)); return null; });
  if (!page) return;
  await scrivi(app, 'Parte da questo articolo', `Parte da <a href="${H}">questo articolo</a>`);
  const err = [];
  page.on('console', (m) => { if (m.type() === 'error') err.push(m.text()); });
  page.on('pageerror', (e) => err.push(String(e)));
  for (const id of ['#indirizzo', '#semplice', '#ricco']) { await ctrlV(app, page, page.locator(id)); dice(`spento ${id}`, await valore(page.locator(id))); }
  dice('errori', err);
});
