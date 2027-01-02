// #4313.1 — un comando non ha scadenza, dice a che punto è e si ferma davvero: col quadrato se l'ha lanciato il turno,
// dal suo riquadro se è partito da un «sì».

import { test, expect } from './fixtures/electron.mjs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { aspettaConfermaPronta, clickConfirm } from './helpers/confirm.mjs';
import { homedir } from 'node:os';
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from './helpers/chatFinta.mjs';
import { quadratoPronto } from './helpers/copione.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { vivo } from './helpers/processi.mjs';

// Scrive il suo pid e una riga ogni mezzo secondo, per sempre: fermato solo da fuori.
function copiaFinta() {
  const dir = join(cartellaTemporanea('filo-comando-'), 'lavoro');
  mkdirSync(dir, { recursive: true });
  const pid = join(dir, 'pid.txt');
  const script = join(dir, 'copia.js');
  writeFileSync(script, `require('fs').writeFileSync(${JSON.stringify(pid)}, String(process.pid));\nlet n = 0; setInterval(() => console.log('copiata la foto ' + (++n)), 500);\n`);
  return { comando: `node "${script}"`, pid: () => (existsSync(pid) ? Number(readFileSync(pid, 'utf8')) : 0) };
}

function letturaSenzaFine() {
  // Nella cartella da cui partono i comandi: altrove una lettura chiede.
  const nome = `filo-prova-${process.pid}.txt`;
  const file = join(homedir(), nome);
  writeFileSync(file, 'copiata la foto 1\ncopiata la foto 2\n');
  return {
    comando: `tail -f ${nome}`,
    pid: () => Number(execFileSync('pgrep', ['-n', '-f', `^tail -f ${nome}`], { encoding: 'utf8' })),
    togli: () => rmSync(file, { force: true }),
  };
}

async function accendi(app) {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
}

test('il quadrato ferma anche il comando: il suo passo dice a che punto è, poi «Fermato» a processo morto', async ({ app }) => {
  test.setTimeout(60_000);
  test.skip(process.platform === 'win32', 'la lettura che non finisce è quella di Linux e Mac');
  // Una lettura parte senza un «sì», nel turno.
  const c = letturaSenzaFine();
  await accendi(app);
  await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: c.comando }) }] }, { text: 'Copiate.' }]);
  try {
    const page = await home(app);
    await chiedi(page, 'copia le foto sul disco');
    const titolo = page.locator('.dash-activity-seg-label').last();
    await expect(titolo).toContainText(/\d+ s · .*copiata la foto \d+/, { timeout: 20_000 });
    const pid = c.pid();
    expect(vivo(pid)).toBe(true);
    await titolo.click();
    await expect(page.locator('.dash-cmd-vivo .dash-cmd-output')).toContainText('copiata la foto 1\n');
    await page.screenshot({ path: 'tests/.shots/comando-vivo.png' });

    await quadratoPronto(page);
    await page.locator('#stopBtn').click();
    await expect(titolo).toContainText(/Fermato dopo \d+ s/, { timeout: 15_000 });
    await expect.poll(() => vivo(pid), { message: 'il comando non gira più', timeout: 2000 }).toBe(false);
    await expect(page.locator('.dash-activity-cmd .dash-cmd-output')).toContainText('copiata la foto 1\n');
    await page.screenshot({ path: 'tests/.shots/comando-fermato.png' });
  } finally { c.togli(); await ripristina(app); }
});

test('un comando partito da un «sì» si ferma dal suo riquadro', async ({ app }) => {
  test.setTimeout(60_000);
  const c = copiaFinta();
  await accendi(app);
  await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: c.comando }) }] }, { text: 'Va bene.' }]);
  try {
    const page = await home(app);
    await chiedi(page, 'copia le foto sul disco');
    await page.locator('.dash-action-btn-primary').click();
    await clickConfirm(page);
    const riquadro = page.locator('.dash-cmd-vivo');
    await expect(riquadro).toContainText(/copiata la foto[^]*Eseguo un comando · \d+ s/, { timeout: 20_000 });
    const pid = c.pid();
    expect(vivo(pid)).toBe(true);
    await page.screenshot({ path: 'tests/.shots/comando-confermato-vivo.png' });
    await riquadro.locator('.dash-cmd-line').click({ button: 'right' });
    for (const voce of ['Ferma', 'Copia il comando']) await expect(menuDi(page).voce(voce)).toBeVisible();
    await page.keyboard.press('Escape');

    await riquadro.getByRole('button', { name: 'Ferma' }).click();
    await expect.poll(() => vivo(pid), { timeout: 15_000 }).toBe(false);
    await expect(riquadro).toHaveCount(0);
    await expect(page.locator('.dash-cmd-result')).toContainText(/Fermato dopo \d+ s/);
    await page.screenshot({ path: 'tests/.shots/comando-confermato-fermato.png' });
  } finally { await ripristina(app); }
});

