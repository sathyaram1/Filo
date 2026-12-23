// #3234, giro 1 — esplorazione: cosa legge il modello dopo l'OK, riuscita e non riuscita.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

async function finto(app, { wifi, bt }) {
  await app.evaluate(async (_, a) => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async wifiElenco() { return a.wifi; },
      async btElenco() { return a.bt || { ok: true, acceso: true, dispositivi: [] }; },
      async btCerca() { return a.bt; },
      async radio(p) { return { ok: true, acceso: p.acceso }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => ({ batteria: null, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 25, muto: false }, wifi: { acceso: true } }));
    globalThis.SN_RETI_WIFI._perProve.usaModelloFinto(null);
    globalThis.SN_WEB_SEARCH.search = async () => ({ provider: 'finto', results: [{ title: 'Lag', url: 'https://esempio.test/', content: 'la banda conta' }] });
  }, { wifi, bt });
}
const strumento = (id, name, args) => ({ toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });
const cerca = strumento('c1', 'CERCA_WEB', { query: 'lag wifi' });
const ultimi = (m, n = 4) => m.slice(-n).map((x) => `[${x.role}] ${typeof x.content === 'string' ? x.content : JSON.stringify(x.content)}`.slice(-1500)).join('\n');
const RETI = { ok: true, acceso: true, attuale: 'Casa', reti: [{ nome: 'Casa', attiva: true, banda: '2,4' }],
  scansione: [{ ssid: 'Casa', segnale: 35, sicurezza: 'personale', bande: ['2,4', '5'] }, { ssid: '<img src=x onerror=alert(1)>', segnale: 60, sicurezza: 'personale', bande: ['5'] }] };

test.afterEach(async ({ app }) => { await ripristina(app).catch(() => {}); });

test('A: OK e poi il sistema dice no', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo');
  await finto(app, { wifi: { ok: false, errore: 'posizione' } });
  const page = await home(app);
  await modelloFinto(app, [cerca, strumento('w1', 'WIFI', { elenca: true }), { text: 'Ti chiedo conferma.' }, { text: 'RIPRESA' }, { text: 'DOPO' }]);
  await chiedi(page, 'il Wi-Fi va a scatti');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Leggere le reti');
  await expect.poll(async () => (await chiamateAlModello(app)).length).toBe(3);
  await clickConfirm(page, 'ok');
  await page.waitForTimeout(6000);
  const c = await chiamateAlModello(app);
  console.log('A chiamate', c.length, '\n', ultimi(c[c.length - 1]));
  await page.screenshot({ path: 'tests/.shots/3234-A.png' });
  await chiedi(page, 'allora?');
  await page.waitForTimeout(3000);
  const d = await chiamateAlModello(app);
  console.log('A dopo', d.length, '\n', ultimi(d[d.length - 1]));
});

test('B: Bluetooth elenca e cerca dopo l\'OK', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo');
  await finto(app, { wifi: RETI, bt: { ok: true, acceso: true, dispositivi: [{ nome: 'Cuffie Sony', indirizzo: 'aa', collegato: true }] } });
  const page = await home(app);
  await modelloFinto(app, [cerca, strumento('w1', 'BLUETOOTH', { elenca: true }), { text: 'Ti chiedo conferma.' }, { text: 'RIPRESA' }]);
  await chiedi(page, 'che cuffie ho?');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Leggere i dispositivi');
  await expect.poll(async () => (await chiamateAlModello(app)).length).toBe(3);
  await clickConfirm(page, 'ok');
  await page.waitForTimeout(5000);
  const c = await chiamateAlModello(app);
  console.log('B', c.length, '\n', ultimi(c[c.length - 1]));
});

test('C: a Normale dopo una ricerca, subito e nei turni dopo, senza doppioni', async ({ app }) => {
  await livelloAutonomia(app, 'default');
  await finto(app, { wifi: RETI });
  const page = await home(app);
  await modelloFinto(app, [cerca, strumento('w1', 'WIFI', { elenca: true }), { text: 'Hai i 5 GHz.' }, { text: 'SECONDA' }, strumento('t1', 'ESEGUI_COMANDO', { comando: 'ping -c 1 127.0.0.1' }), { text: 'In attesa' }]);
  await chiedi(page, 'il Wi-Fi va a scatti');
  await expect(page.locator('.dash-bubble', { hasText: 'Hai i 5 GHz' }).first()).toBeVisible({ timeout: 15_000 });
  let c = await chiamateAlModello(app);
  console.log('C1', c.length, '\n', ultimi(c[c.length - 1]));
  await page.locator('.dash-activity-head').first().click().catch(() => {});
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'tests/.shots/3234-C.png' });
  await chiedi(page, 'e poi?');
  await page.waitForTimeout(3000);
  c = await chiamateAlModello(app);
  const tutto = JSON.stringify(c[c.length - 1]);
  console.log('C2 volte', (tutto.match(/segnale 35%/g) || []).length);
  await chiedi(page, 'misura il lag');
  await page.waitForTimeout(3000);
  console.log('C3', await confirmText(page));
  c = await chiamateAlModello(app);
  console.log('C3 modello', ultimi(c[c.length - 1], 2));
});

test('D: dopo l\'OK le volte che l\'elenco compare', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo');
  await finto(app, { wifi: RETI });
  const page = await home(app);
  await modelloFinto(app, [cerca, strumento('w1', 'WIFI', { elenca: true }), { text: 'Ti chiedo conferma.' }, { text: 'RIPRESA' }, { text: 'UNO' }, { text: 'DUE' }]);
  await chiedi(page, 'il Wi-Fi va a scatti');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Leggere le reti');
  await expect.poll(async () => (await chiamateAlModello(app)).length).toBe(3);
  await page.screenshot({ path: 'tests/.shots/3234-D.png' });
  await clickConfirm(page, 'ok');
  await page.waitForTimeout(4000);
  for (const t of ['uno', 'due']) { await chiedi(page, t); await page.waitForTimeout(3000); }
  const c = await chiamateAlModello(app);
  console.log('D', c.map((m) => (JSON.stringify(m).match(/segnale 35%/g) || []).length));
  await page.screenshot({ path: 'tests/.shots/3234-D2.png' });
});
