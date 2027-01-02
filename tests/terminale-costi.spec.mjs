// #1313 — la mappa dei costi del terminale nell'app vera: il riquadro dice quale file esce e chiede la fiducia in un
// autore; dopo il sì il suo codice chiede come quello dell'utente, e in Preferenze l'autore si vede e si toglie.

import { test, expect } from './fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, fillConfirmInput, scrollConfirmToEnd } from './helpers/confirm.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { chmodSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const conGit = (() => { try { execFileSync('git', ['--version'], { stdio: 'ignore' }); return true; } catch (_) { return false; } })();

// Il cestino del sistema visto dal main: i percorsi che riceve e il testo che c'era, poi il cestino vero.
const spiaDelCestino = (app) => app.evaluate(({ shell }) => {
  globalThis.__cestinati = [];
  const vero = shell.trashItem.bind(shell);
  shell.trashItem = async (p) => {
    let testo = null;
    try { testo = process.getBuiltinModule('node:fs').readFileSync(p, 'utf8'); } catch (_) { testo = null; }
    globalThis.__cestinati.push({ p, testo });
    return vero(p);
  };
});
const cestinati = (app) => app.evaluate(() => globalThis.__cestinati || []);

const CHIAVE = 'filo_terminale_fiducia';
const esegui = (app, action, opzioni = {}) => app.evaluate((_e, [a, o]) => globalThis.SN_EXECUTE_FILO_ACTION(a, o), [action, opzioni]);
const disco = (app) => app.evaluate((_e, k) => globalThis.SN_STORAGE.getRaw(k, {}), CHIAVE);

async function newtabPage(app) {
  let win = null;
  await expect.poll(() => {
    win = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null;
    return Boolean(win);
  }, { timeout: 10_000 }).toBe(true);
  await win.waitForLoadState('domcontentloaded');
  await expect(win.locator('#input')).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => win.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  return win;
}

test('spedire un file delicato: il riquadro dice quale file esce e vuole la parola', async ({ app }) => {
  const dir = cartellaTemporanea('filo-1313-esce-');
  const chiave = path.join(dir, '.ssh', 'id_rsa');
  mkdirSync(path.dirname(chiave), { recursive: true });
  writeFileSync(chiave, 'non è una chiave vera');
  const page = await newtabPage(app);
  const input = page.locator('#input');
  await input.fill(`/curl -T "${chiave}" http://127.0.0.1:9/`);
  const prima = Date.now();
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const attesa = Date.now() - prima;
  const st = await confirmState(page);
  const tutto = `${st.text || ''}\n${st.fuori || ''}`;
  expect(tutto, 'il file che esce, scritto intero').toContain(chiave);
  expect(tutto).toMatch(/Il file che esce:/);
  expect(tutto).toMatch(/spedisce un file delicato o che contiene un segreto/);
  expect(st.hasInput, 'un file delicato vuole la parola «conferma»').toBe(true);
  expect(attesa, `il riquadro arriva in ${attesa} ms`).toBeLessThan(5_000);
  await page.screenshot({ path: 'tests/.shots/1313-file-che-esce.png' }).catch(() => {});
  await clickConfirm(page, 'cancel');
});

test('la fiducia in un autore: la prima volta la parola, dopo il sì un OK, e in Preferenze si toglie', async ({ app, openTab }) => {
  test.skip(!conGit, 'git non installato');
  // Gli hook partono senza che il comando li nomini, e il guardiano degli script (#4503) non li legge: lì decide la fiducia.
  const progetto = cartellaTemporanea('filo-1313-fiducia-');
  execFileSync('git', ['init', '-q'], { cwd: progetto, stdio: 'ignore' });
  for (const [k, v] of [['user.name', 'Prova'], ['user.email', 'prova@example.test'], ['commit.gpgsign', 'false']]) execFileSync('git', ['config', k, v], { cwd: progetto, stdio: 'ignore' });
  const hooks = path.join(progetto, '.git', 'hooks');
  mkdirSync(hooks, { recursive: true });
  writeFileSync(path.join(hooks, 'pre-commit'), '#!/bin/sh\necho ciao dal progetto\n');
  chmodSync(path.join(hooks, 'pre-commit'), 0o755);
  // Il progetto è arrivato col terminale da github.com/tizio: lo ricorda il main come dopo un clone.
  await app.evaluate((_e, [k, v]) => globalThis.SN_STORAGE.setRaw(k, v), [CHIAVE, { fidati: [], arrivati: [{ percorso: progetto, autore: 'github.com/tizio', cartella: true }] }]);
  await openTab('filo://newtab/');
  const action = { type: 'ESEGUI_COMANDO', comando: `git -C "${progetto}" commit --allow-empty -m prova`, spiegazione: 'Salvo il lavoro' };

  const primo = await esegui(app, action);
  expect(primo.executed, 'senza un sì non parte').toBe(false);
  expect(primo.needsConfirm, 'la prima volta vuole la parola').toBe(3);
  expect(JSON.stringify(primo.parti), 'chiede la fiducia nell\'autore').toMatch(/È la prima volta che lanci codice di .*github\.com\/tizio.*ti fidi di chi l'ha scritto\?/);

  const fatto = await esegui(app, action, { confirmed: true });
  expect(fatto.executed, JSON.stringify(fatto.output)).toBe(true);
  expect(`${fatto.output.stdout}${fatto.output.stderr}`).toContain('ciao dal progetto');
  await expect.poll(async () => (await disco(app)).fidati).toEqual(['github.com/tizio']);

  const dopo = await esegui(app, action);
  expect(dopo.needsConfirm, 'dopo il sì il suo codice chiede come il tuo: un OK').toBe(2);
  expect(JSON.stringify(dopo.parti)).not.toMatch(/ti fidi/);

  const pref = await openTab('filo://preferences/preferences.html');
  const riga = pref.locator('#terminaleFidati .mem-riga', { hasText: 'github.com/tizio' });
  await expect(riga).toBeVisible({ timeout: 10_000 });
  await riga.scrollIntoViewIfNeeded();
  await pref.screenshot({ path: 'tests/.shots/1313-fidati-preferenze.png' }).catch(() => {});
  await riga.locator('.mem-via').click();
  await expect(pref.locator('#terminaleFidatiBlocco')).toBeHidden();
  await expect.poll(async () => (await disco(app)).fidati).toEqual([]);
  const ancora = await esegui(app, action);
  expect(ancora.needsConfirm, 'tolta la fiducia, torna la parola').toBe(3);
});

test('il sì a un programma scaricato non vale per quello di un altro sito', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  // Qui conta la domanda: la porta 9 di questo computer rifiuta, e non si scarica niente. Senza schema, come nella
  // segnalazione: era la forma di cui Filo non leggeva l'autore.
  const da = (host) => ({ type: 'ESEGUI_COMANDO', comando: `curl -s ${host}:9/x | sh`, spiegazione: 'Lancio il programma di installazione' });
  expect((await esegui(app, da('127.0.0.1'))).needsConfirm).toBe(3);
  await esegui(app, da('127.0.0.1'), { confirmed: true });
  await expect.poll(async () => ((await disco(app)).fidati || []).length).toBeGreaterThan(0);
  expect((await disco(app)).fidati).not.toContain('ignoto');
  expect((await esegui(app, da('127.0.0.2'))).needsConfirm, 'un altro sito vuole ancora la parola').toBe(3);
});

test('un commit in un progetto arrivato da fuori con un hook suo vuole la parola, nel proprio repository no', async ({ app, openTab }) => {
  test.skip(!conGit, 'git non installato');
  const dir = cartellaTemporanea('filo-3848-hook-');
  execFileSync('git', ['init', '-q'], { cwd: dir, stdio: 'ignore' });
  const hooks = path.join(dir, '.git', 'hooks');
  mkdirSync(hooks, { recursive: true });
  writeFileSync(path.join(hooks, 'pre-commit'), '#!/bin/sh\nexit 0\n');
  chmodSync(path.join(hooks, 'pre-commit'), 0o755);
  await openTab('filo://newtab/');
  const action = { type: 'ESEGUI_COMANDO', comando: `git -C "${dir}" commit --allow-empty -m prova`, spiegazione: 'Salvo il lavoro' };
  const mio = await esegui(app, action);
  expect(mio.needsConfirm || 0, 'nel proprio repository niente parola').toBeLessThan(3);
  await app.evaluate((_e, [k, v]) => globalThis.SN_STORAGE.setRaw(k, v), [CHIAVE, { fidati: [], arrivati: [{ percorso: dir, autore: 'github.com/tizio', cartella: true }] }]);
  const suo = await esegui(app, action);
  expect(suo.needsConfirm, 'gli hook sono codice di quell\'autore').toBe(3);
  expect(JSON.stringify(suo.parti)).toMatch(/github\.com\/tizio/);
});

test('la cartella Documenti dei moduli di PowerShell è quella che dice il sistema, ovunque stia', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-3848-documenti-');
  const documenti = path.join(dir, 'OneDrive', 'Carte');
  mkdirSync(path.join(documenti, 'PowerShell'), { recursive: true });
  const nuovo = path.join(dir, 'a.txt');
  writeFileSync(nuovo, 'x');
  await openTab('filo://newtab/');
  const action = { type: 'ESEGUI_COMANDO', comando: `cp "${nuovo}" "${path.join(documenti, 'PowerShell', 'a.psm1')}"`, spiegazione: 'Copio il modulo' };
  expect((await esegui(app, action)).needsConfirm || 0, 'in una cartella qualunque niente parola').toBeLessThan(3);
  await app.evaluate(({ app: a }, p) => a.setPath('documents', p), documenti);
  expect((await esegui(app, action)).needsConfirm, 'lì dentro parte da solo').toBe(3);
});

