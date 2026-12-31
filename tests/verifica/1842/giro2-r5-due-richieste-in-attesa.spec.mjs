// #1842 giro 2, r5: due richieste identiche in attesa dell'OK tengono ognuna il dato che il suo riquadro aveva davanti.
import { test, expect } from '../../fixtures/electron.mjs';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SRC = join(process.cwd(), 'src');
for (const f of ['cmdClassify', 'actionLevels', 'guardianoStatico', 'riservatiNelTesto', 'pavimento', 'urlExfil']) require(join(SRC, 'shared', `${f}.js`));
const Riempi = require(join(SRC, 'main', 'services', 'riempiRiservati.js'));

const PERIMETRO = { home: '/home/anna', cwd: '/home/anna', win: false, maiuscole: false, shell: 'bash', reti: [] };
const letta = (host, codice) => [{ type: 'LEGGI_PAGINA', _output: { ok: true, url: `https://${host}/1`, titolo: 'Posta', testo: `Il tuo codice di verifica è ${codice}.` } }];

async function copia(opzioni) {
  let lanciato = '';
  const r = await Riempi.esegui({ type: 'ESEGUI_COMANDO', comando: "wl-copy '[dato riservato]'" }, opzioni,
    async (a) => { lanciato = a.comando; return { executed: !!opzioni.confirmed, describe: 'Copio il codice' }; }, { perimetro: async () => PERIMETRO, pagina: async () => null });
  return { lanciato, riquadro: r.describe };
}

test('r5 dopo due richieste uguali, il sì non copia un dato diverso da quello del suo riquadro', async () => {
  const prima = await copia({ contesto: letta('a.example', '111222') });
  const seconda = await copia({ contesto: letta('b.example', '482913') });
  expect(prima.riquadro).toContain('a.example');
  expect(seconda.riquadro).toContain('b.example');
  // Il sì al primo riquadro arriva senza niente che dica quale dei due era: basta che non parta il dato dell'altro.
  expect((await copia({ contesto: null, confirmed: true })).lanciato).not.toContain('482913');
});
