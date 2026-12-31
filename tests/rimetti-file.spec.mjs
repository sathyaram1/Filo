// #1909.2 — un file che Filo ha spostato nel cestino torna dov'era con «Rimetti» accanto alla ricevuta, dalla chat
// riaperta, o chiedendo «rimettilo dov'era». Modello finto; il cestino è quello vero del sistema.
import { test, expect } from './fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm } from './helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from './helpers/chatFinta.mjs';
import { cartellaInCasa, togliCartella } from './helpers/percorsi.mjs';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

test.skip(process.platform !== 'linux', 'il cestino di Windows e del Mac di chi lancia le prove non si tocca');

const SHOTS = join(process.cwd(), 'tests', '.shots');
const cestino = join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'Trash');
function togliDalCestino(nome) {
  rmSync(join(cestino, 'files', nome), { force: true, recursive: true });
  rmSync(join(cestino, 'info', `${nome}.trashinfo`), { force: true });
}
const chiama = (id, name, args) => ({ toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });
const bolla = (page) => page.locator('.dash-bubble-filo');
const tasto = (page, testo) => bolla(page).locator('.dash-action-btn', { hasText: testo });

async function cancella(page, frase, file) {
  await chiedi(page, frase);
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  await clickConfirm(page, 'ok');
  for (const f of [].concat(file)) await expect.poll(() => existsSync(f), { timeout: 15_000 }).toBe(false);
  await expect(tasto(page, 'Nel cestino').last()).toBeVisible({ timeout: 10_000 });
}

async function unClicRimette(app, tema) {
  await app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({ theme: t }), tema);
  const dir = cartellaInCasa('filo-rimetti-');
  const nome = `bolletta luce ${Date.now()}.pdf`;
  const file = join(dir, nome);
  writeFileSync(file, '%PDF-1.4 bolletta');
  const page = await home(app);
  try {
    await modelloFinto(app, [chiama('e1', 'ELIMINA_FILE', { percorsi: [file] }), { text: '' }]);
    await cancella(page, 'cancella la bolletta', file);
    const rimetti = tasto(page, /^↺ Rimetti$/);
    await expect(rimetti).toHaveCount(1);
    await expect(rimetti).toHaveAttribute('title', `Rimetti «${nome}» in ${dir}`);
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, `rimetti-file-${tema}.png`) });
    const inizio = Date.now();
    await rimetti.click();
    await expect(tasto(page, '↺ Rimesso al suo posto')).toBeDisabled({ timeout: 10_000 });
    console.log(`[rimetti-file] dal clic alla ricevuta: ${Date.now() - inizio} ms`);
    expect(readFileSync(file, 'utf8')).toBe('%PDF-1.4 bolletta');
    expect(readdirSync(join(cestino, 'info')), 'nel cestino non resta una voce morta').not.toContain(`${nome}.trashinfo`);
    await page.screenshot({ path: join(SHOTS, `rimetti-file-fatto-${tema}.png`) });
  } finally {
    await ripristina(app);
    togliDalCestino(nome);
    togliCartella(dir);
  }
}

test('accanto a «Nel cestino» c\'è «Rimetti», e un clic riporta il file dov\'era', async ({ app }) => {
  test.setTimeout(90_000);
  await unClicRimette(app, 'light');
});

test('lo stesso col tema scuro', async ({ app }) => {
  test.setTimeout(90_000);
  await unClicRimette(app, 'dark');
});

