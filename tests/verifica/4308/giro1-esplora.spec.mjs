import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { davanti, menuDi } from '../../helpers/menuContestuale.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { windowsFinto, pc, giro, carta, dopo } from './finto.mjs';

const S = 'tests/.shots';
const fermo = (app) => app.evaluate(async ({ powerMonitor }) => {
  powerMonitor.getSystemIdleTime = () => 7200;
  const g = globalThis.__pc; const R = globalThis.SN_RIAVVIO_PC_MAIN;
  R.imposta({ avviso: async () => ({ intatto: true, toccato: () => false, chiudi() {} }) });
  g.fermoS = 7200; g.password = false;
  let m = '';
  for (let i = 0; i < 7 && !g.riavvii; i++) { await R.giro(); m = R.vista().perche; g.scarto += 60e3; }
  return [g.riavvii, g.riavvii ? '' : m, globalThis.SN_FILO_MEMORY ? 1 : 0];
});
const sporche = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs).flatMap((w) => w._filoTabs.tabs.map((t) => [t.url, !!t.formDirty, [...(t._moduli || [])], !!t._bozza])));

const lanciata = () => {
  const userData = cartellaTemporanea('filo-riavvio-');
  return () => electron.launch({ args: [...argomentiScala, '.'], env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
};
async function editor(app) {
  await (await primaFinestra(app)).evaluate((u) => window.filoShell.tabs.open(u), 'filo://editor/editor.html');
  return trovaEditor(app);
}
async function trovaEditor(app) {
  let ed;
  await expect.poll(() => { ed = app.windows().find((w) => w.url().startsWith('filo://editor')); return !!ed; }, { timeout: 15000 }).toBe(true);
  await ed.waitForSelector('#doc');
  await ed.waitForTimeout(1500);
  return ed;
}
async function ammazza(app) { process.kill(app.process().pid, 'SIGKILL'); await chiudiApp(app, { tetto: 1000 }); }

test('solo home', async () => {
  test.setTimeout(150000);
  const lancia = lanciata();
  let app = await lancia();
  try {
    await homeIntera(app);
    let casa = await home(app);
    await windowsFinto(app);
    await casa.locator('#input').click();
    await casa.keyboard.type('domani ricordami di');
    await casa.waitForTimeout(3000);
    console.log('HOME', JSON.stringify(await sporche(app)), JSON.stringify(await fermo(app)));
    await ammazza(app);
    app = await lancia();
    casa = await home(app);
    await casa.waitForTimeout(1500);
    console.log('HOME INPUT dopo', JSON.stringify(await casa.locator('#input').inputValue()));
  } finally { await chiudiApp(app); }
});

test('solo editor', async () => {
  test.setTimeout(150000);
  const lancia = lanciata();
  let app = await lancia();
  try {
    await homeIntera(app);
    await home(app);
    await windowsFinto(app);
    let ed = await editor(app);
    await ed.click('#doc');
    await ed.keyboard.type('Capitolo primo. Nacqui a Cuneo.');
    await ed.waitForTimeout(3000);
    console.log('EDITOR', await ed.locator('.ed-save-state').innerText().catch(() => '-'), JSON.stringify(await sporche(app)), JSON.stringify(await fermo(app)));
    // Il sì dell'utente: cosa dice l'elenco
    const r = await app.evaluate(async () => { const g = globalThis.__pc; if (g.riavvii) return 'gia'; const R = globalThis.SN_RIAVVIO_PC_MAIN; g.fermoS = 5; await R.chiedi(); const v = R.vista(); await R.conferma(); return v; });
    console.log('ELENCO EDITOR', JSON.stringify(r));
    await expect.poll(() => pc(app, 'riavvii')).toBe(1);
    await ammazza(app);
    app = await lancia();
    await home(app).catch(() => {});
    ed = await trovaEditor(app);
    console.log('EDITOR dopo', JSON.stringify(await ed.locator('#doc').innerText()));
    await windowsFinto(app);
    console.log('EDITOR riaperto senza toccarlo', JSON.stringify(await sporche(app)), JSON.stringify(await fermo(app)));
  } finally { await chiudiApp(app); }
});

test('chat stanotte da sola', async ({ app }) => {
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  await app.evaluate(() => { const g = globalThis.__pc; g.finestre = [g.f('Excel', 11, 'Conti.xlsx - Excel')]; });
  const r = (id, args) => ({ toolCalls: [{ id, name: 'computer', arguments: JSON.stringify({ azione: 'riavvio', ...args }) }] });
  await modelloFinto(app, [r('b', { operazione: 'quando', minuti: 300 }), { text: 'Lo faccio stanotte se chiudi Excel.' }, r('c', { operazione: 'perche' }), { text: 'Perché Excel è aperto.' }]);
  await chiedi(casa, 'riavvia stanotte');
  await expect(casa.locator('#bubbles')).toContainText('Lo faccio stanotte', { timeout: 15000 });
  await chiedi(casa, 'perché non hai riavviato?');
  await expect(casa.locator('#bubbles')).toContainText('Perché Excel', { timeout: 15000 });
  const m = await app.evaluate(() => globalThis.__chatFinta_calls);
  for (const x of m) console.log('ULTIMO', JSON.stringify(x[x.length - 1]).slice(0, 900));
  const fine = await app.evaluate(async ({ powerMonitor }) => {
    powerMonitor.getSystemIdleTime = () => 7200;
    const g = globalThis.__pc; const R = globalThis.SN_RIAVVIO_PC_MAIN;
    R.imposta({ avviso: async () => ({ intatto: true, toccato: () => false, chiudi() {} }) });
    g.finestre = []; g.fermoS = 7200; g.password = false;
    const out = [];
    for (let i = 0; i < 8; i++) { await R.giro(); g.scarto += 60e3; }
    out.push(g.riavvii); g.scarto = 301 * 60e3;
    for (let i = 0; i < 8; i++) { await R.giro(); g.scarto += 60e3; }
    out.push(g.riavvii);
    return [out, R.vista()];
  });
  console.log('STANOTTE', JSON.stringify(fine));
});

test('continua dopo una sosta', async ({ app }) => {
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  await app.evaluate(() => {
    const g = globalThis.__pc; g.finestre = [g.f('Excel', 11, 'Conti.xlsx - Excel')]; g.recenti = ['C:\\L\\Conti.xlsx', 'C:\\L\\Lettera.docx'];
    let n = 0; g.suChiudi = () => { n += 1; if (n > 1) { g.finestre = []; return; } g.finestre = [{ ...g.finestre[0], chiede: true }]; setTimeout(() => { g.finestre = [{ ...g.finestre[0], chiede: false }]; }, 600); };
  });
  await giro(app);
  await carta(casa).getByRole('button', { name: 'Riavvia adesso' }).click();
  await carta(casa).getByRole('button', { name: 'Chiudi e riavvia' }).click();
  await expect(carta(casa)).toContainText('è rimasto aperto', { timeout: 15000 });
  await casa.screenshot({ path: `${S}/v-ferma.png` });
  await app.evaluate(() => { const g = globalThis.__pc; g.finestre = [...g.finestre, g.f('Word', 12, 'Lettera.docx - Word')]; });
  await carta(casa).getByRole('button', { name: 'Continua' }).click();
  await expect.poll(() => pc(app, 'riavvii')).toBe(1);
  console.log('CONTINUA CHIUSE', JSON.stringify(await pc(app, 'chiuse')));
  await dopo(app);
  console.log('CONTINUA RIAPERTI', JSON.stringify(await pc(app, 'riaperti')));
  // trascinare la riga, menu
  const riga = carta(casa);
  await expect(riga).toContainText('riavviato');
  await riga.click({ button: 'right', position: { x: 10, y: 10 } });
  console.log('MENU RIGA', JSON.stringify(await menuDi(casa).vociScritte()));
});
