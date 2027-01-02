// Esplorazione del giro 2 (usa e getta).
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { xlsx } from '../../helpers/fogliFinti.mjs';
import { copyFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const FOTO = 'tests/fixtures/marchi/foto-astronauta.jpg';
const CHI = { jpg: 'foto', jpeg: 'foto', png: 'foto', gif: 'foto', html: 'web', htm: 'web', pdf: 'filo', mp3: 'foto', mp4: 'foto', zip: 'foto', txt: 'foto', js: 'foto', xlsx: 'foto', docx: 'foto' };
const sistema = (app, piattaforma, chi = CHI) => app.evaluate(({ shell }, { piattaforma: p, chi: c }) => {
  const rq = process.mainModule.require;
  const { prova } = rq(rq('node:path').join(process.cwd(), 'src/main/services/doppioClic.js'));
  const filo = { win32: 'Filo.Pagina', darwin: 'ai.filo.desktop', linux: 'filo-apri.desktop' }[p];
  const NOMI = { filo: { chi: filo, nome: 'Filo' }, foto: { chi: 'eog.desktop', nome: 'Visore' }, web: { chi: 'firefox.desktop', nome: 'Firefox' } };
  prova.piattaforma = p;
  prova.programmi = Object.fromEntries(Object.entries(c).map(([e, x]) => [e, NOMI[x]]));
  prova.fatti.length = 0;
  globalThis.__aperti = [];
  shell.openExternal = async (u) => { globalThis.__aperti.push(u); };
}, { piattaforma, chi });
const fatti = (app) => app.evaluate(() => {
  const rq = process.mainModule.require;
  return rq(rq('node:path').join(process.cwd(), 'src/main/services/doppioClic.js')).prova.fatti;
});
const avvisi = async (app) => {
  const out = [];
  for (const w of app.windows()) {
    const l = w.locator('.sn-toast, .shell-notif.show');
    for (let i = 0; i < await l.count().catch(() => 0); i += 1) if (await l.nth(i).isVisible().catch(() => false)) out.push(await l.nth(i).innerText());
  }
  return out;
};
const schede = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((x) => x._filoTabs).flatMap((w) => w._filoTabs.tabs.map((t) => { try { return t.view.webContents.getURL(); } catch (_) { return t.url; } })));
const scatta = async (app, nome) => {
  let i = 0;
  for (const w of app.windows()) { i += 1; await w.screenshot({ path: `tests/.shots/v4487-${nome}-${i}.png` }).catch(() => {}); }
};

test('ogni formato dal sistema', async ({ app }) => {
  test.setTimeout(240_000);
  await home(app);
  const dir = cartellaTemporanea('filo-v4487-');
  const fa = (n, f) => { const p = join(dir, n); f(p); return p; };
  const conv = (n) => fa(n, (p) => execFileSync('convert', [FOTO, '-resize', '400x', p]));
  const ff = (n, ...a) => fa(n, (p) => execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=duration=1:size=160x120:rate=10', ...a, '-y', p]));
  const tutti = [
    fa('nipote.JPG', (p) => copyFileSync(FOTO, p)), conv('a.png'), conv('b.gif'), conv('c.webp'), conv('d.bmp'), conv('e.ico.png'),
    fa('scaricata.jfif', (p) => copyFileSync(FOTO, p)),
    fa('senza nome è così & %20 #1.jpg', (p) => copyFileSync(FOTO, p)),
    fa('log.log', (p) => writeFileSync(p, 'riga uno\nriga due\n')),
    fa('note.md', (p) => writeFileSync(p, '# titolo\n')), fa('dati.json', (p) => writeFileSync(p, '{"a":1}')),
    fa('vuoto.txt', (p) => writeFileSync(p, '')),
    fa('conti.csv', (p) => writeFileSync(p, 'a;b\n1;2\n')), fa('conti.xlsx', (p) => writeFileSync(p, xlsx([{ nome: 'A', righe: [['Voce', 'Euro'], ['Tetto', 1200]] }]))),
    ff('video.ts', '-f', 'mpegts'), ff('camera.m2ts', '-f', 'mpegts'), ff('camera.mts', '-f', 'mpegts'), ff('clip.mp4'),
    fa('codice.ts', (p) => writeFileSync(p, 'const a: number = 1;\n')), fa('x.svg', (p) => writeFileSync(p, '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><circle r="20" cx="25" cy="25"/></svg>')),
    fa('plist.plist', (p) => writeFileSync(p, '<?xml version="1.0"?><plist/>')),
    fa('run.bat', (p) => writeFileSync(p, 'echo ciao\n')),
  ];
  for (const f of tutti) {
    const prima = await schede(app);
    await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, f);
    await new Promise((r) => setTimeout(r, 1800));
    const dopo = (await schede(app)).slice(prima.length);
    console.log(f.replace(dir, ''), '→', JSON.stringify(dopo).slice(0, 200), JSON.stringify(await avvisi(app)));
  }
  await scatta(app, 'formati');
});

