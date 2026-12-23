// #1762, giro 2, rilievo 2: alla cassa il codice di sicurezza coperto dai puntini non viene mai proposto come password.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi } from '../../helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';

const riga = (id, testo, tipo = 'text', x = '') => `<p><label>${testo} <input id="${id}" type="${tipo}" name="${id}" ${x}></label></p>`;

for (const etichetta of ['', 'Cod. sicurezza', '3 cifre sul retro', 'Cod. di controllo', 'CV2', 'Security number']) {
  test(`r2 codice coperto con etichetta «${etichetta || 'nessuna'}»: nessuna domanda di salvare la password`, async ({ app, shell, openTab, testServer }) => {
    await riempi(app);
    const spia = await spiaAvvisiDellaBarra(app);
    const poi = testServer.html('<!doctype html><title>Ordine</title><body><h1>Grazie dell’ordine</h1></body>');
    const page = await testServer.openReady(openTab, `<!doctype html><title>Paga</title><body style="padding:40px">
      <form onsubmit="location.href='${poi}';return false">${riga('b1', 'Numero della carta')}${riga('b3', 'Scadenza', 'text', 'placeholder="MM/AA"')}${riga('b2', etichetta, 'password', 'maxlength="4"')}<button>Paga</button></form></body>`);
    for (const [id, v] of [['b1', '4111111111111111'], ['b3', '07/31'], ['b2', '987']]) {
      await page.click(`#${id}`);
      await page.keyboard.type(v);
    }
    await page.keyboard.press('Enter');
    await page.waitForURL(poi);
    await expect.poll(async () => (await spia.testi()).filter((t) => /^Salvo .*\?$/.test(t)).length, { timeout: 15_000, message: 'nessuna domanda alla cassa' }).toBeGreaterThan(0);
    expect((await spia.testi()).filter((t) => /password/i.test(t))).toEqual([]);
  });
}