test('se il nome intanto è di un altro file, quello resta e il tasto dice come si chiama il file rimesso', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-rimetti-');
  const nome = `tesi ${Date.now()}.txt`;
  const file = join(dir, nome);
  writeFileSync(file, 'la mia');
  const page = await home(app);
  try {
    await modelloFinto(app, [chiama('e1', 'ELIMINA_FILE', { percorsi: [file] }), { text: '' }]);
    await cancella(page, 'cancella la tesi', file);
    writeFileSync(file, 'un\'altra');
    await tasto(page, /^↺ Rimetti$/).click();
    const nuovo = nome.replace('.txt', ' (2).txt');
    await expect(tasto(page, '↺ Rimesso con un altro nome')).toHaveAttribute('title', new RegExp(`Ora si chiama «${nuovo.replace(/[()]/g, '\\$&')}»`), { timeout: 10_000 });
    expect(readFileSync(file, 'utf8')).toBe('un\'altra');
    expect(readFileSync(join(dir, nuovo), 'utf8')).toBe('la mia');
  } finally {
    await ripristina(app);
    togliDalCestino(nome);
    togliCartella(dir);
  }
});

test('più file insieme: uno è uscito dal cestino, gli altri tornano e il tasto dice quanti e perché', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-rimetti-');
  const nomi = [`a ${Date.now()}.txt`, `b ${Date.now()}.txt`];
  const file = nomi.map((n) => join(dir, n));
  for (const f of file) writeFileSync(f, f);
  const page = await home(app);
  try {
    await modelloFinto(app, [chiama('e1', 'ELIMINA_FILE', { percorsi: file }), { text: '' }]);
    await cancella(page, 'cancella quei due file', file);
    togliDalCestino(nomi[1]);
    await tasto(page, /^↺ Rimetti$/).click();
    const riprova = tasto(page, '↺ Rimessi 1 su 2: riprova');
    await expect(riprova).toBeEnabled({ timeout: 10_000 });
    await expect(riprova).toHaveAttribute('title', /non è più nel cestino/);
    expect(existsSync(file[0])).toBe(true);
    await riprova.click();
    await expect(tasto(page, '↺ Non rimesso, non è più nel cestino: riprova')).toBeEnabled({ timeout: 10_000 });
    expect(existsSync(file[0]), 'il secondo clic non tocca quello già tornato').toBe(true);
  } finally {
    await ripristina(app);
    nomi.forEach(togliDalCestino);
    togliCartella(dir);
  }
});

test('nella chat riaperta «Rimetti» c\'è ancora e funziona; premuto, non torna da premere', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-rimetti-');
  const nome = `appunti ${Date.now()}.txt`;
  const file = join(dir, nome);
  writeFileSync(file, 'appunti');
  const page = await home(app);
  const frase = 'cancella gli appunti';
  const chatDi = () => app.evaluate(async (_e, t) => (await globalThis.SN_FILO_CHATS.list()).find((c) => c.messages.some((m) => m.text === t)) || null, frase);
  const conRimetti = async (rimessi) => ((await chatDi())?.messages || []).flatMap((m) => m.esiti || [])
    .some((v) => v.ridisegno && v.ridisegno.output && !!v.ridisegno.output.rimessi === rimessi);
  const riapri = async (id) => {
    await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), id);
    await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
    await expect(page.locator('.dash-bubble-user', { hasText: frase })).toBeVisible({ timeout: 8_000 });
  };
  try {
    await modelloFinto(app, [chiama('e1', 'ELIMINA_FILE', { percorsi: [file] }), { text: '' }]);
    await cancella(page, frase, file);
    await expect.poll(() => conRimetti(false), { timeout: 10_000 }).toBe(true);
    const { id } = await chatDi();
    await riapri(id);
    await tasto(page, /^↺ Rimetti$/).click({ timeout: 8_000 });
    await expect.poll(() => existsSync(file), { timeout: 10_000 }).toBe(true);
    await expect.poll(() => conRimetti(true), { timeout: 8_000 }).toBe(true);
    await riapri(id);
    await expect(tasto(page, '↺ Rimesso al suo posto')).toBeDisabled({ timeout: 8_000 });
  } finally {
    await ripristina(app);
    togliDalCestino(nome);
    togliCartella(dir);
  }
});