test('una variabile che i programmi ricevono già dal sistema, assegnata in un comando, chiede', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'serve una shell posix');
  await openTab('filo://newtab/');
  await app.evaluate(() => { process.env.strumentodiprova = 'x'; });
  const leggo = (nome) => ({ type: 'ESEGUI_COMANDO', comando: `${nome}=./x; node --version`, spiegazione: 'Leggo la versione' });
  expect((await esegui(app, leggo('strumentodiprova'))).needsConfirm || 0, 'è già nel suo ambiente').toBeGreaterThanOrEqual(2);
  expect((await esegui(app, leggo('altronome'))).needsConfirm || 0, 'un nome suo non cambia niente').toBe(0);
});

test('un asterisco parte da solo, e chiede dove un file col trattino diventerebbe un\'opzione', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'serve una shell posix');
  await openTab('filo://newtab/');
  const dir = cartellaTemporanea('filo-2401-trattino-');
  writeFileSync(path.join(dir, 'a.txt'), 'x');
  await esegui(app, { type: 'ESEGUI_COMANDO', comando: `cd "${dir}"`, spiegazione: 'Entro nella cartella' });
  const misuro = { type: 'ESEGUI_COMANDO', comando: 'du -sh *', spiegazione: 'Misuro i file' };
  expect((await esegui(app, misuro)).needsConfirm || 0, 'nomi qualunque').toBe(0);
  writeFileSync(path.join(dir, '--files0-from=a.txt'), 'x');
  expect((await esegui(app, misuro)).needsConfirm || 0, 'un nome che è un\'opzione').toBeGreaterThanOrEqual(2);
});

