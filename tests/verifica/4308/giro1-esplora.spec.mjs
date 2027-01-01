import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { davanti, menuDi } from '../../helpers/menuContestuale.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { windowsFinto, pc, giro, carta, dopo } from './finto.mjs';

const S = 'tests/.shots';

test('a Marta: due fogli Excel, uno mai salvato', async ({ app }) => {
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  await app.evaluate(() => {
    const g = globalThis.__pc;
    g.finestre = [g.f('Excel', 11, 'Conti.xlsx - Excel'), { ...g.f('Excel', 11, 'Cartel2 - Excel'), h: 'h12' }, g.f('Gestionale', 13, 'Gestionale Studio')];
    g.recenti = ['C:\\Lavoro\\Conti.xlsx'];
    g.suChiudi = () => { g.finestre = [{ ...g.f('Excel', 11, 'Cartel2 - Excel'), h: 'h12', chiede: true }]; };
  });
  await giro(app);
  await carta(casa).getByRole('button', { name: 'Riavvia adesso' }).click();
  await expect(carta(casa).getByRole('button', { name: 'Chiudi e riavvia' })).toBeVisible();
  console.log('ELENCO', await carta(casa).innerText(), await carta(casa).locator('.dash-carta-voce').evaluateAll((e) => e.map((x) => x.title)));
  await casa.screenshot({ path: `${S}/v-marta.png` });
  await carta(casa).getByRole('button', { name: 'Chiudi e riavvia' }).click();
  await expect(carta(casa)).toContainText('Excel ti chiede se salvare');
  await app.evaluate(() => { const g = globalThis.__pc; g.recenti = ['C:\\Lavoro\\Bilancio.xlsx', ...g.recenti]; g.finestre = []; });
  await expect.poll(() => pc(app, 'riavvii')).toBe(1);
  await dopo(app);
  console.log('RIAPERTI', JSON.stringify(await pc(app, 'riaperti')));
  await expect(carta(casa)).toContainText('riavviato');
  console.log('RIGA', await carta(casa).innerText());
});

test('b elenco vecchio: un programma aperto dopo', async ({ app }) => {
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  await app.evaluate(() => { const g = globalThis.__pc; g.finestre = [g.f('Excel', 11, 'Conti.xlsx - Excel')]; g.recenti = ['C:\\Lavoro\\Conti.xlsx', 'C:\\Lavoro\\Lettera.docx']; });
  await giro(app);
  await carta(casa).getByRole('button', { name: 'Riavvia adesso' }).click();
  await expect(carta(casa).getByRole('button', { name: 'Chiudi e riavvia' })).toBeVisible();
  await app.evaluate(() => { const g = globalThis.__pc; g.finestre = [...g.finestre, g.f('Word', 12, 'Lettera.docx - Word')]; g.scarto += 2 * 3600e3; });
  for (let i = 0; i < 3; i++) await giro(app);
  console.log('ELENCO 2h dopo', await carta(casa).innerText());
  await carta(casa).getByRole('button', { name: 'Chiudi e riavvia' }).click();
  await expect.poll(() => pc(app, 'riavvii')).toBe(1);
  console.log('CHIUSE', JSON.stringify(await pc(app, 'chiuse')));
  await dopo(app);
  console.log('RIAPERTI', JSON.stringify(await pc(app, 'riaperti')));
  await expect(carta(casa)).toContainText('riavviato');
  console.log('RIGA', await carta(casa).innerText());
});

test('c elenco lasciato aperto: il riavvio da solo non parte più', async ({ app }) => {
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  await app.evaluate(() => { const g = globalThis.__pc; g.finestre = [g.f('Excel', 11, 'Conti.xlsx - Excel')]; });
  await giro(app);
  await carta(casa).getByRole('button', { name: 'Riavvia adesso' }).click();
  await expect(carta(casa).getByRole('button', { name: 'Chiudi e riavvia' })).toBeVisible();
  const r = await app.evaluate(async ({ powerMonitor }) => {
    powerMonitor.getSystemIdleTime = () => 7200;
    const g = globalThis.__pc; const R = globalThis.SN_RIAVVIO_PC_MAIN;
    let avvisi = 0;
    R.imposta({ avviso: async () => { avvisi += 1; return { intatto: true, toccato: () => false, chiudi() {} }; } });
    g.finestre = []; g.fermoS = 7200;
    const out = [];
    for (let giorno = 0; giorno < 3; giorno++) { for (let i = 0; i < 6; i++) { await R.giro(); g.scarto += 60e3; } out.push([giorno, g.riavvii, avvisi, R.vista().fase]); g.scarto += 24 * 3600e3; }
    return out;
  });
  console.log('GIORNI', JSON.stringify(r));
  // controprova
  await app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.lascia());
  await giro(app);
  console.log('dopo lascia', await pc(app, 'riavvii'));
});

