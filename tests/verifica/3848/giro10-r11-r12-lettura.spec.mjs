// #3848 giro 10 — i due rilievi della lettura del diff, rifatti: il primo sul classificatore vero, il secondo in Filo.
import { test, expect } from '../../fixtures/electron.mjs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = path.join(import.meta.dirname, '..', '..', '..');
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js', 'sistema.js', 'autonomia.js', 'actionLevels.js', 'indirizziDelComando.js']) require(path.join(ROOT, 'src', 'shared', f));
const casa = '/home/anna';
const det = (cmd) => globalThis.SN_CMD_CLASSIFY.costoDettaglio(cmd, {
  cwd: `${casa}/progetto`, home: casa, win: false, shell: 'bash', esiste: () => null, scaricati: `${casa}/Scaricati`, arrivati: [], fidati: [],
});

test('r11 un lanciatore scritto col percorso intero misura il file scaricato come quello scritto col nome', () => {
  for (const cmd of ['npx tsx ~/Scaricati/x.js', '/usr/bin/npx tsx ~/Scaricati/x.js']) expect.soft(det(cmd).costo, cmd).toBe(4);
});

test('r12 rinominare una rete mai usata lascia il segno che il suo nome è di uno sconosciuto', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const r = await app.evaluate(async () => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async wifiElenco() {
        return { ok: true, acceso: true, attuale: 'Casa', reti: [{ nome: 'Casa', attiva: true }],
          scansione: [{ ssid: 'Casa', segnale: 90, sicurezza: 'personale' }, { ssid: 'Stazione', segnale: 50, sicurezza: 'aperta' }] };
      },
      async wifiNuova() { return { ok: false, errore: 'nuova-non-collegata' }; },
    });
    const S = globalThis.SN_SISTEMA;
    const collega = await globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'wifi', rete: 'Stazione' });
    const rinomina = await globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'wifi', rete: 'Stazione', rinomina: 'Bar' });
    return { collega: S.nomiDiSconosciuti(collega), rinomina: S.nomiDiSconosciuti(rinomina), esito: rinomina };
  });
  expect(r.collega, 'collegandosi il segno c’è, anche se non riesce').toBe(true);
  expect(r.esito.rinominato).toBe('Bar');
  expect(r.rinomina, 'rinominandola no').toBe(true);
});