test('«rimettilo dov\'era» in chat riporta il file senza chiedere, e il diario lo dice', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-rimetti-');
  const nome = `contratto ${Date.now()}.txt`;
  const file = join(dir, nome);
  writeFileSync(file, 'contratto');
  const page = await home(app);
  try {
    await modelloFinto(app, [chiama('e1', 'ELIMINA_FILE', { percorsi: [file] }), { text: 'Fatto.' }]);
    await cancella(page, 'cancella il contratto', file);
    await modelloFinto(app, [chiama('r1', 'RIMETTI_FILE', {}), { text: 'Non serve altro.' }]);
    await chiedi(page, 'rimettilo dov\'era');
    await expect.poll(() => existsSync(file), { timeout: 15_000 }).toBe(true);
    await expect(page.locator(CONFIRM_HOST)).toBeHidden();
    await expect(page.locator('.dash-activity-row, .dash-bubble-note').filter({ hasText: /Rimesso|rimesso/ }).first()).toBeAttached({ timeout: 10_000 });

    // Un nome che nel cestino non c'è: il modello legge il perché, e non una riuscita.
    await modelloFinto(app, [chiama('r2', 'RIMETTI_FILE', { percorsi: ['mai esistito 1909.txt'] }), { text: 'Non lo trovo.' }]);
    await chiedi(page, 'rimetti anche mai esistito 1909');
    await expect(bolla(page).filter({ hasText: 'Non lo trovo.' })).toBeVisible({ timeout: 15_000 });
    const ultimo = JSON.stringify((await chiamateAlModello(app)).at(-1));
    expect(ultimo).toContain('Niente rimesso al suo posto');
    expect(ultimo).toContain('non è più nel cestino');
  } finally {
    await ripristina(app);
    togliDalCestino(nome);
    togliCartella(dir);
  }
});

test('un messaggio forgiato non rimette fuori dalla cartella personale, e un file sostituito da un comando torna a parole', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const r = await page.evaluate(() => chrome.runtime.sendMessage({
    type: 'file_rimetti_dal_cestino', file: [{ percorso: '/etc/hosts', ino: '1', quando: 1 }, { percorso: 'relativo.txt' }, null],
  }));
  expect(r.ok).toBe(false);
  expect(r.esiti.map((e) => e.perche)).toEqual(['sta fuori dalla tua cartella personale']);
  expect((await page.evaluate(() => chrome.runtime.sendMessage({ type: 'file_rimetti_dal_cestino', file: 'x' }))).ok).toBe(false);

  const dir = cartellaInCasa('filo-rimetti-');
  const nome = `relazione ${Date.now()}.txt`;
  const file = join(dir, nome);
  writeFileSync(file, 'la versione buona');
  writeFileSync(join(dir, 'bozza.txt'), 'la bozza');
  try {
    const esegui = (a, opzioni = {}) => app.evaluate((_e, [x, o]) => globalThis.SN_EXECUTE_FILO_ACTION(x, o), [a, opzioni]);
    const copia = { type: 'ESEGUI_COMANDO', comando: `cp "${join(dir, 'bozza.txt')}" "${file}"` };
    expect((await esegui(copia)).needsConfirm).toBeTruthy();
    const c = await esegui({ ...copia, _cwd: '~' }, { confirmed: true, sender: { url: 'filo://newtab/' } });
    expect(c.executed, JSON.stringify(c)).toBe(true);
    expect(c.output.cestinati,'il comando ha passato dal cestino il file che copriva').toEqual([file]);
    const rimesso = await esegui({ type: 'RIMETTI_FILE' });
    expect(rimesso.output.rimessi).toEqual([{ nome: nome.replace('.txt', ' (2).txt'), cartella: dir, cambiato: nome }]);
    expect(readFileSync(join(dir, nome.replace('.txt', ' (2).txt')), 'utf8')).toBe('la versione buona');
    expect(readFileSync(file, 'utf8')).toBe('la bozza');
  } finally {
    togliDalCestino(nome);
    togliCartella(dir);
  }
});
