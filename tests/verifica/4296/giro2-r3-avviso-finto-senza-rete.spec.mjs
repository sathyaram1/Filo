// Senza rete Filo non può controllare se la versione è ritirata, e rimanda; ma prima manda a ogni scheda un finto «stai per
// chiudere», a ogni giro. Le pagine che a quel punto mettono un velo «sto caricando» restano coperte.

import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('r3 senza rete l\'aggiornamento è rimandato e le pagine restano come l\'utente le ha lasciate', async ({ app, openTab, testServer }) => {
  const p = await testServer.openReady(openTab, `<title>Gestionale</title><p id="x">I tuoi ordini</p>
    <div id="velo" hidden>Caricamento…</div><script>addEventListener('beforeunload',()=>{velo.hidden=false})</script>`);
  await p.locator('#x').click();
  const cartella = cartellaTemporanea('filo-r3-');
  const cache = join(cartella, 'cache', 'pending');
  mkdirSync(cache, { recursive: true });
  const file = join(cache, 'Filo-Setup.exe');
  writeFileSync(file, 'MZ');
  writeFileSync(join(cache, 'update-info.json'), JSON.stringify({ fileName: 'Filo-Setup.exe', sha512: createHash('sha512').update('MZ').digest('base64'), isAdminRightsRequired: false }));
  const esiti = await app.evaluate(async (_e, { cartella, file, f }) => {
    const M = process.mainModule.require(f);
    let rete = true;
    const { finto, registro } = globalThis.__filoUpdater.perProva({
      piattaforma: 'win32', versione: '0.2.233', cartella, ritirate: async () => { if (!rete) throw new Error('senza rete'); return []; },
    });
    // Gli impedimenti veri, tolto ciò che dipende da questa macchina.
    Object.defineProperty(registro, 'impedimento', {
      get: () => M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false }),
    });
    finto.emit('update-downloaded', { version: '0.2.234', downloadedFile: file });
    await new Promise((r) => setTimeout(r, 1000));
    rete = false;
    registro.fermoDa = 3e6;
    return [await registro.giro(), registro.chiusure];
  }, { cartella, file, f: join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js') });
  expect(esiti, 'Filo ha rimandato').toEqual(['rinuncia', 0]);
  await expect(p.locator('#velo'), 'la pagina è coperta dal suo «Caricamento…»').toBeHidden();
});
