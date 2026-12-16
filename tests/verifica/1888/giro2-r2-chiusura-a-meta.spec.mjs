// Verifica #1888 giro 2, rilievo 2: le copie di una chat cancellata si tolgono dalla Cronologia AI in sottofondo. Se Filo
// si chiude prima che la ripulitura finisca, al riavvio il testo della chat non deve essere rimasto in nessuna voce.

import { test, expect } from '@playwright/test';
import { argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const SEGRETO = 'Il referto della biopsia ZEBRA-1888 dice che la lesione è benigna, cosa devo fare adesso?';

test('r2 cancellata una chat e chiuso Filo subito dopo, al riavvio il suo testo non resta nella Cronologia AI', async () => {
  test.setTimeout(240_000);
  const userData = cartellaTemporanea('filo-1888-chiusura-');
  const lancia = () => electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test', FILO_TEST_ACCOLTO: '1' } });
  try {
    let app = await lancia();
    let cartella;
    try {
      await expect.poll(() => app.evaluate(() => !!(globalThis.SN_FILO_CHATS && globalThis.SN_HISTORY)), { timeout: 30_000 }).toBe(true);
      cartella = await app.evaluate(async (_e, segreto) => {
        const C = globalThis.SN_FILO_CHATS;
        const chat = await C.open({});
        await C.append(chat.id, [{ role: 'user', text: segreto }, { role: 'assistant', text: 'Ne parliamo con calma: ecco cosa chiedere al medico.' }]);
        const pagina = 'testo della pagina letta dal modello durante la conversazione '.repeat(175);
        const ora = new Date().toISOString();
        const voci = [];
        for (let i = 0; i < 2000; i++) {
          voci.push({ id: `finta-${i}`, timestamp: ora, action: 'filo_chat', model: 'm',
            input: { threadMessages: [{ role: 'user', content: i % 400 === 7 ? segreto : `domanda qualunque ${i}` }], pageText: pagina },
            output: `risposta ${i}`, costEur: 0.001 });
        }
        await globalThis.SN_HISTORY.importa(voci);
        // La chat sparisce dall'elenco: per l'utente la cancellazione è fatta, e chiude Filo.
        await C.remove(chat.id);
        return globalThis.SN_HISTORY.cartella();
      }, SEGRETO);
    } finally {
      await chiudiApp(app);
    }

    app = await lancia();
    try {
      await expect.poll(() => app.evaluate(() => !!globalThis.SN_HISTORY), { timeout: 30_000 }).toBe(true);
      await app.evaluate(async () => { await globalThis.SN_HISTORY.prepara(); await globalThis.SN_FILO_CHATS?.copieDimenticate?.(); });
      await new Promise((r) => setTimeout(r, 5000));
      await app.evaluate(async () => { await globalThis.SN_FILO_CHATS?.copieDimenticate?.(); });
      const testo = readdirSync(cartella).map((f) => readFileSync(join(cartella, f), 'utf8')).join('\n');
      const voci = await app.evaluate(() => globalThis.SN_HISTORY.listaPagina());
      const conSegreto = voci.filter((v) => JSON.stringify(v).includes('ZEBRA-1888')).length;
      console.log(`[verifica 1888 giro 2 r2] voci col testo della chat al riavvio: ${conSegreto}; nel disco: ${(testo.match(/ZEBRA-1888/g) || []).length}`);
      expect(testo).not.toContain('ZEBRA-1888');
      expect(conSegreto).toBe(0);
    } finally {
      await chiudiApp(app);
    }
  } finally {
    rmSync(userData, { recursive: true, force: true });
  }
});
