// Giro 7 di #1762: la domanda «Salvo l'indirizzo …?» la legge l'utente; al modello della chat i dati scritti lì non arrivano.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi } from '../../helpers/cassaforte.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from '../../helpers/chatFinta.mjs';

const campi = (l) => l.map(([id, e, nome, tipo = 'text']) => `<p><label>${e} <input id="${id}" name="${nome}" type="${tipo}"></label></p>`).join('');
const pag = (l, poi) => `<!doctype html><title>Cassa</title><body style="padding:20px"><form onsubmit="location.href='${poi}';return false">${campi(l)}<button>Continua</button></form></body>`;
const DENTRO = '<!doctype html><title>Dentro</title><body><h1>Grazie</h1></body>';

const CASI = [
  ['l’indirizzo', [['n', 'Nome', 'nome'], ['g', 'Cognome', 'cognome'], ['v', 'Indirizzo', 'indirizzo'], ['z', 'CAP', 'cap'], ['c', 'Città', 'citta']],
    { n: 'Anna', g: 'Rossi', v: 'Via Segreta 7', z: '47121', c: 'Forlì' }, 'Via Segreta 7'],
  ['il nome utente', [['u', 'Codice fiscale', 'cf'], ['p', 'Password', 'password', 'password']],
    { u: 'RSSNNA80A41D704X', p: 'gattonero' }, 'RSSNNA80A41D704X'],
];

for (const [cosa, modulo, dati, privato] of CASI) {
  test(`r2 la domanda di salvare mostra ${cosa} all’utente, non al modello`, async ({ app, shell, avvisi, openTab, testServer }) => {
    await riempi(app, {});
    const poi = testServer.html(DENTRO);
    const page = await testServer.openReady(openTab, pag(modulo, poi));
    for (const [id, v] of Object.entries(dati)) { await page.click(`#${id}`); await page.keyboard.type(v); }
    await page.keyboard.press('Enter');
    await page.waitForURL(poi);
    const vista = await avvisi();
    await expect(vista.getByRole('button', { name: 'Salva', exact: true })).toBeVisible({ timeout: 20000 });
    await expect(vista.locator('body')).toContainText(privato);
    await openTab('filo://newtab/');
    const chat = await home(app);
    await modelloFinto(app, [{ text: 'Ciao.' }, { text: 'Ciao.' }]);
    await chiedi(chat, 'che cosa è successo poco fa?');
    const alModello = async () => JSON.stringify(await chiamateAlModello(app));
    await expect.poll(alModello, { timeout: 20000 }).toContain('poco fa');
    const t = await alModello();
    const i = t.indexOf(privato);
    expect(i < 0 ? '' : t.slice(Math.max(0, i - 120), i + 80)).toBe('');
  });
}
