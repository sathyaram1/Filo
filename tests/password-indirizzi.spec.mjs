// I moduli di indirizzo come li scrivono i siti italiani (#1762): Nome e Cognome a parte, il numero civico in un campo suo,
// la tendina delle province coi nomi interi; e l'avviso quando il sito non tiene quello che Filo ha scritto.
import { test, expect } from './fixtures/electron.mjs';
import { ferma, riempi, righe, salvate, tasto } from './helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from './helpers/avvisiDellaBarra.mjs';

const NOMI = '<p><label>Nome <input id="n" name="nome"></label></p><p><label>Cognome <input id="g" name="cognome"></label></p>';
const VIA = '<p><label>Indirizzo <input id="v" name="indirizzo"></label></p>';
const CIVICO = '<p><label>Numero civico <input id="h" name="civico"></label></p>';
const LUOGO = '<p><label>CAP <input id="z" name="cap"></label></p><p><label>Città <input id="c" name="citta"></label></p>';
const PROVINCIA = (voci) => `<p><label>Provincia <select id="r" name="provincia"><option value="">Scegli</option>${voci}</select></label></p>`;
const pag = (campi, poi = '#') => `<!doctype html><title>Cassa</title><body style="padding:20px"><form onsubmit="location.href='${poi}';return false">${campi}<button>Continua</button></form></body>`;
const ANNA = { nome: 'Anna', cognome: 'Rossi', via: 'Via Roma 1', citta: 'Forlì', cap: '47121', provincia: 'FC', paese: 'Italia' };
const valori = (page, ids) => page.evaluate((l) => Object.fromEntries(l.map((i) => [i, document.getElementById(i).value])), ids);

async function scegli(app, page, id) {
  await page.click(`#${id}`);
  await expect.poll(async () => (await righe(app))?.testi?.length || 0, { timeout: 8000, message: id }).toBeGreaterThan(0);
  await ferma(app);
  await tasto(app, 'Down');
  await expect.poll(async () => (await righe(app))?.evidenziata).toBe(0);
  await tasto(app, 'Return');
}
// Invio accetta la proposta già evidenziata nel campo dopo.
async function avanti(app, page, ids) {
  for (const id of ids) {
    await expect.poll(async () => ({ f: await page.evaluate(() => document.activeElement.id), e: (await righe(app))?.evidenziata }), { timeout: 8000, message: id }).toEqual({ f: id, e: 0 });
    await page.waitForTimeout(150);
    await tasto(app, 'Return');
  }
}

test('un indirizzo scritto dall’utente si salva intero: il nome doppio col suo cognome, la via col numero civico', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const poi = testServer.html('<!doctype html><title>Dentro</title><body><h1>Grazie</h1></body>');
  const page = await testServer.openReady(openTab, pag(NOMI + VIA + CIVICO + LUOGO, poi));
  for (const [id, v] of Object.entries({ n: 'Maria Grazia', g: 'Rossi', v: 'Via Roma', h: '128', z: '47121', c: 'Forlì' })) { await page.click(`#${id}`); await page.keyboard.type(v); }
  await page.keyboard.press('Enter');
  await page.waitForURL(poi);
  await (await avvisi()).getByRole('button', { name: 'Salva', exact: true }).click({ timeout: 20000 });
  await expect.poll(async () => (await salvate(app)).indirizzi).toMatchObject([{ nome: 'Maria Grazia', cognome: 'Rossi', via: 'Via Roma 128', cap: '47121', citta: 'Forlì' }]);
});

test('ogni pezzo va nel suo campo, civico e provincia per nome compresi', async ({ app, shell, openTab, testServer }) => {
  await riempi(app, { indirizzi: [ANNA] });
  const spia = await spiaAvvisiDellaBarra(app);
  const page = await testServer.openReady(openTab, pag(NOMI + VIA + CIVICO + LUOGO + PROVINCIA('<option value="12">Milano</option><option value="13">Forlì-Cesena</option>')));
  await scegli(app, page, 'n');
  await avanti(app, page, ['g', 'v', 'h', 'z', 'c', 'r']);
  await expect.poll(() => valori(page, ['n', 'g', 'v', 'h', 'z', 'c', 'r'])).toEqual({ n: 'Anna', g: 'Rossi', v: 'Via Roma', h: '1', z: '47121', c: 'Forlì', r: '13' });
  expect(await spia.testi()).toEqual([]);
});

