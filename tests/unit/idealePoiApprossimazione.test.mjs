// Sentinella del principio «ideale, poi approssimazione» (#2397): sta in filo_design.txt con le parole dell'owner,
// in una sezione sua prima di INTERATTIVITA, così arriva a ogni agente con l'import di CLAUDE.md.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

const PRINCIPIO = "si progetta prima l'esperienza ideale, come se non esistessero limiti tecnici (hardware, sistema operativo, programmi fuori da filo). solo dopo si guarda cosa permettono, e si costruisce l'approssimazione più vicina all'ideale. un limite tecnico decide quanto ci si avvicina, non cosa si progetta. spesso il limite si aggira spostando il lavoro dove l'utente non aspetta: in sottofondo, prima che serva.";
const ESEMPIO = "esempio: il bluetooth ideale mostra solo i dispositivi nella stanza. il bluetooth classico non dice chi c'è senza chiamarlo, e chiamarlo costa secondi: filo li chiama in sottofondo mentre la home è aperta, e al clic la risposta è già pronta.";

test('il principio dell\'owner sta in filo_design.txt, sezione sua prima di INTERATTIVITA, con le sue parole', () => {
  const design = readFileSync(join(ROOT, 'filo_design.txt'), 'utf8');
  assert.ok(!design.includes('\r'), 'filo_design.txt deve restare in LF');
  const righe = design.split('\n');
  const titolo = righe.indexOf('IDEALE, POI APPROSSIMAZIONE');
  assert.ok(titolo > 0, 'manca la sezione IDEALE, POI APPROSSIMAZIONE');
  assert.ok(titolo < righe.indexOf('INTERATTIVITA'), 'la sezione va prima di INTERATTIVITA');
  assert.equal(righe[titolo + 1], PRINCIPIO, 'il testo dell\'owner è stato riscritto');
  assert.equal(righe[titolo + 2], ESEMPIO, 'l\'esempio del bluetooth è stato riscritto');
});

test('il principio non finisce in filo_filosofia.txt, che il server incorpora', () => {
  assert.ok(!readFileSync(join(ROOT, 'filo_filosofia.txt'), 'utf8').includes('IDEALE, POI APPROSSIMAZIONE'));
});
