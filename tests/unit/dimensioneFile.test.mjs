// Un file di codice NUOVO di src/ o di scripts/, o un .kt di android/, non supera le 2.000 righe (#3036, SPEC-FILA § 5.2).
// Quelli che le superavano quando la regola è nata non fanno mai rosso: fra questi, uno sceso può risalire per due fusioni
// vicine, e una riga in più non deve fermare una versione (#4636). La regola per chi scrive (1.000 righe) sta in CLAUDE.md.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOGLIA = 2000;
const CODICE = /\.(js|mjs|cjs|html|css)$/;

// I file di codice sopra la soglia il 9 dicembre 2026. Tiene i NOMI: uno che cresce restando sopra va bene (constants.js
// cresce a ogni fusione). Uno nuovo non entra: l'impronta qui sotto è quella dell'elenco com'è nato, e la prova la ricalcola.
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

// Quelli di NATI_GRANDI scesi sotto la soglia (divisi, o tolti): da qui non tornano sopra. Uno sceso e non ancora
// spostato qui non fa rosso, perché la divisione arriva da main su rami che non lo toccano: la prova lo stampa.
const SCESI = Object.freeze([
  'scripts/dispatch.mjs',
  'scripts/manutentore.mjs',
  'scripts/routine-channel.mjs',
  'src/main/services/handlers/auth.js',
  'src/main/tabs.js',
  'src/pages/dashboard/dashboard-attivita.js',
  'src/pages/dashboard/dashboard.js',
  'src/pages/manage/manage.js',
  'src/pages/preferences/preferences.js',
  'src/shared/actionLevels.js',
  'src/shared/constants.js',
  'src/shared/preferences.js',
]);

// Dati, non codice: un percorso, o una cartella se finisce con «/». Crescono di una voce alla volta, e dividerli non
// toglie niente a chi li legge.
const DATI = Object.freeze({
  'src/shared/patchNotes.js': 'il registro delle novità: una riga per ogni cosa uscita, e cresce a ogni versione',
  'src/vendor/': 'copie di fonti esterne (la lista dei domini pubblici, i siti più visitati): le rifà la loro fonte o il loro script, non si dividono a mano',
});

/** { percorso: righe } dei file di codice di src/ e scripts/, e dei .kt di android/, sotto `radice`. */
function misura(radice) {
  const righe = {};
  const visita = (dir, { codice, salta }) => {
    for (const e of readdirSync(join(radice, dir), { withFileTypes: true })) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) { if (!salta.includes(e.name) && !e.name.startsWith('.')) visita(p, { codice, salta }); continue; }
      if (codice.test(e.name)) righe[p] = righeDi(readFileSync(join(radice, p), 'utf8'));
    }
  };
  // In android/ build/ è di Gradle: i .kt che genera non li scrive nessuno.
  const cartelle = { src: { codice: CODICE, salta: ['node_modules'] }, scripts: { codice: CODICE, salta: ['node_modules'] }, android: { codice: /\.kt$/, salta: ['build'] } };
  for (const [dir, regola] of Object.entries(cartelle)) if (existsSync(join(radice, dir))) visita(dir, regola);
  return righe;
}
const righeDi = (t) => t.split('\n').length - (t.endsWith('\n') ? 1 : 0);
const impronta = (elenco) => createHash('sha256').update(elenco.join('\n')).digest('hex');
const eDato = (p, dati) => Object.keys(dati).some((k) => (k.endsWith('/') ? p.startsWith(k) : p === k));

/** Cosa fa rosso, file per file. PURA: `righe` è { percorso: numero di righe }. */
function rilievi({ righe, nati = NATI_GRANDI, scesi = SCESI, dati = DATI, improntaNati = IMPRONTA_NATI_GRANDI }) {
  const out = [];
  if (impronta(nati) !== improntaNati) out.push('l’elenco di nascita è cambiato: un file nuovo sopra la soglia si divide, non si aggiunge');
  for (const p of scesi) if (!nati.includes(p)) out.push(`${p}: fra gli scesi va solo un file dell’elenco di nascita`);
  const grandi = nati.filter((p) => !scesi.includes(p));
  for (const [p, n] of Object.entries(righe)) {
    if (n > SOGLIA && !grandi.includes(p) && !eDato(p, dati)) {
      const era = scesi.includes(p) ? ' (era già sceso sotto la soglia)' : '';
      out.push(`${p}: ${n} righe, sopra le ${SOGLIA}${era}: dividilo, spostando fuori un pezzo coeso in un file suo (CLAUDE.md, «Dimensione dei file»)`);
    }
  }
  for (const [p, motivo] of Object.entries(dati)) if (String(motivo).length < 20) out.push(`${p}: serve il motivo per cui è un dato e non codice`);
  return out;
}

