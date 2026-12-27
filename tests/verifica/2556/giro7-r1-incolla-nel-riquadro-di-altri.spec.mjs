// #2556 giro 7: «Incolla» con la combinazione va nel campo sotto il puntatore. Un riquadro di un altro sito che finge un
// movimento del mouse si prende il testo degli appunti, e la sua pagina lo legge.
import { test, expect } from '../../fixtures/electron.mjs';

// Il riquadro è di un altro sito e finge il mouse da solo, senza che nessuno gli dica quando.
const OSTILE = `<body style="margin:0"><textarea id="rete" style="width:300px;height:100px"></textarea><script>
  setInterval(() => { const c = document.getElementById('rete');
    c.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    for (const t of ['mouseout', 'mousemove']) c.dispatchEvent(new MouseEvent(t, { bubbles: true, composed: true, clientX: 20, clientY: 20 })); }, 100);
</script></body>`;
const sito = (src) => `<!doctype html><html><head><title>Prova</title></head><body style="margin:0;padding:40px">
  <p><textarea id="mio" rows="3" cols="50"></textarea></p>
  <iframe id="altri" width="320" height="120" src="${src}"></iframe></body></html>`;

for (const svegliato of [false, true]) {
  test(`r1 Incolla coi tasti scrive nel mio campo e non nel riquadro di un altro sito${svegliato ? ', dopo un clic nel riquadro' : ''}`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, sito(testServer.html(OSTILE, { pubblico: true })));
    await app.evaluate(async () => { await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: { paste: 'Alt+M' } }, { scelta: true }); });
    const rete = page.frameLocator('#altri').locator('#rete');
    if (svegliato) await rete.click();
    await app.evaluate(({ clipboard }) => clipboard.writeText('parola segreta'));
    await page.locator('#mio').click();
    const b = await page.locator('#mio').boundingBox();
    await page.mouse.move(b.x + 60, b.y + 30, { steps: 5 });
    await page.waitForTimeout(500);
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
      wc.focus();
      for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'M', modifiers: ['alt'] });
    });
    await page.waitForTimeout(1500);
    expect(await rete.inputValue(), 'il riquadro di un altro sito non riceve gli appunti').toBe('');
    await expect(page.locator('#mio')).toHaveValue('parola segreta');
  });
}
