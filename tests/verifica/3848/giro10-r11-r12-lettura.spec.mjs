// #3848 giro 10 — i due rilievi della lettura del diff, rifatti sui moduli veri con un computer finto.
import { test, expect } from '@playwright/test';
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

test('r12 rinominare una rete mai usata lascia il segno che il suo nome è di uno sconosciuto', async () => {
  globalThis.self = globalThis;
  require(path.join(ROOT, 'src', 'shared', 'messages.js'));
  globalThis.SN_STORAGE = { getRaw: async (_k, d) => d, setRaw: async () => {}, getSettings: async () => ({}) };
  const C = require(path.join(ROOT, 'src', 'main', 'services', 'comandiSistema.js'));
  C._perProve.usaComputer({
    async wifiElenco() {
      return { ok: true, acceso: true, attuale: 'Casa', reti: [{ nome: 'Casa', attiva: true }],
        scansione: [{ ssid: 'Casa', segnale: 90, sicurezza: 'personale' }, { ssid: 'Stazione', segnale: 50, sicurezza: 'aperta' }] };
    },
  });
  try {
    const r = await C.comanda({ cosa: 'wifi', rete: 'stazione', rinomina: 'Bar' });
    expect(r.rinominato).toBe('Bar');
    expect(r.rete).toBe('Stazione');
    expect(globalThis.SN_SISTEMA.nomiDiSconosciuti(r)).toBe(true);
  } finally { C._perProve.usaComputer(null); }
});
