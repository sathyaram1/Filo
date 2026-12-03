// #810.29 giro 1, porta chiusa e ri-provata nel giro 2 — chi scrive molto codice o molti dati in una pagina non deve sentire Filo fermarsi a scatti:
// il conto di quello che ha scritto gira nel processo che muove tutta l'app.
import { test, expect } from '../../fixtures/electron.mjs';

const RIGA = 'const a=b.c(d,e)[f]?.g||h;if(x.y===z){w(q,r);}else{t=u.v(1,2,3);} // a-b/c.d:e=f\n';
const DATI = '12,34;56.78|90-11/22:33 ';

for (const [cosa, base] of [['codice', RIGA], ['dati con i separatori', DATI]]) {
  test(`scritti 40 mila caratteri di ${cosa} in una pagina, Filo non si ferma per più di un decimo di secondo`, async ({ app, openTab, testServer }) => {
    test.setTimeout(60_000);
    const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Editor</title></head><body><textarea id="t" rows="20" cols="80"></textarea></body></html>');
    await page.locator('#t').click();
    const testo = base.repeat(Math.ceil(40_000 / base.length)).slice(0, 40_000);
    await page.keyboard.insertText(testo);
    await expect(page.locator('#t')).toHaveValue(testo);
    // Il testo è arrivato a Filo (l'attesa della pagina è di 150 ms): da qui il fermo si misura nel processo principale,
    // un timer ogni 10 ms e il ritardo più lungo, fin oltre i due secondi dopo cui Filo prende l'impronta.
    await page.waitForTimeout(800);
    await app.evaluate(() => {
      const m = { max: 0, prima: Date.now() };
      globalThis.__fermo = m;
      m.timer = setInterval(() => { const ora = Date.now(); m.max = Math.max(m.max, ora - m.prima - 10); m.prima = ora; }, 10);
    });
    await page.waitForTimeout(2500);
    const fermo = await app.evaluate(() => { const m = globalThis.__fermo; clearInterval(m.timer); return m.max; });
    console.log(`${cosa}: fermo più lungo ${fermo} ms`);
    expect(fermo, `Filo si è fermato ${fermo} ms dopo che l’utente ha scritto`).toBeLessThan(150);
  });
}
