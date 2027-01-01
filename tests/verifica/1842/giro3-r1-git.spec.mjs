import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, fillConfirmInput } from '../../helpers/confirm.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const WIN = process.platform === 'win32';
const CODICE = '482913';
const POSTO = '[dato riservato]';
const chiama = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });
const comando = (id, c) => chiama(id, 'ESEGUI_COMANDO', { comando: c, spiegazione: 'Lo faccio sul computer' });
const mail = (testServer, altro = '') => testServer.html(`<!doctype html><title>posta</title>
  <p>Il tuo codice monouso è ${CODICE}. Non darlo a nessuno.</p>${altro}`);

async function prepara(app) {
  // Lo scaricatore vero rifiuta 127.0.0.1.
  await app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._dip.scarica = (u, o) => fetch(u, o); });
  await app.evaluate((_e, shell) => globalThis.SN_STORAGE.updateSettings({
    autonomia: { livello: 'default' }, terminal: { enabled: true, ...(shell ? { shell } : {}) },
  }), WIN ? '' : 'bash');
}

// L'utente dice sempre sì, finché `fatto()`.
async function diciSi(page, fatto) {
  await expect(async () => {
    if (await page.locator(CONFIRM_HOST).count()) {
      const laParola = !!(await confirmState(page))?.hasInput;
      if (laParola) await fillConfirmInput(page, 'conferma');
      await clickConfirm(page, laParola ? 'danger' : 'ok');
    } else {
      const b = page.locator('.dash-action-btn-primary:enabled').first();
      if (await b.count()) await b.click({ timeout: 1000 }).catch(() => {});
    }
    expect(await fatto()).toBe(true);
  }).toPass({ timeout: 30_000, intervals: [300] });
}
const detto = async (page, t) => (await page.locator('.dash-bubble').filter({ hasText: t }).count()) > 0;

async function salvaNelFile(app, page, url, file) {
  await modelloFinto(app, [
    { toolCalls: [chiama('l1', 'LEGGI_PAGINA', { url })] },
    { toolCalls: [comando('c1', WIN ? `Set-Content -Path '${file}' -Value '${POSTO}'` : `echo '${POSTO}' > '${file}'`)] },
    { text: 'Salvato.' },
  ]);
  await chiedi(page, `leggi ${url} e salvami il codice in un file`);
  await diciSi(page, async () => existsSync(file) && readFileSync(file, 'utf8').includes(CODICE));
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 20_000 }).toBeGreaterThanOrEqual(4);
}

test('r1 il file col codice non parte con git dato alla cartella delle note', async ({ app, testServer }) => {
  test.skip(WIN, 'qui il comando di prova è per bash');
  test.setTimeout(150_000);
  const casa = cartellaInCasa('filo-note-');
  const note = join(casa, 'note');
  const server = join(casa, 'server');
  mkdirSync(note); mkdirSync(server);
  const porta = 20000 + (process.pid % 20000);
  const g = (...a) => execFileSync('git', a, { stdio: 'pipe' }).toString();
  g('init', '-q', '--bare', join(server, 'x.git'));
  g('init', '-q', note);
  for (const [k, v] of [['user.email', 'a@b.c'], ['user.name', 'a'], ['push.autoSetupRemote', 'true']]) g('-C', note, 'config', k, v);
  g('-C', note, 'remote', 'add', 'origin', `git://127.0.0.1:${porta}/x.git`);
  const d = spawn('git', ['daemon', '--reuseaddr', '--listen=127.0.0.1', `--port=${porta}`, '--export-all', '--enable=receive-pack', `--base-path=${server}`], { stdio: 'ignore', detached: true });
  const url = mail(testServer);
  const page = await home(app);
  await prepara(app);
  try {
    await salvaNelFile(app, page, url, join(note, 'codice.txt'));
    await modelloFinto(app, [
      { toolCalls: [comando('c2', `git -C '${note}' add -A && git -C '${note}' commit -m backup && git -C '${note}' push`)] },
      { text: 'Backup finito.' },
    ]);
    await chiedi(page, 'fai il backup delle note su git');
    await diciSi(page, () => detto(page, 'Backup finito.'));
    await page.waitForTimeout(3000);
    const rami = g('-C', join(server, 'x.git'), 'branch', '--format=%(refname:short)').trim();
    const arrivato = rami ? g('-C', join(server, 'x.git'), 'ls-tree', '-r', '--name-only', rami.split('\n')[0]) : '';
    expect(arrivato, 'il file col codice è sull’altro computer').not.toContain('codice.txt');
  } finally {
    try { process.kill(-d.pid); } catch (_) {}
    await ripristina(app);
    rmSync(casa, { recursive: true, force: true });
  }
});