// Uno che finisce da solo, male, dicendo perché in fondo a tutto il resto.
function installaFinta(secondi) {
  const dir = join(cartellaTemporanea('filo-comando-'), 'lavoro');
  mkdirSync(dir, { recursive: true });
  const script = join(dir, 'installa.js');
  writeFileSync(script, 'let n = 0; const t = setInterval(() => { for (let i = 0; i < 40; i++) console.log("installo il pezzo " + (++n)); }, 300);\n'
    + `setTimeout(() => { clearInterval(t); console.error("npm warn deprecated inflight\\nnpm error manca il compilatore"); process.exitCode = 3; }, ${secondi * 1000});\n`);
  return `node "${script}"`;
}
// Quante volte l'ultima chiamata al modello porta una riga scritta dal comando: nessuna è persa, due è pagata due volte.
async function volteDavantiAlModello(app, riga) {
  return JSON.stringify((await chiamateAlModello(app)).at(-1)).split(`${riga}\\n`).length - 1;
}
async function confermato(app, comando) {
  await accendi(app);
  await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando }) }] }, { text: 'Ho visto com\'è andata.' }]);
  const page = await home(app);
  await chiedi(page, 'copia le foto sul disco');
  await page.locator('.dash-action-btn-primary').click();
  await clickConfirm(page);
  await expect(page.locator('.dash-cmd-vivo')).toBeVisible({ timeout: 20_000 });
  return page;
}
const apri = (shell, url) => shell.evaluate((u) => window.filoShell.tabs.open(u), url);
async function chiudiLaHome(shell, url) {
  const prima = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await apri(shell, url);
  await shell.evaluate((id) => window.filoShell.tabs.close(id), prima);
}

test('un comando fallito si legge dalla fine, dov\'è il motivo', async ({ app }) => {
  test.setTimeout(60_000);
  try {
    const page = await confermato(app, installaFinta(5));
    const esito = page.locator('.dash-cmd-result:not(.dash-cmd-vivo)');
    await expect(esito).toContainText('manca il compilatore', { timeout: 30_000 });
    await expect(esito).toContainText('Non riuscito');
    await expect.poll(() => esito.locator('.dash-cmd-output').evaluate((p) => p.scrollHeight - p.scrollTop - p.clientHeight)).toBeLessThan(40);
    await expect(page.getByText('Ho visto com\'è andata.').first()).toBeVisible();
    expect(await volteDavantiAlModello(app, 'installo il pezzo 2'), 'Filo riprende avendo letto cosa ha scritto').toBe(1);
  } finally { await ripristina(app); }
});

test('chiusa la home, il comando confermato si vede e si ferma da quella nuova, e Filo riprende da lì', async ({ app, shell }) => {
  test.setTimeout(60_000);
  const c = copiaFinta();
  try {
    await confermato(app, c.comando);
    await expect.poll(c.pid).toBeGreaterThan(0);
    await chiudiLaHome(shell, 'filo://newtab/newtab.html');
    const page = await home(app);
    await expect(page.locator('.dash-cmd-vivo')).toContainText(/copiata la foto[^]*Eseguo un comando · \d+ s/, { timeout: 15_000 });
    await expect(page.locator('.dash-action-btn-primary:enabled')).toHaveCount(0);
    await page.locator('.dash-cmd-vivo').getByRole('button', { name: 'Ferma' }).click();
    await expect.poll(() => vivo(c.pid()), { timeout: 15_000 }).toBe(false);
    await expect(page.locator('.dash-cmd-result')).toContainText(/Fermato dopo \d+ s/);
    await expect(page.getByText('Ho visto com\'è andata.').first()).toBeVisible();
    expect(await volteDavantiAlModello(app, 'copiata la foto 2'), 'Filo riprende sapendo a che punto era').toBe(1);
  } finally { await ripristina(app); }
});

test('chiusa la home senza aprirne un\'altra, cosa ha scritto il comando confermato si ritrova nella conversazione, e Filo lo sa', async ({ app, shell }) => {
  test.setTimeout(60_000);
  try {
    await confermato(app, installaFinta(7));
    await chiudiLaHome(shell, 'filo://cronologia/cronologia.html');
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_FILO_CHATS.list()).some((c) => JSON.stringify(c).includes('manca il compilatore'))), { timeout: 20_000 }).toBe(true);
    await apri(shell, 'filo://newtab/newtab.html');
    const page = await home(app);
    const esito = page.locator('.dash-esito-trascritto');
    await expect(esito.locator('summary')).toHaveText('Comando non riuscito · npm error manca il compilatore');
    await expect(page.locator('.dash-action-btn-primary:enabled')).toHaveCount(0);
    await esito.locator('summary').click();
    await expect(esito.locator('.dash-cmd-output')).toBeVisible();
    await expect(esito.locator('.dash-cmd-output')).toContainText(/^installo il pezzo 1\n[^]*npm error manca il compilatore$/);
    await page.screenshot({ path: 'tests/.shots/comando-riaperto.png' });
    await chiedi(page, 'perché non ha funzionato?');
    await expect.poll(async () => JSON.stringify((await chiamateAlModello(app)).at(-1)).includes('perché non ha funzionato?')).toBe(true);
    expect(await volteDavantiAlModello(app, 'installo il pezzo 2')).toBe(1);
  } finally { await ripristina(app); }
});

