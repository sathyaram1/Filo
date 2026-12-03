// #810.29 giro 2, rilievo 2 — Filo che legge una pagina pochi secondi dopo che l'utente ha incollato un testo lungo pieno
// di valori tutti diversi non si ferma: il conto di quello che l'utente ha scritto non si fa tutto insieme nella lettura.
import { test, expect } from '../../fixtures/electron.mjs';

function registro(n) {
  let log = '';
  for (let i = 0; log.length < n; i++) log += `2025-03-${(i % 28) + 1} 12:${i % 60}:${(i * 7) % 60} id=${100000 + i * 37} user=u${i} ok\n`;
  return log.slice(0, n);
}

test('r2 Filo che legge una pagina subito dopo che l’utente ha incollato 40 mila caratteri di un registro non si ferma', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Editor</title></head><body><textarea id="t" rows="20" cols="80"></textarea></body></html>');
  await page.locator('#t').click();
  const testo = registro(40_000);
  await page.keyboard.insertText(testo);
  await expect(page.locator('#t')).toHaveValue(testo);
  // Il testo è arrivato a Filo (l'attesa della pagina è di 150 ms), prima dei due secondi dopo cui ne prende l'impronta.
  await page.waitForTimeout(400);
  const ms = await app.evaluate(() => {
    const t0 = Date.now();
    globalThis.SN_SEGRETI_LETTI.ricorda('Password: Kd8%vB31nXw', globalThis.SN_URL_EXFIL.fonteDallaPagina('router.example'));
    return Date.now() - t0;
  });
  console.log(`lettura subito dopo: ${ms} ms`);
  expect(ms, `la lettura della pagina ha fermato Filo ${ms} ms`).toBeLessThan(150);
});