test('d un programma quieto mai: il PC resta sveglio', async ({ app }) => {
  await homeIntera(app);
  await windowsFinto(app);
  const r = await app.evaluate(async () => {
    const g = globalThis.__pc; const R = globalThis.SN_RIAVVIO_PC_MAIN;
    g.processi = [{ p: 7, e: 'C:\\x\\nuvola.exe', cpu: 0.5 }]; g.fermoS = 3600; g.password = false;
    const out = [];
    for (let h = 0; h < 10; h++) { for (let i = 0; i < 6; i++) { await R.giro(); g.scarto += 600e3; } g.fermoS += 3600; out.push(g.svegli); }
    return [out, g.riavvii];
  });
  console.log('SVEGLIO', JSON.stringify(r));
});

test('e nomi lunghi, HTML, tanti programmi', async ({ app }) => {
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  await app.evaluate(() => {
    const g = globalThis.__pc;
    g.finestre = [g.f('<img src=x onerror=alert(1)>', 1, '<b>ciao</b>'), g.f('Programma con un nome davvero lunghissimo che non finisce mai e va a capo tante volte 2027 Professional', 2, 'x'), g.f('😀 Emoji', 3, 'e'),
      ...Array.from({ length: 14 }, (_, i) => g.f(`Programma${i}`, 20 + i, `Relazione annuale dei conti numero ${i} versione definitiva.docx - Programma${i}`))];
    g.recenti = Array.from({ length: 14 }, (_, i) => `C:\\L\\Relazione annuale dei conti numero ${i} versione definitiva.docx`);
  });
  await giro(app);
  await carta(casa).locator('.dash-carta-stato').hover();
  await casa.waitForTimeout(900);
  await casa.screenshot({ path: `${S}/v-tanti-hover.png` });
  await carta(casa).getByRole('button', { name: 'Riavvia adesso' }).click();
  await expect(carta(casa).getByRole('button', { name: 'Chiudi e riavvia' })).toBeVisible();
  await casa.screenshot({ path: `${S}/v-tanti.png` });
  // «Più tardi» e poi niente fino a domani
  await carta(casa).getByRole('button', { name: 'Lascia stare' }).click();
  await carta(casa).getByRole('button', { name: 'Più tardi' }).click();
  await expect(carta(casa)).toHaveCount(0);
  await giro(app);
  await expect(carta(casa)).toHaveCount(0);
});

test('f ora fissata da Windows', async ({ app }) => {
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  await app.evaluate(() => { const g = globalThis.__pc; g.finestre = [g.f('Excel', 11, 'Conti.xlsx - Excel')]; g.scade = Date.now() + 5 * 3600e3; });
  await giro(app);
  console.log('ORA', await carta(casa).innerText(), await pc(app, 'notifiche'));
  await casa.screenshot({ path: `${S}/v-ora.png` });
  await carta(casa).getByRole('button', { name: 'Più tardi' }).click();
  await app.evaluate(() => { globalThis.__pc.scarto = 4.2 * 3600e3; });
  await giro(app);
  await expect(carta(casa)).toBeVisible();
  console.log('ORA2', await carta(casa).innerText(), await pc(app, 'notifiche'));
});

test('g in chat', async ({ app }) => {
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  await app.evaluate(() => { const g = globalThis.__pc; g.finestre = [g.f('Excel', 11, 'Conti.xlsx - Excel')]; });
  const r = (id, args) => ({ toolCalls: [{ id, name: 'computer', arguments: JSON.stringify({ azione: 'riavvio', ...args }) }] });
  await modelloFinto(app, [r('a', { operazione: 'riavvia' }), { text: 'Premi il pulsante nella carta.' }, r('b', { operazione: 'quando', minuti: 300 }), { text: 'Lo faccio stanotte se chiudi Excel.' }]);
  await chiedi(casa, 'riavvia il PC');
  await expect(casa.locator('#bubbles')).toContainText('Premi il pulsante', { timeout: 15000 });
  await casa.screenshot({ path: `${S}/v-chat1.png` });
  console.log('CHAT1', await carta(casa).innerText());
  await chiedi(casa, 'anzi riavvia stanotte');
  await expect(casa.locator('#bubbles')).toContainText('Lo faccio stanotte', { timeout: 15000 });
  await casa.screenshot({ path: `${S}/v-chat2.png` });
  console.log('CHAT2', await carta(casa).innerText());
  console.log(JSON.stringify((await app.evaluate(() => globalThis.__chatFinta_calls)).map((m) => m.slice(-1)), null, 1).slice(0, 3000));
  const fine = await app.evaluate(async () => {
    const g = globalThis.__pc; const R = globalThis.SN_RIAVVIO_PC_MAIN;
    R.imposta({ avviso: async () => ({ intatto: true, toccato: () => false, chiudi() {} }) });
    g.finestre = []; g.fermoS = 7200; g.scarto = 301 * 60e3;
    for (let i = 0; i < 8; i++) { await R.giro(); g.scarto += 60e3; }
    return [g.riavvii, R.vista()];
  });
  console.log('STANOTTE', JSON.stringify(fine));
});

