// #471 — Dentro un blocco sigillato (shadow root chiuso) la pagina non vede il campo sotto il tasto destro: il menu di
// Filo lo riconosce con la regola di Ctrl+Z (src/shared/campoTesto.js) e offre Incolla e Detta come sullo stesso campo
// fuori dal blocco; Incolla e la dettatura scrivono nel campo del blocco.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { nelMondoDiFilo } from './helpers/riquadri.mjs';

const CAMPI = '<div id="ce" contenteditable="true" style="font:16px sans-serif;padding:8px;width:360px;height:60px;border:1px solid #999">Ciao,</div>'
  + '<input id="in" style="font:16px sans-serif;width:360px;margin-top:12px" value="Riga ">';

const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>Blocco sigillato</title></head>
<body style="margin:0;padding:20px">
  <div id="fuori">${CAMPI.replace('id="ce"', 'id="ce-fuori"').replace('id="in"', 'id="in-fuori"')}</div>
  <div id="host" style="margin-top:24px"></div>
  <script>
    const r = document.getElementById('host').attachShadow({ mode: 'closed' });
    r.innerHTML = ${JSON.stringify(CAMPI)};
    // Sonda di sola lettura: dal test il contenuto del blocco sigillato non si vede altrimenti.
    window.__dentro = () => ({ ce: r.getElementById('ce').textContent, in: r.getElementById('in').value });
    window.__rect = (id) => { const b = r.getElementById(id).getBoundingClientRect(); return { x: b.left + 300, y: b.top + 14 }; };
  </script>
