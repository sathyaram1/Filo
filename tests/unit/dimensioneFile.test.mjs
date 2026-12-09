// Un file di codice di src/ o di scripts/ non supera le 2.000 righe, salvo quelli che le superavano quando la regola è
// nata (#3036, SPEC-FILA § 5.2): quell'elenco può solo accorciarsi. La regola per chi scrive (1.000 righe) sta in CLAUDE.md.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOGLIA = 2000;
const CODICE = /\.(js|mjs|cjs|html|css)$/;

// I file di codice sopra la soglia il 9 dicembre 2026. Uno che scende sotto si toglie; uno nuovo non entra: l'impronta
// qui sotto è quella di questo elenco com'è nato, e la prova la ricalcola.
const NATI_GRANDI = Object.freeze([
  'scripts/dispatch.mjs',
  'scripts/manutentore.mjs',
  'scripts/routine-channel.mjs',
  'src/content/actions.js',
  'src/content/content.js',
  'src/content/menu.js',
  'src/content/sidebar.js',
  'src/content/spellcheck.js',
  'src/main/services/handlers/auth.js',
  'src/main/services/osservazioniPerModello.js',
  'src/main/tabs.js',
  'src/pages/dashboard/dashboard-attivita.js',
  'src/pages/dashboard/dashboard.css',
  'src/pages/dashboard/dashboard.js',
  'src/pages/decks/decks.js',
  'src/pages/editor/editor.js',
  'src/pages/feedback/feedback.js',
  'src/pages/manage/manage.html',
  'src/pages/manage/manage.js',
  'src/pages/preferences/preferences.js',
  'src/pages/security/security.js',
  'src/renderer/shell.js',
  'src/shared/actionLevels.js',
  'src/shared/constants.js',
  'src/shared/contatoriGiornalieri.js',
  'src/shared/feedback.js',
  'src/shared/manageReview.js',
  'src/shared/preferences.js',
]);
const IMPRONTA_NATI_GRANDI = 'af4fcf65768a83c5974c2c409deb20f017101d5f36300ae5fa1972af3a90a36f';

// Quelli di NATI_GRANDI scesi sotto la soglia (divisi, o tolti): da qui non escono più.
const SCESI = Object.freeze([
  'src/main/tabs.js',
  'src/pages/dashboard/dashboard.js',
]);
const GRANDI = NATI_GRANDI.filter((p) => !SCESI.includes(p));

// Dati, non codice: crescono di una voce alla volta, e dividerli non toglie niente a chi li legge.
const DATI = Object.freeze({
  'src/shared/patchNotes.js': 'il registro delle novità: una riga per ogni cosa uscita, e cresce a ogni versione',
  'src/vendor/public-suffix-list/privata.js': 'la lista dei domini pubblici, copiata com’è dalla sua fonte',
});

function fileDiCodice(dir, out = []) {
  for (const e of readdirSync(join(REPO, dir), { withFileTypes: true })) {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) { if (e.name !== 'node_modules' && !e.name.startsWith('.')) fileDiCodice(p, out); continue; }
    if (CODICE.test(e.name)) out.push(p);
  }
  return out;
}
const righeDi = (t) => t.split('\n').length - (t.endsWith('\n') ? 1 : 0);
const impronta = (elenco) => createHash('sha256').update(elenco.join('\n')).digest('hex');

/** Cosa non va, file per file. `righe`: { percorso: numero di righe } dei file di codice. PURA. */
function rilievi({ righe, nati = NATI_GRANDI, scesi = SCESI, dati = DATI }) {
  const grandi = nati.filter((p) => !scesi.includes(p));
  const out = [];
  if (impronta(nati) !== IMPRONTA_NATI_GRANDI) out.push('l’elenco di nascita è cambiato: un file nuovo sopra la soglia si divide, non si aggiunge');
  for (const p of scesi) if (!nati.includes(p)) out.push(`${p}: fra gli scesi va solo un file dell’elenco di nascita`);
  for (const [p, n] of Object.entries(righe)) {
    if (n > SOGLIA && !grandi.includes(p) && !Object.hasOwn(dati, p)) {
      out.push(`${p}: ${n} righe, sopra le ${SOGLIA}: sposta fuori un pezzo coeso in un file suo (CLAUDE.md, «Dimensione dei file»)`);
    }
  }
  for (const p of grandi) {
    if (!(righe[p] > SOGLIA)) out.push(`${p}: ${p in righe ? `${righe[p]} righe` : 'non c’è più'}: va fra gli SCESI, e da lì non torna sopra la soglia`);
  }
  for (const [p, motivo] of Object.entries(dati)) {
    if (!(p in righe)) out.push(`${p}: non c'è più, si toglie dai dati`);
    if (String(motivo).length < 20) out.push(`${p}: serve il motivo per cui è un dato e non codice`);
  }
  return out;
}

const righe = Object.fromEntries([...fileDiCodice('src'), ...fileDiCodice('scripts')].map((p) => [p, righeDi(readFileSync(join(REPO, p), 'utf8'))]));

test('nessun file di codice nuovo sopra le 2.000 righe, e l’elenco dei grandi è quello vero', () => {
  assert.deepEqual(rilievi({ righe }), []);
});

test('la regola per chi scrive sta in CLAUDE.md, dove la legge ogni agente', () => {
  assert.match(readFileSync(join(REPO, 'CLAUDE.md'), 'utf8'), /\*\*Dimensione dei file\*\*: un file di codice non supera le 1\.000 righe/);
});

test('un file finto di 2.001 righe è rosso, uno di 2.000 no', () => {
  assert.equal(righeDi(`${'// x\n'.repeat(2001)}`), 2001);
  assert.match(rilievi({ righe: { ...righe, 'src/shared/finto.js': 2001 } }).join('\n'), /src\/shared\/finto\.js: 2001 righe/);
  assert.deepEqual(rilievi({ righe: { ...righe, 'src/shared/finto.js': 2000 } }), []);
});

test('l’elenco dei grandi può solo accorciarsi: una voce aggiunta è rossa, un file sceso va fra gli scesi', () => {
  assert.match(rilievi({ righe: { ...righe, 'src/shared/finto.js': 2500 }, nati: [...NATI_GRANDI, 'src/shared/finto.js'] }).join('\n'), /elenco di nascita è cambiato/);
  assert.match(rilievi({ righe, scesi: ['src/shared/finto.js'] }).join('\n'), /fra gli scesi va solo/);
  const sceso = NATI_GRANDI[0];
  assert.match(rilievi({ righe: { ...righe, [sceso]: 1500 } }).join('\n'), /va fra gli SCESI/);
  assert.deepEqual(rilievi({ righe: { ...righe, [sceso]: 1500 }, scesi: [...SCESI, sceso] }), []);
  assert.match(rilievi({ righe: { ...righe, [sceso]: 2500 }, scesi: [...SCESI, sceso] }).join('\n'), /sopra le 2000/, 'uno sceso che ricresce è di nuovo rosso');
});
