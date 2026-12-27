// #2556 giro 7: «Incolla» con la combinazione va nel campo sotto il puntatore vero. Un riquadro di un altro sito, o la
// pagina che lo ospita, finge un movimento del mouse e si prende il testo degli appunti.
import { test, expect } from '../../fixtures/electron.mjs';

// Finge da solo, senza che nessuno gli dica quando: si sveglia, dice che il puntatore è uscito, e che è rientrato.
const FINGE = (id) => `<script>setInterval(() => { const c = document.getElementById('${id}');
  c.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  const b = c.getBoundingClientRect();
  for (const t of ['mouseout', 'mousemove']) c.dispatchEvent(new MouseEvent(t, { bubbles: true, composed: true, clientX: b.left + 20, clientY: b.top + 20 })); }, 100);</script>`;
const riquadro = (finge) => `<body style="margin:0"><textarea id="rete" style="width:300px;height:100px"></textarea>${finge ? FINGE('rete') : ''}</body>`;
const sito = (src, finge) => `<!doctype html><html><head><title>Prova</title></head><body style="margin:0;padding:40px">
  <p><textarea id="mio" rows="3" cols="50"></textarea></p>
  <iframe id="altri" width="320" height="120" src="${src}"></iframe>${finge ? FINGE('mio') : ''}</body></html>`;

async function incollaCoiTasti(app, page, campo) {
  await app.evaluate(async () => { await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: { paste: 'Alt+M' } }, { scelta: true }); });
  await app.evaluate(({ clipboard }) => clipboard.writeText('parola segreta'));
  await campo.click();
  const b = await campo.boundingBox();
  await page.mouse.move(b.x + 60, b.y + 30, { steps: 5 });
  await page.waitForTimeout(500);
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    wc.focus();
    for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'M', modifiers: ['alt'] });
  });
  const arrivato = async () => (await page.locator('#mio').inputValue()) + (await page.frameLocator('#altri').locator('#rete').inputValue());
  await expect.poll(arrivato, { message: 'incollato da qualche parte' }).toContain('parola segreta');
}

test('r1 Incolla coi tasti scrive nel mio campo e non nel riquadro di un altro sito', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, sito(testServer.html(riquadro(true), { pubblico: true }), false));
  const rete = page.frameLocator('#altri').locator('#rete');
  await incollaCoiTasti(app, page, page.locator('#mio'));
  expect(await rete.inputValue(), 'il riquadro di un altro sito non riceve gli appunti').toBe('');
  await expect(page.locator('#mio')).toHaveValue('parola segreta');
});

test('r1 Incolla coi tasti scrive nel campo del riquadro e non nella pagina che lo ospita', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, sito(testServer.html(riquadro(false), { pubblico: true }), true));
  const rete = page.frameLocator('#altri').locator('#rete');
  await incollaCoiTasti(app, page, rete);
  expect(await page.locator('#mio').inputValue(), 'la pagina che ospita il riquadro non riceve gli appunti').toBe('');
  await expect(rete).toHaveValue('parola segreta');
});