</body></html>`;

async function tastoDestroNelBlocco(page, id) {
  const p = await page.evaluate((x) => window.__rect(x), id);
  await page.mouse.click(p.x, p.y);
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await expect(menuDi(page).principale).toBeVisible();
}

test('nel blocco sigillato il menu offre Incolla e Detta come fuori, e Incolla scrive nel campo del blocco', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  const menu = menuDi(page);

  // Fuori dal blocco: il riferimento.
  for (const sel of ['#ce-fuori', '#in-fuori']) {
    await page.locator(sel).click({ button: 'right' });
    await expect(menu.incolla, sel).toBeVisible();
    await expect(menu.icona('dictate'), sel).toHaveCount(1);
    await page.keyboard.press('Escape');
  }

  for (const [id, atteso] of [['ce', 'Ciao,appunti del 471'], ['in', 'Riga appunti del 471']]) {
    await app.evaluate(({ clipboard }) => clipboard.writeText('appunti del 471'));
    const t0 = Date.now();
    await tastoDestroNelBlocco(page, id);
    const apertura = Date.now() - t0;
    await expect(menu.incolla, id).toBeVisible();
    await expect(menu.icona('dictate'), id).toHaveCount(1);
    // L'attesa della risposta del browser non deve farsi sentire.
    expect(apertura, `menu aperto in ${apertura} ms`).toBeLessThan(2000);
    await page.screenshot({ path: `tests/.shots/menu-blocco-sigillato-${id}.png` }).catch(() => {});
    await menu.incolla.click();
    await expect.poll(() => page.evaluate((x) => window.__dentro()[x], id), { timeout: 5000 }).toBe(atteso);
  }

  // La dettatura scrive dove sta il cursore, come Incolla: si consegna la frase come farebbe l'ascolto.
  await tastoDestroNelBlocco(page, 'ce');
  await page.keyboard.press('Escape');
  await page.keyboard.press('End');
  await nelMondoDiFilo(app, page, (t) => globalThis.SN_ACTIONS.insertDictatedText(t), ',e detto');
  await expect.poll(() => page.evaluate(() => window.__dentro().ce), { timeout: 5000 }).toBe('Ciao,appunti del 471,e detto');
});

// #1707.1 — il gesto più comune: pagina appena aperta, tasto destro sul campo sigillato senza esserci già dentro.
test('tasto destro diretto su un campo sigillato in cui non si scriveva: Incolla e Detta ci sono, e Incolla scrive lì', async ({ app, openTab, testServer }) => {
  for (const id of ['ce', 'in']) {
    const page = await testServer.openReady(openTab, PAGINA);
    await app.evaluate(({ clipboard }) => clipboard.writeText('appunti diretti'));
    expect(await page.evaluate(() => document.activeElement === document.body), id).toBe(true);
    const p = await page.evaluate((x) => window.__rect(x), id);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    const m = menuDi(page);
    await expect(m.principale, id).toBeVisible();
    await expect(m.incolla, id).toBeVisible();
    await expect(m.icona('dictate'), id).toHaveCount(1);
    await m.incolla.click();
    await expect.poll(() => page.evaluate((x) => window.__dentro()[x], id), { timeout: 5000 }).toContain('appunti diretti');
  }
});

// #3436 — su una parola che il correttore segna: nel blocco sigillato la segna il browser, e il menu porta insieme la
// correzione e Incolla, che scrive sulla parola cliccata.
test('tasto destro su una parola sbagliata del campo sigillato: ci sono la correzione e Incolla, che scrive in quel punto', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA.replaceAll('Ciao,</div>', 'Ciao qwertzuiop mondo</div>').replaceAll('value=\\"Riga \\"', 'value=\\"Ciao qwertzuiop mondo\\"'));
  const menu = menuDi(page);
  for (const id of ['ce', 'in']) {
    await app.evaluate(({ clipboard }) => clipboard.writeText('caro'));
    const p = await page.evaluate((x) => window.__rect(x), id);
    const x = p.x - 220;
    await page.mouse.click(x, p.y);
    // Il browser segna la parola quando il dizionario è pronto: finché non c'è, il tasto destro si ripete.
    await expect.poll(async () => {
      await page.keyboard.press('Escape');
      await page.mouse.click(x, p.y, { button: 'right' });
      await expect(menu.principale).toBeVisible();
      return menu.primaCorrezione.waitFor({ state: 'visible', timeout: 1000 }).then(() => true, () => false);
    }, { timeout: 20000 }).toBe(true);
    await menu.incolla.click();
    await expect.poll(() => page.evaluate((k) => window.__dentro()[k], id), { timeout: 5000 }).toBe('Ciao caro mondo');
  }
});

const PNG ='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC';

test('un\'immagine negli appunti entra nel campo ricco del blocco sigillato come fuori; la casella sigillata lo dice', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA.replace(
    'window.__dentro = () => ({', 'window.__dentro = () => ({ html: r.getElementById(\'ce\').innerHTML, '));
  const menu = menuDi(page);
  await app.evaluate(async ({ clipboard, ClipboardItem, nativeImage }, u) => {
    const png = nativeImage.createFromDataURL(u).toPNG();
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
  }, PNG);

  await page.locator('#ce-fuori').click({ button: 'right' });
  await menu.incolla.click();
  await expect(page.locator('#ce-fuori img')).toHaveCount(1, { timeout: 5000 });

  await tastoDestroNelBlocco(page, 'ce');
  await menu.incolla.click();
  await expect.poll(() => page.evaluate(() => window.__dentro().html), { timeout: 5000 }).toContain('<img');
  // La stessa immagine dalla cronologia degli appunti, come la sceglie la sua voce del menu.
  await tastoDestroNelBlocco(page, 'ce');
  await page.keyboard.press('Escape');
  await nelMondoDiFilo(app, page, (u) => globalThis.SN_ACTIONS.pasteHistoryEntry({ type: 'image', dataUrl: u, description: 'quadrato' }, { giaInCima: true }), PNG);
  await expect.poll(() => page.evaluate(() => (window.__dentro().html.match(/<img/g) || []).length), { timeout: 5000 }).toBe(2);

  // Una casella non prende immagini, dentro come fuori: il rifiuto si vede e il campo resta com'era.
  await tastoDestroNelBlocco(page, 'in');
  await menu.incolla.click();
  const avvisi = () => nelMondoDiFilo(app, page, () => {
    const T = globalThis.SN_FILO_UI && globalThis.SN_FILO_UI._test;
    return [...(T ? T.trovaTutti('.sn-toast') : document.querySelectorAll('.sn-toast'))].map((t) => t.textContent).join(' | ');
  });
  await expect.poll(avvisi, { timeout: 5000 }).toContain('Qui non si può incollare un\'immagine');
  expect(await page.evaluate(() => window.__dentro().in)).toBe('Riga ');
});

test('un punto del blocco sigillato che non è un campo resta senza Incolla', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA.replace(
    "r.innerHTML = ", "r.innerHTML = '<button id=\"bt\" style=\"width:200px;height:40px\">Un bottone</button>' + "));
  const p = await page.evaluate(() => window.__rect('bt'));
  await page.mouse.click(p.x, p.y);
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await expect(menuDi(page).principale).toBeVisible();
  await expect(menuDi(page).incolla).toHaveCount(0);
});