test('preferenze: menu, hover, tema scuro, largo e stretto', async ({ app, openTab }) => {
  await sistema(app, 'linux', { jpg: 'foto', jpeg: 'foto', png: 'filo', gif: 'web', pdf: 'filo', mp3: 'foto', html: 'web', js: 'foto', txt: 'filo' });
  const t0 = Date.now();
  const prefs = await openTab('filo://preferences/preferences.html#sec-doppio-clic');
  await expect(prefs.locator('.dc-riga[data-tipo="foto"] .dc-chi')).not.toBeEmpty();
  console.log('ms righe', Date.now() - t0);
  await prefs.locator('.dc-riga[data-tipo="foto"]').click({ button: 'right' });
  await new Promise((r) => setTimeout(r, 700));
  await prefs.screenshot({ path: 'tests/.shots/v4487-menu-foto.png' });
  await prefs.keyboard.press('Escape');
  await prefs.locator('.dc-riga[data-tipo="testi"]').click({ button: 'right' });
  await new Promise((r) => setTimeout(r, 700));
  await prefs.screenshot({ path: 'tests/.shots/v4487-menu-testi.png' });
  await prefs.keyboard.press('Escape');
  console.log('title foto', await prefs.locator('.dc-riga[data-tipo="foto"]').getAttribute('title'));
  console.log('title testi', await prefs.locator('.dc-riga[data-tipo="testi"]').getAttribute('title'));
  // Invio da tastiera su una riga.
  await prefs.locator('.dc-riga[data-tipo="audio"]').focus();
  await prefs.keyboard.press('Enter');
  await new Promise((r) => setTimeout(r, 600));
  console.log('tastiera', JSON.stringify(await fatti(app)), await avvisi(app));
  // Doppio clic svelto sulla riga.
  await sistema(app, 'linux');
  await prefs.locator('.dc-riga[data-tipo="foto"]').dblclick();
  await new Promise((r) => setTimeout(r, 800));
  console.log('doppio clic', JSON.stringify(await fatti(app)), await avvisi(app));
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
  await new Promise((r) => setTimeout(r, 800));
  await prefs.evaluate(() => document.getElementById('sec-doppio-clic').scrollIntoView());
  await prefs.screenshot({ path: 'tests/.shots/v4487-scuro.png' });
  await sistema(app, 'darwin', {});
  await app.evaluate(() => { const rq = process.mainModule.require; rq(rq('node:path').join(process.cwd(), 'src/main/services/doppioClic.js')).prova.programmi = null; });
  await prefs.reload();
  await new Promise((r) => setTimeout(r, 1200));
  console.log('sistema muto', await prefs.locator('.dc-riga').allInnerTexts());
  await prefs.locator('.dc-riga[data-tipo="foto"]').click();
  await new Promise((r) => setTimeout(r, 800));
  console.log('clic col sistema muto', await avvisi(app));
});

const lascia = async (pagina, sel, file) => {
  const s = await pagina.context().newCDPSession(pagina);
  const box = await pagina.locator(sel).first().boundingBox();
  for (const type of ['dragEnter', 'dragOver', 'drop']) {
    await s.send('Input.dispatchDragEvent', { type, x: box.x + 20, y: box.y + 10, data: { items: [], files: [].concat(file), dragOperationsMask: 1 } });
  }
};
const vuoto = (app) => app.evaluate(async () => { const rq = process.mainModule.require; const st = rq(rq('node:path').join(process.cwd(), 'src/main/shim/storage.js')); const k = rq(rq('node:path').join(process.cwd(), 'src/main/services/doppioClic.js')).CHIAVE; await st.set({ [k]: {} }); });

