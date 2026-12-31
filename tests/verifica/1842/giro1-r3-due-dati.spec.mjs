// #1842 giro 1, r3: «copiami il codice» funziona anche quando la mail, oltre al codice, porta un altro dato riservato: il
// link di conferma con un token, o una password provvisoria.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const SRC = join(process.cwd(), 'src');
for (const f of ['cmdClassify', 'actionLevels', 'guardianoStatico', 'urlExfil', 'pavimento']) require(join(SRC, 'shared', `${f}.js`));
const Riempi = require(join(SRC, 'main', 'services', 'riempiRiservati.js'));

const POSTO = '[dato riservato]';
const PERIMETRO = { home: '/home/anna', cwd: '/home/anna', win: false, maiuscole: false, shell: 'bash', reti: [] };

async function copiato(testo) {
  const contesto = [{ type: 'LEGGI_PAGINA', _output: { ok: true, url: 'https://mail.example.org/1', titolo: 'Posta', testo } }];
  let lanciato = '';
  const r = await Riempi.esegui({ type: 'ESEGUI_COMANDO', comando: `printf '%s' '${POSTO}' | xclip -selection clipboard` }, { contesto },
    async (a) => { lanciato = a.comando; return { executed: true }; }, { perimetro: async () => PERIMETRO, pagina: async () => null });
  return lanciato || r.error;
}

test('r3 il codice si copia anche se la stessa mail ha un link di conferma con un token', async () => {
  expect(await copiato('Il tuo codice di verifica è 482913.\nOppure conferma qui: https://app.example.com/verify?token=9f8e7d6c5b4a39281706f5e4d3c2b1a0'))
    .toContain("'482913'");
});
