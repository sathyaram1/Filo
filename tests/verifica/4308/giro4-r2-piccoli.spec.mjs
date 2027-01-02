// #4308, giro 4 — il documento sbagliato, l'annullamento a ridosso della mezzanotte, la riga con due cose da dire.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { windowsFinto, pc, carta, dopo } from './finto.mjs';

let casa;
test.beforeEach(async ({ app }) => { await homeIntera(app); casa = await home(app); await windowsFinto(app); });

test('r2 Excel torna col foglio, non col PDF esportato che ha lo stesso nome', async ({ app }) => {
  await app.evaluate(async () => {
    const g = globalThis.__pc;
    // Windows di partenza nasconde le estensioni, e il PDF è il documento aperto per ultimo.
    g.finestre = [g.f('Excel', 11, 'Conti - Excel')];
    g.recenti = ['C:\\Lavoro\\Conti.pdf', 'C:\\Lavoro\\Conti.xlsx'];
    const R = globalThis.SN_RIAVVIO_PC_MAIN;
    await R.chiedi();
    await R.conferma();
  });
  await expect.poll(() => pc(app, 'riavvii')).toBe(1);
  await dopo(app);
  expect(await pc(app, 'riaperti')).not.toEqual([['Excel', ['C:\\Lavoro\\Conti.pdf']]]);
});

test('r3 annullato alle 23:50, non riprova mezz’ora dopo', async ({ app }) => {
  const r = await app.evaluate(async ({ powerMonitor }) => {
    powerMonitor.getSystemIdleTime = () => 7200;
    const g = globalThis.__pc;
    const R = globalThis.SN_RIAVVIO_PC_MAIN;
    let gesti = 1;
    R.imposta({ avviso: async () => ({ intatto: gesti-- <= 0, toccato: () => false, chiudi() {} }) });
    const d = new Date(); d.setHours(23, 46, 0, 0);
    g.scarto = d.getTime() - Date.now();
    Object.assign(g, { fermoS: 7200, password: false });
    for (let i = 0; i < 45; i++) { await R.giro(); g.scarto += 60e3; }
    const ora = new Date(Date.now() + g.scarto);
    return { riavvii: g.riavvii, gesti, ora: `${ora.getHours()}:${ora.getMinutes()}` };
  });
  console.log(r);
  expect(r.riavvii).toBe(0);
});

test('r4 aggiornamento non riuscito e un programma che manca: la riga dice tutte e due le cose', async ({ app }) => {
  await app.evaluate(async () => {
    const g = globalThis.__pc;
    Object.assign(g, { finestre: [g.f('Premiere', 12, 'Nozze')], male: 1, rotti: ['Premiere'] });
    const R = globalThis.SN_RIAVVIO_PC_MAIN;
    await R.giro();
    await R.chiedi();
    await R.conferma();
  });
  await expect.poll(() => pc(app, 'riavvii')).toBe(1);
  await dopo(app);
  await expect(carta(casa)).toContainText('non è riuscito');
  console.log(await carta(casa).innerText());
  await expect(carta(casa)).toContainText('Premiere');
});

test('r5 se Windows rifiuta il riavvio, ciò che scrivo dopo si salva ancora', async ({ app }) => {
  await casa.locator('#input').click();
  await casa.keyboard.type('prima');
  await casa.waitForTimeout(1500);
  await app.evaluate(async () => { const g = globalThis.__pc; g.parte = false; g.finestre = [g.f('Excel', 11, 'x')]; const R = globalThis.SN_RIAVVIO_PC_MAIN; await R.chiedi(); await R.conferma(); });
  await expect(carta(casa)).toContainText('Il riavvio non è partito');
  await casa.keyboard.type(' e dopo');
  await casa.waitForTimeout(2500);
  const t = await app.evaluate(({ BrowserWindow }) => JSON.stringify(BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.sessionState().caselle || null));
  expect(t).toContain('prima e dopo');
  expect(await app.evaluate(({ webContents }) => webContents.getAllWebContents().filter((w) => w.isAudioMuted()).length)).toBe(0);
});

test('r7 esplora: cosa torna davvero di un modulo dopo il riavvio', async ({ testServer }) => {
  test.setTimeout(120_000);
  const userData = cartellaTemporanea('filo-riavvio-');
  const lancia = () => electron.launch({ args: [...argomentiScala, '.'], env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
  const url = testServer.html('<title>Modulo</title><form><input type="date" id="d"><select id="s"><option>Scegli<option>Roma</select><button>Invia</button></form><div id="e" contenteditable style="width:400px;height:60px"><p>Ieri.</p></div>');
  const apri = async (a) => { let p; await expect.poll(() => { p = a.windows().find((w) => w.url() === url); return !!p; }, { timeout: 20000 }).toBe(true); await p.waitForLoadState(); await p.waitForTimeout(2500); return p; };
  const leggi = (p) => p.evaluate(() => [d.value, s.value, e.innerText]);
  let a = await lancia();
  try {
    await homeIntera(a);
    await home(a);
    await windowsFinto(a);
    await (await primaFinestra(a)).evaluate((u) => window.filoShell.tabs.open(u), url);
    const p = await apri(a);
    await p.locator('#d').focus(); await p.keyboard.type('02031990');
    await p.locator('#s').focus(); await p.keyboard.press('ArrowDown');
    await p.locator('#e').click(); await p.keyboard.press('ControlOrMeta+End'); await p.keyboard.type(' E una frase nuova.');
    await p.waitForTimeout(2000);
    console.log('prima', await leggi(p));
    await a.evaluate(async () => { const R = globalThis.SN_RIAVVIO_PC_MAIN; await R.chiedi({ conferma: true }); console.log('righe', JSON.stringify(R.vista().righe)); await R.conferma(); });
    await expect.poll(() => pc(a, 'riavvii')).toBe(1);
    process.kill(a.process().pid, 'SIGKILL');
    await chiudiApp(a, { tetto: 1000 });
    a = await lancia();
    console.log('dopo', await leggi(await apri(a)));
  } finally { await chiudiApp(a); }
});

test('r6 due clic in fretta su «Riavvia adesso» e «Chiudi e riavvia»: un riavvio solo', async ({ app }) => {
  await app.evaluate(async () => { const g = globalThis.__pc; g.finestre = [g.f('Excel', 11, '<img src=x onerror=alert(1)> ' + 'A'.repeat(400))]; await globalThis.SN_RIAVVIO_PC_MAIN.giro(); });
  await carta(casa).getByRole('button', { name: 'Riavvia adesso' }).dblclick();
  await casa.waitForTimeout(1500);
  const b = carta(casa).getByRole('button', { name: 'Chiudi e riavvia' });
  console.log('dopo il doppio clic', await carta(casa).innerText(), await pc(app, 'riavvii'));
  expect(await pc(app, 'riavvii'), 'il doppio clic non conferma da solo').toBe(0);
  await b.dblclick();
  await expect.poll(() => pc(app, 'riavvii')).toBe(1);
  await casa.waitForTimeout(1000);
  expect(await pc(app, 'riavvii')).toBe(1);
});