// Una parola che raggruppa (order[address][first_name]) non dice cosa vuole il campo, e il comune di nascita non è casa.
const RAGGRUPPATI = [['n', 'Nome', 'order[address][first_name]'], ['g', 'Cognome', 'shippingAddress.lastName'], ['t', 'Telefono', 'indirizzo_telefono'],
  ['v', 'Indirizzo', 'order[address][line1]'], ['z', 'CAP', 'shippingAddress.zipCode'], ['c', 'Città', 'indirizzo_citta']];
const NASCITA = [['cn', 'Comune di nascita', 'comune_nascita'], ['pn', 'Provincia di nascita', 'campo_pn']];
const campi = (l) => l.map(([id, e, nome]) => `<p><label>${e} <input id="${id}" name="${nome}"></label></p>`).join('');

test('coi campi raggruppati sotto «address» ogni pezzo va al suo posto, e nel comune di nascita non si propone casa', async ({ app, openTab, testServer }) => {
  await riempi(app, { indirizzi: [{ ...ANNA, telefono: '3331234567' }] });
  const page = await testServer.openReady(openTab, pag(campi(NASCITA) + campi(RAGGRUPPATI)));
  for (const id of ['cn', 'pn']) {
    await page.click(`#${id}`);
    await page.waitForTimeout(1200);
    expect(await righe(app), id).toBe(null);
  }
  await scegli(app, page, 'n');
  await avanti(app, page, ['g', 't', 'v', 'z', 'c']);
  await expect.poll(() => valori(page, ['cn', 'pn', 'n', 'g', 't', 'v', 'z', 'c']))
    .toEqual({ cn: '', pn: '', n: 'Anna', g: 'Rossi', t: '3331234567', v: 'Via Roma 1', z: '47121', c: 'Forlì' });
});

test('coi campi raggruppati sotto «address» e i dati di nascita, si salva l’indirizzo di casa col nome e il telefono', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const poi = testServer.html('<!doctype html><title>Dentro</title><body><h1>Grazie</h1></body>');
  const page = await testServer.openReady(openTab, pag(campi(NASCITA) + campi(RAGGRUPPATI), poi));
  for (const [id, v] of Object.entries({ cn: 'Napoli', pn: 'NA', n: 'Maria', g: 'Bianchi', t: '3331234567', v: 'Via Roma 128', z: '47121', c: 'Forlì' })) { await page.click(`#${id}`); await page.keyboard.type(v); }
  await page.keyboard.press('Enter');
  await page.waitForURL(poi);
  await (await avvisi()).getByRole('button', { name: 'Salva', exact: true }).click({ timeout: 20000 });
  await expect.poll(async () => (await salvate(app)).indirizzi).toMatchObject([{ nome: 'Maria', cognome: 'Bianchi', telefono: '3331234567', via: 'Via Roma 128', cap: '47121', citta: 'Forlì' }]);
  expect((await salvate(app)).indirizzi[0].provincia || '').toBe('');
});

test('una tendina senza la voce giusta e un campo che cambia la password lo dicono', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app, { indirizzi: [ANNA], accessi: [{ origine: testServer.origin, utente: 'anna', password: 'Gatto-Blu-47!' }] });
  const cassa = await testServer.openReady(openTab, pag(NOMI + VIA + LUOGO + PROVINCIA('<option value="12">Milano</option><option value="14">Torino</option>')));
  await scegli(app, cassa, 'c');
  await avanti(app, cassa, ['r']);
  await expect((await avvisi()).getByText('In questo elenco non trovo la voce giusta.')).toBeVisible({ timeout: 8000 });
  expect(await valori(cassa, ['r'])).toEqual({ r: '' });

  for (const [come, taglia] of [['subito', 'p.value=p.value.slice(0,6)'], ['dopo un attimo', 'setTimeout(()=>{p.value=p.value.slice(0,6)},80)']]) {
    const spia = await spiaAvvisiDellaBarra(app);
    const page = await testServer.openReady(openTab, `<!doctype html><title>Accedi</title><body style="padding:40px"><form onsubmit="return false"><input id="u" name="username"><input id="p" type="password" oninput="${taglia}"></form></body>`);
    await scegli(app, page, 'p');
    await expect.poll(async () => (await spia.testi()).join(' '), { timeout: 5000, message: come }).toContain('Il sito ha cambiato quello che ho scritto');
  }
});
