// Giro 1, rilievi 3, 6 e 7: i moduli di indirizzo italiani (Nome e Cognome, numero civico, tendina delle province).
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, salvate, righe, tasto } from '../../helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';

test.setTimeout(120000);
const NOMI = '<p><label>Nome <input id="n" name="nome"></label></p><p><label>Cognome <input id="g" name="cognome"></label></p>';
const VIA = '<p><label>Indirizzo <input id="v" name="indirizzo"></label></p>';
const LUOGO = '<p><label>CAP <input id="z" name="cap"></label></p><p><label>Città <input id="c" name="citta"></label></p>';
const pag = (campi, poi = '#') => `<!doctype html><title>Cassa</title><body style="padding:20px"><form onsubmit="location.href='${poi}';return false">${campi}<button>Continua</button></form></body>`;
const ANNA = { nome: 'Anna', cognome: 'Rossi', via: 'Via Roma 1', citta: 'Forlì', cap: '47121', provincia: 'FC', paese: 'Italia' };

async function scegli(app, page, id) {
  await page.click(id);
  await expect.poll(async () => (await righe(app))?.testi?.length || 0, { timeout: 8000 }).toBeGreaterThan(0);
  await tasto(app, 'Down');
  await expect.poll(async () => (await righe(app))?.evidenziata ?? -1).toBeGreaterThanOrEqual(0);
  await tasto(app, 'Return');
}
async function salva(app, avvisi, openTab, testServer, campi, dati) {
  await riempi(app);
  const poi = testServer.html('<!doctype html><title>Dentro</title><body><h1>Grazie</h1></body>');
  const page = await testServer.openReady(openTab, pag(campi, poi));
  for (const [id, v] of Object.entries(dati)) { await page.click(`#${id}`); await page.keyboard.type(v); }
  await page.keyboard.press('Enter');
  await page.waitForURL(poi);
  await (await avvisi()).getByRole('button', { name: 'Salva', exact: true }).click({ timeout: 15000 });
  await expect.poll(async () => (await salvate(app)).indirizzi.length, { timeout: 5000 }).toBe(1);
  return (await salvate(app)).indirizzi[0];
}

test('r3 nel campo Nome entra il nome, non nome e cognome', async ({ app, openTab, testServer }) => {
  await riempi(app, { indirizzi: [ANNA] });
  const page = await testServer.openReady(openTab, pag(NOMI + VIA + LUOGO));
  await scegli(app, page, '#n');
  await expect(page.locator('#n')).toHaveValue(/Anna/);
  await expect(page.locator('#n')).toHaveValue('Anna');
});

test('r3 un nome doppio salvato da Nome e Cognome resta col suo cognome', async ({ app, shell, avvisi, openTab, testServer }) => {
  const x = await salva(app, avvisi, openTab, testServer, NOMI + VIA + LUOGO, { n: 'Maria Grazia', g: 'Rossi', v: 'Via Roma 1', z: '47121', c: 'Forlì' });
  expect([x.nome, x.cognome]).toEqual(['Maria Grazia', 'Rossi']);
});

test('r6 il numero civico scritto nel suo campo si salva con l’indirizzo', async ({ app, shell, avvisi, openTab, testServer }) => {
  const x = await salva(app, avvisi, openTab, testServer, `${NOMI}${VIA}<p><label>Numero civico <input id="h" name="civico"></label></p>${LUOGO}`,
    { n: 'Anna', g: 'Rossi', v: 'Via Roma', h: '128', z: '47121', c: 'Forlì' });
  expect(JSON.stringify(x)).toContain('128');
});

test('r7 la provincia scelta si scrive nella tendina coi nomi interi, o Filo dice che non ci è riuscito', async ({ app, shell, openTab, testServer }) => {
  await riempi(app, { indirizzi: [ANNA] });
  const spia = await spiaAvvisiDellaBarra(app);
  const page = await testServer.openReady(openTab, pag(`${NOMI}${VIA}${LUOGO}<p><label>Provincia <select id="r" name="provincia"><option value="">Scegli</option><option value="12">Milano</option><option value="13">Forlì-Cesena</option></select></label></p>`));
  // Scelta una voce, la proposta passa da sola al campo dopo: Invio la accetta, fino alla tendina.
  await scegli(app, page, '#n');
  let vista = false;
  for (let i = 0; i < 9 && !vista; i++) {
    await page.waitForTimeout(700);
    vista = await page.evaluate(() => document.activeElement.id === 'r') && !!(await righe(app));
    await tasto(app, 'Return');
  }
  expect(vista, 'la proposta è arrivata sulla tendina').toBe(true);
  await expect(page.locator('#c')).toHaveValue('Forlì');
  await expect.poll(async () => (await page.locator('#r').inputValue()) === '13' || (await spia.testi()).length > 0, { timeout: 5000 }).toBe(true);
});
