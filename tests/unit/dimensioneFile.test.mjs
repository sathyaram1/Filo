// Un file di codice di src/ o di scripts/ non supera le 2.000 righe, salvo quelli che le superavano quando la regola è
// nata (#3036, SPEC-FILA § 5.2): quell'elenco può solo accorciarsi. La regola per chi scrive (1.000 righe) sta in CLAUDE.md.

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
const SCESI = Object.freeze([]);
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
const righe = (p) => { const t = readFileSync(join(REPO, p), 'utf8'); return t.split('\n').length - (t.endsWith('\n') ? 1 : 0); };
const tutti = [...fileDiCodice('src'), ...fileDiCodice('scripts')].sort();
const sopra = tutti.filter((p) => righe(p) > SOGLIA);

test('nessun file di codice nuovo sopra le 2.000 righe', () => {
  const nuovi = sopra.filter((p) => !GRANDI.includes(p) && !Object.hasOwn(DATI, p)).map((p) => `${p} (${righe(p)} righe)`);
  assert.deepEqual(nuovi, [], 'sopra le 2.000 righe: sposta fuori un pezzo coeso in un file suo (CLAUDE.md, «Dimensione dei file»)');
});

test('l’elenco dei file grandi può solo accorciarsi', () => {
  assert.equal(createHash('sha256').update(NATI_GRANDI.join('\n')).digest('hex'), IMPRONTA_NATI_GRANDI,
    'l’elenco di nascita non si cambia: un file nuovo sopra la soglia si divide, non si aggiunge');
  const estranei = GRANDI.filter((p) => !NATI_GRANDI.includes(p));
  assert.deepEqual(estranei, [], 'nell’elenco entra solo un file che c’era alla nascita della regola');
  const scesi = GRANDI.filter((p) => !sopra.includes(p)).map((p) => `${p} (${tutti.includes(p) ? `${righe(p)} righe` : 'non c’è più'})`);
  assert.deepEqual(scesi, [], 'sceso sotto le 2.000 righe, o tolto: si toglie anche dall’elenco, e non ci rientra');
});

test('i file di dati hanno il loro motivo e ci sono ancora', () => {
  for (const [p, motivo] of Object.entries(DATI)) {
    assert.ok(tutti.includes(p), `${p}: non c'è più, si toglie dai dati`);
    assert.ok(motivo.length > 20, `${p}: serve il motivo per cui è un dato e non codice`);
  }
});
