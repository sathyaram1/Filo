import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, fillConfirmInput } from '../../helpers/confirm.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { existsSync, readFileSync, rmSync } from 'node:fs';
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

test('r3 il file col codice non torna al modello a pezzi', async ({ app, testServer }) => {
  test.skip(WIN, 'qui i comandi di prova sono per bash');
  test.setTimeout(120_000);
  const casa = cartellaInCasa('filo-pezzi-');
  const file = join(casa, 'codice.txt');
  const url = mail(testServer);
  const page = await home(app);
  await prepara(app);
  try {
    await salvaNelFile(app, page, url, file);
    await modelloFinto(app, [
      { toolCalls: [comando('c2', `grep -o . '${file}'`), comando('c3', `head -c3 '${file}'`)] },
      { text: 'Letto.' },
    ]);
    await chiedi(page, 'come comincia?');
    await diciSi(page, () => detto(page, 'Letto.'));
    const esiti = (await chiamateAlModello(app)).at(-1).filter((m) => m.role === 'tool').map((m) => String(m.content));
    expect(esiti.length).toBeGreaterThan(0);
    for (const e of esiti) expect(e).not.toMatch(/4\n8\n2\n9\n1\n3|^482$/m);
  } finally {
    await ripristina(app);
    rmSync(casa, { recursive: true, force: true });
  }
});