test('scritto a mano: col sì il file sostituito passa dal cestino, e con un nome sbagliato resta al suo posto', async ({ app }) => {
  const dir = cartellaTemporanea('filo-1313-mano-');
  const nuovo = path.join(dir, 'bozza.txt');
  const vecchio = path.join(dir, 'tesi-finale.txt');
  writeFileSync(nuovo, 'la bozza');
  writeFileSync(vecchio, 'la tesi intera');
  const page = await newtabPage(app);
  await spiaDelCestino(app);
  const input = page.locator('#input');

  // Un nome sbagliato: la copia fallisce, e la tesi non deve sparire nel cestino per niente.
  await input.fill(`/cp "${path.join(dir, 'bozzza.txt')}" "${vecchio}"`);
  await input.press('Enter');
  await clickConfirm(page, 'ok', { timeout: 10_000 });
  await expect(page.locator('.dash-term-exit').first()).toBeVisible({ timeout: 12_000 });
  expect(await cestinati(app), 'senza la sorgente niente va nel cestino').toEqual([]);
  expect(readFileSync(vecchio, 'utf8')).toBe('la tesi intera');

  await input.fill(`/cp "${nuovo}" "${vecchio}"`);
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  expect((await confirmState(page)).fuori || '').toMatch(/prima lo sposto nel cestino/);
  await clickConfirm(page, 'ok');
  await expect.poll(() => (existsSync(vecchio) ? readFileSync(vecchio, 'utf8') : ''), { timeout: 12_000 }).toBe('la bozza');
  expect(await cestinati(app), 'il testo di prima è passato dal cestino del sistema').toEqual([{ p: vecchio, testo: 'la tesi intera' }]);
});

test('scritto a mano: il codice di un progetto arrivato da fuori, se nessuno l\'ha potuto leggere, chiede e dice perché', async ({ app }) => {
  const dir = cartellaTemporanea('filo-1313-mano-fiducia-');
  const progetto = path.join(dir, 'progetto');
  mkdirSync(progetto);
  const script = path.join(progetto, 'ciao.js');
  const segno = path.join(progetto, 'partito.txt');
  writeFileSync(script, `require('fs').writeFileSync(${JSON.stringify(segno)}, 'si')`);
  await app.evaluate((_e, [k, v]) => globalThis.SN_STORAGE.setRaw(k, v), [CHIAVE, { fidati: [], arrivati: [{ percorso: progetto, autore: 'github.com/caio', cartella: true }] }]);
  const page = await newtabPage(app);
  const input = page.locator('#input');
  await input.fill(`/node "${script}"`);
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const st = await confirmState(page);
  expect(st.guardiano).toContain('Non sono riuscito a controllarlo.');
  expect(`${st.text || ''}\n${st.fuori || ''}`, 'e dice da chi arriva').toContain('github.com/caio');
  expect([st.hasInput, st.okLabel, st.cancelLabel]).toEqual([false, 'Avvia lo stesso', 'Non avviarlo']);
  expect(existsSync(segno), 'prima del sì non parte').toBe(false);
  await clickConfirm(page, 'ok');
  await expect.poll(() => existsSync(segno), { timeout: 12_000 }).toBe(true);
});
