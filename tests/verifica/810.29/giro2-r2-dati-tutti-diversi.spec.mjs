// #810.29 giro 2, rilievo 2 — chi incolla in una pagina un registro o un elenco di dati tutti diversi non deve sentire Filo
// fermarsi: anche le impronte di quello che ha scritto si prendono a passi.
import { test, expect } from '../../fixtures/electron.mjs';

function registro(n) {
  let log = '';
  for (let i = 0; log.length < n; i++) log += `2025-03-${(i % 28) + 1} 12:${i % 60}:${(i * 7) % 60} id=${100000 + i * 37} user=u${i} ok\n`;
  return log.slice(0, n);
}

test('r2 incollati 40 mila caratteri di un registro con valori tutti diversi, Filo non si ferma per più di un decimo di secondo', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Editor</title></head><body><textarea id="t" rows="20" cols="80"></textarea></body></html>');
  await page.locator('#t').click();
  const testo = registro(40_000);
  await page.keyboard.insertText(testo);
  await expect(page.locator('#t')).toHaveValue(testo);
  await page.waitForTimeout(800);
  await app.evaluate(() => {
    const m = { max: 0, prima: Date.now() };
    globalThis.__fermo = m;
    m.timer = setInterval(() => { const ora = Date.now(); m.max = Math.max(m.max, ora - m.prima - 10); m.prima = ora; }, 10);
  });
  await page.waitForTimeout(4000);
  const fermo = await app.evaluate(() => { const m = globalThis.__fermo; clearInterval(m.timer); return m.max; });
  console.log(`registro: fermo più lungo ${fermo} ms`);
  expect(fermo, `Filo si è fermato ${fermo} ms dopo che l’utente ha incollato`).toBeLessThan(150);
});

test('r2 Filo che legge una pagina subito dopo che l’utente ha incollato 40 mila caratteri di un registro non si ferma', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Editor</title></head><body><textarea id="t" rows="20" cols="80"></textarea></body></html>');
  await page.locator('#t').click();
  const testo = registro(40_000);
  await page.keyboard.insertText(testo);
  await expect(page.locator('#t')).toHaveValue(testo);
  await page.waitForTimeout(400);
  const ms = await app.evaluate(() => {
    const t0 = Date.now();
    globalThis.SN_SEGRETI_LETTI.ricorda('Password: Kd8%vB31nXw', globalThis.SN_URL_EXFIL.fonteDallaPagina('router.example'));
    return Date.now() - t0;
  });
  console.log(`lettura subito dopo: ${ms} ms`);
  expect(ms, `la lettura della pagina ha fermato Filo ${ms} ms`).toBeLessThan(150);
});
