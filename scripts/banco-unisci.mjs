// banco-unisci.mjs: mette insieme gli esiti delle parti di una corsa del banco divisa su più macchine (#3182) e, se ci
// sono i due alberi di --contro, dice il passo su tutti gli scenari. Uso: node scripts/banco-unisci.mjs <cartella>.
// Regole: patterns/il-banco-misura-un-passo-senza-compromessi.md; logica: scripts/lib/banco.mjs.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unisciEsiti, testoEsito, confronta, regolaDelPasso, scenariSpaiati, testoConfronto } from './lib/banco.mjs';

const ORDINE = () => JSON.parse(readFileSync(fileURLToPath(new URL('../tests/banco/scenari.json', import.meta.url)), 'utf8')).scenari.map((s) => s.nome);

const jsonIn = (cartella) => readdirSync(cartella, { recursive: true }).map(String).filter((f) => f.endsWith('.json')).sort();

function main(cartella) {
  if (!cartella) { console.error('Uso: node scripts/banco-unisci.mjs <cartella degli esiti>'); return 2; }
  const file = jsonIn(cartella).filter((f) => !/[\\/]?insieme(\.contro)?\.json$/.test(f));
  const leggi = (l) => unisciEsiti(l.map((f) => JSON.parse(readFileSync(join(cartella, f), 'utf8'))), ORDINE());
  const base = leggi(file.filter((f) => !f.endsWith('.contro.json')));
  const contro = leggi(file.filter((f) => f.endsWith('.contro.json')));
  if (!base) { console.error(`Nessun esito del banco in ${cartella}.`); return 1; }
  writeFileSync(join(cartella, 'insieme.json'), JSON.stringify(base));
  const guasti = Object.entries(base.guasti);
  if (guasti.length) console.log(`Scenari rotti, senza numeri: ${guasti.map(([n, e]) => `${n} (${e})`).join('; ')}\n`);
  if (!contro) { console.log(testoEsito(base)); return guasti.length ? 1 : 0; }
  writeFileSync(join(cartella, 'insieme.contro.json'), JSON.stringify(contro));
  const righe = confronta(contro, base);
  console.log(testoConfronto(righe, { etichettaA: String(contro.commit).slice(0, 10), etichettaB: String(base.commit).slice(0, 10), spaiati: scenariSpaiati(contro, base), tutte: process.argv.includes('--tutte') }));
  return guasti.length ? 2 : regolaDelPasso(righe).uscita;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv[2]));
