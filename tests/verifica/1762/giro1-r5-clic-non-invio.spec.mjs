// Giro 1, rilievo 5: un clic che non invia niente vale come un accesso riuscito, con la password a metà.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi } from '../../helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';

test.setTimeout(120000);
const pag = (extra) => `<!doctype html><title>Accedi</title><body style="padding:40px"><form onsubmit="return false">
  <label>Nome utente <input id="u" name="username"></label><label>Password <input id="p" name="password" type="password"></label>${extra}<button>Entra</button></form></body>`;
const CASI = {
  'il link «Recupera la password»': (poi) => `<a id="x" href="${poi}">Recupera la password</a>`,
  'il link «Registrati»': (poi) => `<a id="x" href="${poi}">Registrati</a>`,
  'l’occhio «Visualizza password»': () => '<button type="button" id="x" aria-label="Visualizza password" onclick="p.type=\'text\'">o</button>',
};

for (const [nome, extra] of Object.entries(CASI)) {
  test(`r5 ${nome} con la password a metà non fa chiedere di salvarla`, async ({ app, shell, openTab, testServer }) => {
    await riempi(app);
    const spia = await spiaAvvisiDellaBarra(app);
    const poi = testServer.html('<!doctype html><title>Altra pagina</title><body><h1>Altro</h1></body>');
    const page = await testServer.openReady(openTab, pag(extra(poi)));
    await page.click('#u'); await page.keyboard.type('anna');
    await page.click('#p'); await page.keyboard.type('Gat');
    await page.click('#x');
    await page.waitForTimeout(4000);
    expect((await spia.testi()).filter((t) => /password/i.test(t))).toEqual([]);
  });
}
