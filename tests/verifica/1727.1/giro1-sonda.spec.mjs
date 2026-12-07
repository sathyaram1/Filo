// Sonda: cosa porta l'evento d'input che il main riceve per un clic dato alla pagina.
import { test, expect } from '../../fixtures/electron.mjs';

test('sonda input-event', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<p style="font-size:40px">x</p>');
  const r = await app.evaluate(async ({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const wc = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
    const visti = [];
    const f = (_e, i) => { if (/mouse/i.test(i.type)) visti.push(JSON.stringify(i)); };
    wc.on('input-event', f);
    wc.sendInputEvent({ type: 'mouseDown', x: 123, y: 45, button: 'left', clickCount: 1 });
    wc.sendInputEvent({ type: 'mouseUp', x: 123, y: 45, button: 'left', clickCount: 1 });
    await new Promise((ok) => setTimeout(ok, 500));
    wc.removeListener('input-event', f);
    return visti;
  });
  console.log('SONDA', r);
  expect(page).toBeTruthy();
});