test('h avviso scuro', async ({ app }) => {
  await homeIntera(app);
  await windowsFinto(app);
  await app.evaluate(async ({ powerMonitor }) => {
    await globalThis.SN_STORAGE.updateSettings({ theme: 'dark' });
    powerMonitor.getSystemIdleTime = () => 7200;
    const g = globalThis.__pc; g.fermoS = 7200; g.password = false;
    const R = globalThis.SN_RIAVVIO_PC_MAIN;
    for (let i = 0; i < 6; i++) { const p = R.giro(); await Promise.race([p, new Promise((r) => setTimeout(r, 400))]); g.scarto += 300e3; }
  });
  let a;
  await expect.poll(() => { a = app.windows().find((w) => w.url().includes('riquadri/riavvio.html')); return !!a; }, { timeout: 15_000 }).toBe(true);
  await a.waitForTimeout(3000);
  await a.screenshot({ path: `${S}/v-avviso-scuro.png` });
  await a.mouse.move(100, 100); await a.mouse.move(200, 200);
  await expect(a.locator('#frase')).toHaveText('Annullato');
  await a.screenshot({ path: `${S}/v-annullato.png` });
});

test('i preferenze', async ({ app, openTab }) => {
  await windowsFinto(app);
  const p = await openTab('filo://preferences/preferences.html#sec-aggiornamenti');
  await p.waitForTimeout(1500);
  console.log('LINUX nascosto', await p.locator('#riavvioPcBlocco').isHidden());
  await p.evaluate(() => { for (const e of document.querySelectorAll('.solo-windows')) e.hidden = false; document.querySelector('#riavvioPcBlocco').scrollIntoView({ block: 'center' }); });
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${S}/v-pref.png` });
  await p.locator('#riavvioMinuti').fill('3'); await p.locator('#riavvioMinuti').blur();
  await p.waitForTimeout(1200);
  console.log('MIN 3 ->', await p.locator('#riavvioMinuti').inputValue(), await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).riavvioPc));
  await p.locator('#riavvioMinuti').fill('60'); await p.locator('#riavvioMinuti').blur();
  await p.locator('#riavvioSoloAvviso').check();
  await p.locator('#riavvioAcceso').uncheck();
  await p.waitForTimeout(1200);
  console.log('->', await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).riavvioPc), await p.locator('#riavvioMinuti').isDisabled());
  await p.locator('#riavvioAcceso').click({ button: 'right' });
  await p.waitForTimeout(600);
  await p.screenshot({ path: `${S}/v-pref-menu.png` });
  console.log('MENU', await menuDi(p).principale.innerText().catch((e) => e.message));
});

test('l Piero: capitolo appena scritto e riga a metà nella home', async () => {
  test.setTimeout(150000);
  const userData = cartellaTemporanea('filo-riavvio-');
  const lancia = () => electron.launch({ args: [...argomentiScala, '.'], env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
  let app = await lancia();
  try {
    let casa = await home(app);
    await homeIntera(app);
    await windowsFinto(app);
    await casa.locator('#input').click();
    await casa.keyboard.type('domani ricordami di');
    const shell = await primaFinestra(app);
    await shell.evaluate((u) => window.filoShell.tabs.open(u), 'filo://editor/editor.html');
    let ed;
    await expect.poll(() => { ed = app.windows().find((w) => w.url().startsWith('filo://editor')); return !!ed; }, { timeout: 15000 }).toBe(true);
    await ed.waitForSelector('#doc');
    await ed.waitForTimeout(1500);
    await ed.click('#doc');
    await ed.keyboard.type('Capitolo primo. Nacqui a Cuneo.');
    const r = await app.evaluate(async ({ powerMonitor }) => {
      powerMonitor.getSystemIdleTime = () => 7200;
      const g = globalThis.__pc; const R = globalThis.SN_RIAVVIO_PC_MAIN;
      R.imposta({ avviso: async () => ({ intatto: true, toccato: () => false, chiudi() {} }) });
      g.fermoS = 7200; g.password = false;
      const m = [];
      for (let i = 0; i < 6 && !g.riavvii; i++) { await R.giro(); m.push(R.vista().perche); g.scarto += 60e3; }
      return [g.riavvii, m];
    });
    console.log('PIERO', JSON.stringify(r));
    process.kill(app.process().pid, 'SIGKILL');
    await chiudiApp(app, { tetto: 1000 });
    app = await lancia();
    casa = await home(app);
    console.log('INPUT', JSON.stringify(await casa.locator('#input').inputValue()));
    await expect.poll(() => { ed = app.windows().find((w) => w.url().startsWith('filo://editor')); return !!ed; }, { timeout: 15000 }).toBe(true);
    await ed.waitForSelector('#doc');
    await ed.waitForTimeout(2000);
    console.log('DOC', await ed.locator('#doc').innerText());
    console.log('INPUT dopo', JSON.stringify(await casa.locator('#input').inputValue()));
  } finally { await chiudiApp(app); }
});
