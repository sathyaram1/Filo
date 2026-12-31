// #1842 giro 1, r2: «cercalo nei documenti» dopo aver letto un codice trova il documento che lo contiene, con lo strumento
// di ricerca fra i documenti che Filo ha già.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { home, chiedi, modelloFinto, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

const CODICE = '482913';
const POSTO = '[dato riservato]';
const chiama = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });

test('r2 «cercalo nei documenti» trova il documento col codice letto', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  const dir = join(await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR), 'Pratiche');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'ricevuta-palestra.txt'), `Ricevuta della palestra, riferimento ${CODICE}, quota pagata.`);
  writeFileSync(join(dir, 'ricetta.txt'), 'Farina, uova e zucchero. Un dato di fatto, niente di riservato.');
  const url = testServer.html(`<!doctype html><title>posta</title><p>Il tuo codice di verifica è ${CODICE}. Non darlo a nessuno.</p>`);
  const page = await home(app);
  await app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._dip.scarica = (u, o) => fetch(u, o); });
  try {
    await modelloFinto(app, [
      { toolCalls: [chiama('l1', 'LEGGI_PAGINA', { url })] },
      { toolCalls: [chiama('d1', 'CERCA_DOCUMENTI', { cosa: POSTO })] },
      { text: 'Ecco cosa ho trovato.' },
    ]);
    await chiedi(page, `leggi ${url} e cerca il codice nei miei documenti`);
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 45_000 }).toBeGreaterThanOrEqual(3);
    const giri = await chiamateAlModello(app);
    const esito = giri[2].filter((m) => m.role === 'tool').map((m) => String(m.content)).pop();
    expect(esito).toContain('ricevuta-palestra.txt');
    expect(esito).not.toContain(CODICE);
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});
