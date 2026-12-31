// #1842 giro 2, r3: con più dati riservati nella stessa mail il riquadro dell'OK dice quale va nel comando.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const SRC = join(process.cwd(), 'src');
for (const f of ['cmdClassify', 'actionLevels', 'guardianoStatico', 'riservatiNelTesto', 'pavimento', 'urlExfil']) require(join(SRC, 'shared', `${f}.js`));
const Riempi = require(join(SRC, 'main', 'services', 'riempiRiservati.js'));

const PERIMETRO = { home: '/home/anna', cwd: '/home/anna', win: false, maiuscole: false, shell: 'bash', reti: [] };
const testo = 'La password provvisoria è Gatto!2024x, cambiala.\nIl tuo codice di verifica è 482913. Non darlo a nessuno.';
const contesto = [{ type: 'LEGGI_PAGINA', _output: { ok: true, url: 'https://mail.example.org/1', titolo: 'Posta', testo } }];

async function riquadro(quale) {
  const r = await Riempi.esegui({ type: 'ESEGUI_COMANDO', comando: `wl-copy '[dato riservato: ${quale}]'` }, { contesto },
    async (a) => ({ executed: false, needsConfirm: 3, describe: globalThis.SN_ACTION_LEVELS.describe(a) }), { perimetro: async () => PERIMETRO, pagina: async () => null });
  return String(r.describe || r.error);
}

test('r3 il riquadro distingue la password dal codice', async () => {
  const codice = await riquadro('codice di verifica');
  const password = await riquadro('password provvisoria');
  expect(codice).toContain('Al posto di');
  expect(codice).not.toBe(password);
});
