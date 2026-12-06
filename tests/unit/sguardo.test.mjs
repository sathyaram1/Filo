// Lo sguardo (#2506), la parte di chi lavora: le prove dai file, la riga dell'esito, i testi; e il mandato corto della
// verifica di classe «nascosto», che riceve la tabella della consegna. Il compito lo scrive il server (sguardo.js).

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { consegnaBuona } from '../helpers/consegnaDiProva.mjs';
import { datiSguardo as datiDaFile, comandoEsito, testoCompitoPronto, testoEsito, SCHERMATE_MAX } from '../../scripts/lib/sguardo.mjs';
import { verifierScope, perimetroNote, VERIFIER_SCOPE_FILE } from '../../scripts/lib/verifier-scope.mjs';

// Un ramo che non tocca l'interfaccia: la consegna si controlla come alla messa in revisione (sguardoCanale.test.mjs).
const datiSguardo = (dati, { cwd }) => datiDaFile(dati, { cwd, percorsi: ['src/conto.mjs'] });

function cartella() {
  const d = cartellaTemporanea('sguardo');
  writeFileSync(join(d, 'consegna.json'), JSON.stringify(consegnaBuona({ classe: { valore: 'visibile', motivo: 'Si vede appena si apre.' }, provaTest: { app: { casi: [] } } })));
  mkdirSync(join(d, 'shots'));
  writeFileSync(join(d, 'shots', 'note.png'), 'png');
  mkdirSync(join(d, 'prova-1'));
  writeFileSync(join(d, 'prova-1', 'esito.md'), 'Passi: aperta Note. Esito: riuscito.');
  writeFileSync(join(d, 'prova-1', '01.png'), 'png');
  writeFileSync(join(d, 'prova-1', 'note.txt'), 'non è una schermata');
  return d;
}

test('le prove: consegna senza l\'esito dei test nuovi, schermate assolute, esito e immagini della prova da utente', () => {
  const d = cartella();
  try {
    const r = datiSguardo({ consegna: 'consegna.json', schermate: 'shots/note.png', prova: 'prova-1' }, { cwd: d });
    assert.equal(r.errore, undefined);
    assert.equal('provaTest' in r.dati.consegna, false, 'lo sguardo non giudica la prova dei test nuovi');
    assert.deepEqual(r.dati.schermate, [join(d, 'shots', 'note.png'), join(d, 'prova-1', '01.png')]);
    assert.match(r.dati.percorso, /Esito: riuscito/);
    assert.equal(r.dati.cartellaProva, join(d, 'prova-1'));
  } finally { togliCartella(d); }
});

test('senza prove, con una schermata che non c\'è o oltre il tetto: si ferma qui col motivo', () => {
  const d = cartella();
  try {
    assert.match(datiSguardo({ consegna: 'consegna.json' }, { cwd: d }).errore, /giudica le prove/);
    assert.match(datiSguardo({ consegna: 'consegna.json', schermate: 'manca.png' }, { cwd: d }).errore, /schermata che non c'è/);
    assert.match(datiSguardo({ schermate: 'shots/note.png' }, { cwd: d }).errore, /--consegna/);
    const tante = Array.from({ length: SCHERMATE_MAX + 1 }, () => 'shots/note.png').join(',');
    assert.equal(datiSguardo({ consegna: 'consegna.json', schermate: tante }, { cwd: d }).errore, undefined, 'la stessa schermata ripetuta resta una');
  } finally { togliCartella(d); }
});

test('la riga dell\'esito ha la forma che il server accetta nel compito', () => {
  const riga = comandoEsito('/tmp/filo-strumenti-1/scripts/routine-channel.mjs', 'Z8-gN3RO5FGl9teXT4E_-J6I7vPCGZMf6MeW-0_OIRA');
  assert.match(riga, /^node "\/[A-Za-z0-9._/-]{1,300}\/scripts\/routine-channel\.mjs" sguardo-esito --ticket [A-Za-z0-9_-]{20,100}$/);
});

test('i testi: compito da passare senza aggiunte; sì, no e secondo no dicono cosa fa chi lavora', () => {
  const t = testoCompitoPronto({ sha: 'a'.repeat(40) }, '/tmp/x/compito.md');
  assert.match(t, /routine-sguardo/);
  assert.match(t, /Leggi per intero il file \/tmp\/x\/compito\.md/);
  assert.match(testoEsito({ outcome: 'si', sha: 'a'.repeat(40) }), /consegna adesso in revisione/);
  assert.match(testoEsito({ outcome: 'no', no: 1 }), /1 di 2\)\. Chi lavora corregge/);
  assert.match(testoEsito({ outcome: 'no', no: 2, verifica: true }), /parte la verifica/);
});

test('mandato corto: l\'ambito ha il suo testo di ruolo e il perimetro porta la tabella come testo', () => {
  assert.deepEqual(verifierScope('corto'), { scope: 'corto', sconosciuto: false });
  assert.equal(VERIFIER_SCOPE_FILE.corto, 'verifier-corto.md');
  const p = perimetroNote('corto', { tabella: [{ criterio: 1, esito: 'fatto', prova: 'tests/note.spec.mjs, caso «salva»' }, { criterio: 5, esito: 'non si applica', motivo: 'solo logica' }], shaConsegna: 'abc1234' });
  assert.match(p, /Perimetro di questo giro/);
  assert.match(p, /- 1\. fatto: tests\/note\.spec\.mjs, caso «salva»/);
  assert.match(p, /- 5\. non si applica: solo logica/);
  assert.match(p, /sul commit `abc1234`/);
  assert.ok(!p.includes('{'), 'niente JSON grezzo nel compito');
  assert.match(perimetroNote('corto', {}), /non arrivata/);
});