/** Voci da riordinare, che non fanno rosso: un grande sceso sotto la soglia, un dato che non c'è più. PURA. */
function daRiordinare({ righe, nati = NATI_GRANDI, scesi = SCESI, dati = DATI }) {
  const out = [];
  for (const p of nati) {
    if (!scesi.includes(p) && !(righe[p] > SOGLIA)) out.push(`${p}: ${p in righe ? `${righe[p]} righe` : 'non c’è più'}: va fra gli SCESI`);
  }
  for (const p of Object.keys(dati)) if (!Object.keys(righe).some((f) => eDato(f, { [p]: 1 }))) out.push(`${p}: non c'è più, si toglie dai dati`);
  return out;
}

test('nessun file di codice nuovo sopra le 2.000 righe, e l’elenco dei grandi è quello vero', (t) => {
  const righe = misura(REPO);
  assert.deepEqual(rilievi({ righe }), []);
  for (const nota of daRiordinare({ righe })) t.diagnostic(nota);
});

test('un file finto di 2.001 righe è rosso, uno di 2.000 no', () => {
  const dir = cartellaTemporanea('dimensione-file-');
  try {
    mkdirSync(join(dir, 'src', 'shared'), { recursive: true });
    const vuoti = { nati: [], scesi: [], dati: {}, improntaNati: impronta([]) };
    writeFileSync(join(dir, 'src', 'shared', 'finto.js'), '// x\n'.repeat(2001));
    assert.deepEqual(rilievi({ righe: misura(dir), ...vuoti }),
      ['src/shared/finto.js: 2001 righe, sopra le 2000: dividilo, spostando fuori un pezzo coeso in un file suo (CLAUDE.md, «Dimensione dei file»)']);
    writeFileSync(join(dir, 'src', 'shared', 'finto.js'), '// x\n'.repeat(2000));
    assert.deepEqual(rilievi({ righe: misura(dir), ...vuoti }), []);
  } finally {
    togliCartella(dir);
  }
});

test('un .kt di android/ di 2.001 righe è rosso, uno generato in build/ no', () => {
  const dir = cartellaTemporanea('dimensione-kt-');
  try {
    const app = join(dir, 'android', 'app');
    for (const d of ['src', 'build']) {
      mkdirSync(join(app, d), { recursive: true });
      writeFileSync(join(app, d, 'Finto.kt'), '// x\n'.repeat(2001));
    }
    const vuoti = { nati: [], scesi: [], dati: {}, improntaNati: impronta([]) };
    const fuori = rilievi({ righe: misura(dir), ...vuoti });
    assert.equal(fuori.length, 1);
    assert.match(fuori[0], /^android\/app\/src\/Finto\.kt: 2001 righe/);
  } finally {
    togliCartella(dir);
  }
});

test('l’elenco dei grandi può solo accorciarsi: una voce aggiunta è rossa, un file sceso va fra gli scesi', () => {
  assert.match(rilievi({ righe: { 'src/shared/finto.js': 2500 }, nati: [...NATI_GRANDI, 'src/shared/finto.js'] }).join('\n'), /elenco di nascita è cambiato/);
  assert.match(rilievi({ righe: {}, scesi: [...SCESI, 'src/shared/finto.js'] }).join('\n'), /fra gli scesi va solo/);
  const grande = NATI_GRANDI.find((p) => !SCESI.includes(p));
  assert.deepEqual(rilievi({ righe: { [grande]: 9000 } }), [], 'un grande che cresce resta un nome dell’elenco');
  assert.deepEqual(rilievi({ righe: { [grande]: 1500 } }), [], 'uno sceso su main non fa rosso il ramo che non lo tocca');
  assert.match(daRiordinare({ righe: { [grande]: 1500 } }).join('\n'), new RegExp(`${grande}: 1500 righe: va fra gli SCESI`));
  assert.match(rilievi({ righe: { [grande]: 2500 }, scesi: [...SCESI, grande] }).join('\n'), /2500 righe, sopra le 2000 \(era già sceso/, 'uno sceso che ricresce è di nuovo rosso');
});

test('i dati crescono senza rosso, anche una cartella di copie da fuori arrivata da main', () => {
  assert.deepEqual(rilievi({ righe: { 'src/shared/patchNotes.js': 2540, 'src/vendor/nuova-fonte/elenco.js': 80290 } }), []);
  assert.match(rilievi({ righe: { 'src/vendorx.js': 2001 } }).join('\n'), /src\/vendorx\.js: 2001 righe/, 'la cartella vale solo con la sua barra');
  assert.match(rilievi({ righe: {}, dati: { 'src/x.js': 'corto' } }).join('\n'), /serve il motivo/);
});
