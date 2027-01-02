// Esplorazione del giro 2 (usa e getta): Linux vero e immagini dello schermo.
import { test, expect, aspettaFinestra, chiudiApp, argomentiScala } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { casa, avvia, registra, doppioClic } from '../../helpers/casaLinux.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { copyFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const FOTO = 'tests/fixtures/marchi/foto-astronauta.jpg';
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
const schermo = (n) => { try { execFileSync('import', ['-window', 'root', `tests/.shots/v4487-${n}.png`]); } catch (e) { console.log('schermo', e.message); } };
const sistema = (app, piattaforma, chi) => app.evaluate(({ shell }, { piattaforma: p, chi: c }) => {
  const rq = process.mainModule.require;
  const { prova } = rq(rq('node:path').join(process.cwd(), 'src/main/services/doppioClic.js'));
  const filo = { win32: 'Filo.Pagina', darwin: 'ai.filo.desktop', linux: 'filo-apri.desktop' }[p];
  const NOMI = { filo: { chi: filo, nome: 'Filo' }, foto: { chi: 'eog.desktop', nome: 'Visore' }, web: { chi: 'firefox.desktop', nome: 'Firefox' } };
  prova.piattaforma = p;
  prova.programmi = Object.fromEntries(Object.entries(c).map(([e, x]) => [e, NOMI[x]]));
  shell.openExternal = async () => {};
}, { piattaforma, chi });

test('Linux vero: i md a parole, il codice, lo stato', async () => {
  test.setTimeout(240_000);
  const c = casa();
  // Il codice ha un editor suo, come da Noor.
  writeFileSync(join(c.dir, 'sys', 'applications', 'code.desktop'), `[Desktop Entry]\nType=Application\nName=VS Code\nExec="${join(c.dir, 'gedit')}" %F\nMimeType=text/x-python;text/javascript;application/json;text/markdown;text/x-csrc;\n`);
  execFileSync('update-desktop-database', [join(c.dir, 'sys', 'applications')]);
  const app = await avvia(c);
  const M = ['text/markdown', 'text/x-python', 'text/javascript', 'application/json', 'text/plain', 'image/jpeg'];
  const di = () => Object.fromEntries(M.map((m) => [m, c.predefinito(m)]));
  try {
    await registra(app);
    console.log('prima', di());
    let t = Date.now();
    const s = await doppioClic(app, 'stato');
    console.log('ms stato', Date.now() - t, JSON.stringify(s).slice(0, 900));
    console.log('apri i md', await doppioClic(app, 'daParole', ['testi'], 'scegli', ['md']), di());
    console.log('rimetti i md', await doppioClic(app, 'daParole', ['testi'], 'rimetti', ['md']), di());
    console.log('rimetti testi', await doppioClic(app, 'daParole', ['testi'], 'rimetti'), di());
    t = Date.now();
    console.log('foto', await doppioClic(app, 'daParole', ['foto'], 'scegli'), di(), Date.now() - t, 'ms');
    console.log('foto rimetti', await doppioClic(app, 'daParole', ['foto'], 'rimetti'), di());
    console.log('foto rimetti due', await doppioClic(app, 'daParole', ['foto'], 'rimetti'), di());
    console.log('fogli', await doppioClic(app, 'daParole', ['fogli'], 'scegli'), c.predefinito('text/csv'));
    console.log('testi csv rimetti', await doppioClic(app, 'daParole', ['testi'], 'rimetti', ['csv']), c.predefinito('text/csv'));
  } finally { await chiudiApp(app); }
});

test('Filo spento: due foto dal doppio clic', async () => {
  const dir = cartellaTemporanea('filo-v4487-');
  const a = join(dir, 'uno.jpg'); const b = join(dir, 'due più.jpg');
  copyFileSync(FOTO, a); copyFileSync(FOTO, b);
  const app = await electron.launch({ args: [...argomentiScala, '.', a, b], cwd: process.cwd(), env: { ...process.env, FILO_USER_DATA: join(dir, 'dati'), FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' } });
  try {
    await aspettaFinestra(app, (w) => w.url().startsWith('filo://foto/'), 'foto');
    await attendi(2500);
    console.log(app.windows().map((w) => w.url()).filter((u) => /foto\.html/.test(u)));
    schermo('spento');
  } finally { await chiudiApp(app); }
});

test('schermo: proposta sopra la foto, menu, scuro', async ({ app, shell, openTab }) => {
  const CHI = { jpg: 'foto', png: 'foto', pdf: 'filo', html: 'web', js: 'foto', mp3: 'foto' };
  await sistema(app, 'win32', CHI);
  await home(app);
  const dir = cartellaTemporanea('filo-v4487-');
  const jpg = join(dir, 'nipote.jpg'); copyFileSync(FOTO, jpg);
  const s = await shell.context().newCDPSession(shell);
  const box = await shell.locator('.tab').first().boundingBox();
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: box.x + 20, y: box.y + 10, data: { items: [], files: [jpg], dragOperationsMask: 1 } });
  await attendi(2500);
  schermo('proposta');
  const prefs = await openTab('filo://preferences/preferences.html#sec-doppio-clic');
  await attendi(1500);
  await prefs.locator('.dc-riga[data-tipo="foto"]').click({ button: 'right' });
  await attendi(900);
  schermo('menu-foto');
  await prefs.keyboard.press('Escape');
  await prefs.locator('.dc-riga[data-tipo="testi"]').click({ button: 'right' });
  await attendi(900);
  schermo('menu-testi');
  await prefs.keyboard.press('Escape');
  await prefs.emulateMedia({ colorScheme: 'dark' });
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }); });
  await attendi(1000);
  await prefs.locator('.dc-riga[data-tipo="testi"]').click();
  await attendi(1200);
  schermo('scuro');
  const cerca = prefs.locator('input[type="search"], #cerca, [role="searchbox"]');
  console.log('cerca', await cerca.count());
  for (const q of ['predefinito', 'doppio clic', 'apri con', 'file di codice', 'foto']) {
    if (!(await cerca.count())) break;
    await cerca.first().fill(q); await attendi(600);
    console.log(q, '→', (await prefs.locator('h2:visible').allInnerTexts()).slice(0, 12), (await prefs.locator('.dc-riga:visible').count()));
  }
  schermo('cerca');
});
