// Verifica #1873 giro 1, rilievo 1: il gomitolo preso e portato sopra un'altra scheda la apre (filo_design.txt § drag,
// nota della richiesta #1394). Trascinamento vero (eventi del browser, non sintetici) sulla fila delle schede.
import { test, expect } from '../../fixtures/electron.mjs';

test('r1 tenendo il gomitolo sopra la scheda dell\'Editor, la scheda si apre', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const ed = await openTab('filo://editor/editor.html');
  await expect(ed.locator('#doc')).toBeVisible();
  await expect(shell.locator('.tab')).toHaveCount(2);
  // Torna davanti la home, da dove parte il gomitolo.
  await shell.locator('.tab').first().click();
  await expect(shell.locator('.tab').first()).toHaveClass(/active/);
  const scheda = shell.locator('.tab').nth(1);
  const b = await scheda.boundingBox();
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  const cdp = await app.context().newCDPSession(shell);
  // Il banco regge: un collegamento portato sulla stessa scheda la segna (eventi veri, arrivati alla fila).
  const link = { items: [{ mimeType: 'text/uri-list', data: 'https://example.com/' }], dragOperationsMask: 7 };
  await cdp.send('Input.dispatchDragEvent', { type: 'dragEnter', x, y, data: link });
  await cdp.send('Input.dispatchDragEvent', { type: 'dragOver', x, y, data: link });
  await expect(scheda).toHaveClass(/link-sopra/, { timeout: 3_000 });
  await cdp.send('Input.dispatchDragEvent', { type: 'dragCancel', x, y, data: link }).catch(() => {});
  await expect(scheda).not.toHaveClass(/link-sopra/, { timeout: 3_000 });
  await expect(scheda).not.toHaveClass(/active/);
  const data = { items: [{ mimeType: 'application/x-filo-riferimento', data: 'gettone' }, { mimeType: 'text/plain', data: 'Cosa ha fatto Filo' }], dragOperationsMask: 1 };
  await cdp.send('Input.dispatchDragEvent', { type: 'dragEnter', x, y, data });
  for (let i = 0; i < 12; i++) {
    await cdp.send('Input.dispatchDragEvent', { type: 'dragOver', x: x + (i % 2), y, data });
    await shell.waitForTimeout(150);
  }
  await expect(scheda).toHaveClass(/active/, { timeout: 3_000 });
  await cdp.send('Input.dispatchDragEvent', { type: 'dragCancel', x, y, data }).catch(() => {});
});