test('proposta: dove e quando', async ({ app, shell }) => {
  test.setTimeout(200_000);
  await sistema(app, 'linux');
  const page = await home(app);
  const dir = cartellaTemporanea('filo-v4487-');
  const jpg = join(dir, 'nipote.jpg'); copyFileSync(FOTO, jpg);
  const txt = join(dir, 'a.txt'); writeFileSync(txt, 'x');
  const xl = join(dir, 'a.xlsx'); writeFileSync(xl, xlsx([{ nome: 'A', righe: [['a', 1]] }]));
  await lascia(page, '#input', txt);
  await lascia(shell, '.tab', xl);
  await new Promise((r) => setTimeout(r, 2000));
  console.log('testo e foglio', await avvisi(app));
  await lascia(shell, '.tab', [jpg, txt]);
  await new Promise((r) => setTimeout(r, 2500));
  console.log('foto sulla fila', await avvisi(app), await schede(app));
  await scatta(app, 'proposta-linux');
  for (const w of app.windows()) {
    const b = w.locator('.sn-toast, .shell-notif.show', { hasText: 'Vuoi aprire' }).getByRole('button', { name: 'Sì, sempre' });
    if (await b.count()) { await b.first().click(); break; }
  }
  await new Promise((r) => setTimeout(r, 1200));
  console.log('dopo il sì', await avvisi(app), JSON.stringify(await fatti(app)));
  await vuoto(app);
  await sistema(app, 'linux');
  const p2 = await home(app);
  await lascia(p2, '#input', jpg);
  await new Promise((r) => setTimeout(r, 2000));
  console.log('foto sulla home', await avvisi(app), await schede(app));
  await scatta(app, 'proposta-home');
});

test('percorso scritto in chat', async ({ app }) => {
  await sistema(app, 'linux');
  const page = await home(app);
  const dir = cartellaTemporanea('filo-v4487-');
  const jpg = join(dir, 'nipote.jpg'); copyFileSync(FOTO, jpg);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'p1', name: 'NAVIGA', arguments: JSON.stringify({ url: jpg }) }] },
    { text: 'Aperta.' },
  ]);
  await chiedi(page, `apri ${jpg}`);
  await new Promise((r) => setTimeout(r, 4000));
  console.log('percorso in chat', await avvisi(app), await schede(app));
  await ripristina(app);
});

test('chat: rimetti, stato, più insieme, Windows', async ({ app }) => {
  const page = await home(app);
  const dire = async (p, args) => {
    await sistema(app, p);
    await modelloFinto(app, [{ toolCalls: [{ id: 'p1', name: 'PROGRAMMA_PREDEFINITO', arguments: JSON.stringify(args) }] }, { text: 'Ok.' }]);
    await chiedi(page, 'fai');
    await new Promise((r) => setTimeout(r, 1800));
    const g = await chiamateAlModello(app);
    const ult = (g[1] || []).filter((m) => m.role === 'tool').pop();
    console.log(p, JSON.stringify(args), '→', JSON.stringify(ult && ult.content), JSON.stringify(await fatti(app)).slice(0, 300), JSON.stringify(await app.evaluate(() => globalThis.__aperti)));
    await ripristina(app);
  };
  await dire('linux', { operazione: 'stato' });
  await dire('linux', { operazione: 'scegli', famiglie: ['foto', 'pdf', 'video'] });
  await dire('linux', { operazione: 'rimetti', famiglie: ['pdf'] });
  await dire('linux', { operazione: 'scegli' });
  await dire('linux', { operazione: 'scegli', famiglie: ['boh', 'archivi'] });
  await dire('win32', { operazione: 'scegli', famiglie: ['foto', 'video', 'testi'] });
  await dire('win32', { operazione: 'rimetti', famiglie: ['pdf'] });
  await dire('win32', { operazione: 'scegli', famiglie: ['testi'], tipi: ['txt'] });
  await dire('win32', { operazione: 'rimetti', famiglie: ['testi'] });
  const p = page.locator('.dash-activity-head');
  for (let i = 0; i < await p.count(); i += 1) await p.nth(i).click().catch(() => {});
  console.log(await page.locator('.dash-activity-row').allInnerTexts());
  await page.screenshot({ path: 'tests/.shots/v4487-chat.png', fullPage: true });
});