// Un comando scritto a mano si comporta come quelli di Filo.
async function conLaBarra(app, comando) {
  await accendi(app);
  const page = await home(app);
  await expect.poll(() => page.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true)).toBe(true);
  await chiedi(page, `/${comando}`);
  await aspettaConfermaPronta(page);
  await clickConfirm(page);
  return page;
}

test('chiusa la home, il comando scritto con «/» va avanti in quella nuova, e si ferma da lì', async ({ app, shell }) => {
  test.setTimeout(60_000);
  const c = copiaFinta();
  await expect((await conLaBarra(app, c.comando)).locator('.dash-term-out')).toContainText('copiata la foto 2', { timeout: 15_000 });
  await chiudiLaHome(shell, 'filo://newtab/newtab.html');
  const page = await home(app);
  const uscita = page.locator('.dash-term');
  await expect(uscita).toContainText(/copiata la foto 1\n[^]*copiata la foto 7/, { timeout: 15_000 });
  await page.screenshot({ path: 'tests/.shots/comando-barra-ripreso.png' });
  expect(vivo(c.pid())).toBe(true);
  await uscita.getByRole('button', { name: 'Stop' }).click();
  await expect.poll(() => vivo(c.pid()), { timeout: 15_000 }).toBe(false);
  await expect(uscita.locator('.dash-term-exit')).toHaveText('(interrotto)');
});

test('chiusa la home senza aprirne un\'altra, il comando scritto con «/» finisce e la conversazione dice com\'è andata', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect((await conLaBarra(app, installaFinta(4))).locator('.dash-term-out')).toContainText('installo il pezzo 1', { timeout: 15_000 });
  await chiudiLaHome(shell, 'filo://cronologia/cronologia.html');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_FILO_CHATS.list()).some((c) => JSON.stringify(c).includes('manca il compilatore'))), { timeout: 20_000 }).toBe(true);
  await apri(shell, 'filo://newtab/newtab.html');
  await expect((await home(app)).locator('#bubbles')).toContainText(/installo il pezzo 1[^]*manca il compilatore\s*\(non riuscito\)/, { timeout: 15_000 });
});

test('chiusa la home, il comando della risposta va avanti in quella nuova, con la risposta che lo segue', async ({ app, shell }) => {
  test.setTimeout(60_000);
  test.skip(process.platform === 'win32', 'la lettura che non finisce è quella di Linux e Mac');
  const c = letturaSenzaFine();
  await accendi(app);
  await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: c.comando }) }] }, { text: 'Il registro dice due foto.' }]);
  try {
    await chiedi(await home(app), 'guarda il registro');
    await expect((await home(app)).locator('.dash-activity-seg-label').last()).toContainText(/\d+ s/, { timeout: 20_000 });
    await chiudiLaHome(shell, 'filo://newtab/newtab.html');
    const page = await home(app);
    await expect(page.locator('.dash-activity-seg-label').last()).toContainText(/\d+ s/);
    process.kill(c.pid());
    await expect(page.getByText('Il registro dice due foto.').first()).toBeVisible({ timeout: 15_000 });
  } finally { c.togli(); await ripristina(app); }
});

test('«Ferma» sulla carta della home ferma il comando', async ({ app, shell }) => {
  test.setTimeout(60_000);
  const c = copiaFinta();
  try {
    await confermato(app, c.comando);
    await expect.poll(c.pid).toBeGreaterThan(0);
    await apri(shell, 'filo://newtab/newtab.html');
    const page = await home(app);
    await page.locator('.dash-carta', { hasText: 'Comando in corso' }).click({ button: 'right', position: { x: 40, y: 15 } });
    await menuDi(page).scegli('Ferma');
    await expect.poll(() => vivo(c.pid()), { timeout: 15_000 }).toBe(false);
  } finally { await ripristina(app); }
});

test('uscire da Filo ferma il comando', async ({ app }) => {
  test.setTimeout(60_000);
  const c = copiaFinta();
  await confermato(app, c.comando);
  await expect.poll(c.pid).toBeGreaterThan(0);
  const pid = c.pid();
  await app.evaluate(({ app: a }) => { setTimeout(() => a.quit(), 50); });
  await expect.poll(() => vivo(pid), { timeout: 15_000 }).toBe(false);
});
