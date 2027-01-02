// #2817.1 — le azioni su un file scaricato le decide un posto solo, per il pannello degli scaricamenti e per la pagina
// Scaricamenti: stesso elenco, stessi nomi, in ogni stato.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.SN_RINOMINA_UI = { VOCE: 'Dai un nome sensato', VOCE_RIMETTI: 'Rimetti il nome di prima' };
const A = require(join(ROOT, 'src', 'shared', 'azioniScaricamento.js'));
const nomi = (voci) => voci.map((v) => v.label);
const URL = 'https://esempio.it/f.pdf';

test('annullato o interrotto: il tasto destro ha cartella, percorso, di nuovo e Rimuovi', () => {
  const annullato = { state: 'cancelled', url: URL, savePath: '/d/f.pdf' };
  assert.deepEqual(nomi(A.tasto(annullato)), ['Apri cartella', 'Copia link', 'Copia percorso', 'Ri-scarica', 'Mostra negli Scaricamenti', 'Rimuovi']);
  assert.deepEqual(nomi(A.pulsanti(annullato)), ['Ri-scarica', 'Rimuovi']);
  const interrotto = { ...annullato, state: 'interrupted' };
  assert.deepEqual(nomi(A.tasto(interrotto)), ['Apri cartella', 'Copia link', 'Copia percorso', 'Riprova', 'Mostra negli Scaricamenti', 'Rimuovi']);
  assert.deepEqual(nomi(A.pulsanti(interrotto)), ['Riprova', 'Rimuovi']);
  // Senza un indirizzo da cui riaverlo, niente «di nuovo» e niente link da copiare.
  assert.deepEqual(nomi(A.tasto({ state: 'cancelled', url: 'blob:x' })), ['Apri cartella', 'Mostra negli Scaricamenti', 'Rimuovi']);
});

test('una clip tagliata da un video del computer si riprova e si rifà come una dal web (#3076.1)', () => {
  const clip = { state: 'interrupted', url: 'file:///home/u/Video/Il%20mio%20video.mp4', via: 'clip' };
  assert.deepEqual(nomi(A.pulsanti(clip)), ['Riprova', 'Rimuovi']);
  assert.deepEqual(nomi(A.pulsanti({ ...clip, state: 'cancelled' })), ['Ri-scarica', 'Rimuovi']);
  assert.equal(A.rifacibile(clip), true);
  // Un file del computer qualunque non ha da dove tornare: non è uno scaricamento.
  assert.deepEqual(nomi(A.pulsanti({ ...clip, via: '' })), ['Rimuovi']);
});

test('arrivato: apri, nome sensato solo se si può, nome di prima se c\'è; senza il file la cosa utile è riaverlo', () => {
  const r = { state: 'completed', url: URL, savePath: '/d/f.pdf', nomeOriginale: 'scan.pdf' };
  assert.deepEqual(nomi(A.tasto(r, { rinominabile: true })),
    ['Apri file', 'Apri cartella', 'Dai un nome sensato', 'Rimetti il nome di prima', 'Copia link', 'Copia percorso', 'Ri-scarica',
      'Mostra negli Scaricamenti', 'Rimuovi']);
  assert.ok(!nomi(A.tasto(r)).includes('Dai un nome sensato'));
  assert.ok(!nomi(A.tasto({ ...r, exe: true }, { rinominabile: true })).includes('Dai un nome sensato'));
  assert.deepEqual(nomi(A.pulsanti(r)), ['Apri file', 'Apri cartella', 'Rimuovi']);
  const sparito = { ...r, missing: true };
  assert.deepEqual(nomi(A.tasto(sparito, { rinominabile: true })),
    ['Apri cartella', 'Copia link', 'Copia percorso', 'Ri-scarica', 'Mostra negli Scaricamenti', 'Rimuovi']);
  assert.deepEqual(nomi(A.pulsanti(sparito)), ['Ri-scarica', 'Rimuovi']);
});

test('in attesa e in corso: le risposte e i comandi; Rimuovi resta nel tasto destro; «Annulla» porta il suo verbo', () => {
  const M = 'Mostra negli Scaricamenti';
  assert.deepEqual(nomi(A.tasto({ state: 'pending' })), ['Scarica', 'Non scaricare', M, 'Rimuovi']);
  // #2097 — la domanda «scaricarlo?» e la riga in corso hanno anche il link e la pagina Scaricamenti.
  assert.deepEqual(nomi(A.tasto({ state: 'pending', url: URL })), ['Scarica', 'Non scaricare', 'Copia link', M, 'Rimuovi']);
  assert.deepEqual(A.pulsanti({ state: 'pending' }).map((v) => [v.label, !!v.si]), [['Scarica', true], ['Non scaricare', false]]);
  assert.deepEqual(nomi(A.tasto({ state: 'progressing' })), ['Pausa', 'Annulla', M, 'Rimuovi']);
  // Il percorso c'è già mentre il file scende: il tasto destro lo copia, come su un file arrivato (#2817.3).
  assert.deepEqual(nomi(A.tasto({ state: 'progressing', savePath: '/d/f.pdf' })), ['Pausa', 'Annulla', 'Copia percorso', M, 'Rimuovi']);
  assert.deepEqual(nomi(A.tasto({ state: 'paused', url: URL, savePath: '/d/f.pdf' })),
    ['Riprendi', 'Annulla', 'Copia link', 'Copia percorso', M, 'Rimuovi']);
  assert.equal(A.tasto({ state: 'paused', url: URL }).find((v) => v.label === 'Copia link').verbo, 'share');
  assert.deepEqual(nomi(A.tasto({ state: 'completed', url: URL }, { domandaApri: true })),
    ['Apri comunque', 'Apri cartella', 'Copia link', M, 'Annulla']);
  assert.deepEqual(nomi(A.pulsanti({ state: 'progressing', savePath: '/d/f.pdf' })), ['Pausa', 'Annulla']);
  assert.deepEqual(nomi(A.pulsanti({ state: 'paused' })), ['Riprendi', 'Annulla']);
  assert.deepEqual(nomi(A.pulsanti({ state: 'progressing', canPause: false })), ['Annulla']);
  assert.equal(A.tasto({ state: 'progressing' }).find((v) => v.label === 'Annulla').verbo, 'cancel');
  const domanda = A.pulsanti({ state: 'completed', url: URL }, { domandaApri: true });
  assert.deepEqual(domanda.map((v) => [v.label, v.verbo || '']), [['Apri comunque', ''], ['Apri cartella', ''], ['Annulla', 'close']]);
});

test('in attesa si può dire di no o far riprovare adesso; fermo per una causa ha il pulsante che rimedia, e «Svuota» non lo perde (#4307)', () => {
  const attesa = { state: 'waiting', url: URL, savePath: '/d/f.pdf', canPause: false };
  assert.deepEqual(nomi(A.pulsanti(attesa)), ['Pausa', 'Annulla']);
  assert.equal(nomi(A.tasto(attesa))[0], 'Riprova adesso');
  const fermo = (causa, piu = {}) => ({ state: 'interrupted', url: URL, causa, ...piu });
  assert.deepEqual(['spazio', 'accesso', 'sparito', 'modulo', 'rifiuti'].map((c) => nomi(A.pulsanti(fermo(c)))[0]),
    ['Apri cartella', 'Accedi', 'Apri la pagina', 'Apri la pagina', 'Riprova']);
  assert.equal(A.pulsanti(fermo('accesso', { rimedio: 'https://esempio.it/' }))[0].indirizzo, 'https://esempio.it/');
  assert.deepEqual(['spazio', 'accesso', 'sparito', ''].map((c) => A.svuotabile(fermo(c))), [false, false, true, true]);
  assert.equal(A.svuotabile(attesa), false);
});

test('quali stati non sono finiti lo sa un elenco solo: carte della home, registro e comandi a parole lo chiedono qui (#2097)', () => {
  assert.deepEqual(['progressing', 'paused', 'waiting', 'pending', 'completed', 'interrupted', 'cancelled', undefined]
    .filter((state) => A.nonFinito({ state })), ['progressing', 'paused', 'waiting', 'pending']);
  for (const f of [['shared', 'carteHome.js'], ['main', 'services', 'downloads.js'], ['main', 'services', 'scaricamentiAParole.js']]) {
    const testo = readFileSync(join(ROOT, 'src', ...f), 'utf8');
    assert.match(testo, /nonFinito|svuotabile/, f.at(-1));
    assert.doesNotMatch(testo, /\[[^\]\n]*'progressing'[^\]\n]*'pending'[^\]\n]*\]/, `${f.at(-1)}: l'elenco è riscritto`);
  }
});

test('pannello e pagina chiedono le voci qui e non ne scrivono un nome per conto loro', () => {
  const shell = readFileSync(join(ROOT, 'src', 'renderer', 'shell.js'), 'utf8');
  const pagina = readFileSync(join(ROOT, 'src', 'pages', 'downloads', 'downloads.js'), 'utf8');
  for (const [nome, testo] of [['shell.js', shell], ['downloads.js', pagina]]) {
    assert.match(testo, /SN_AZIONI_SCARICAMENTO\.tasto\(/, `${nome}: il tasto destro non usa le azioni condivise`);
    assert.match(testo, /SN_AZIONI_SCARICAMENTO\.pulsanti\(/, `${nome}: i pulsanti non usano le azioni condivise`);
    assert.doesNotMatch(testo, /label: '(Rimuovi|Ri-scarica|Copia percorso|Dai un nome sensato|Rimetti il nome di prima)'/, `${nome}: un nome scritto a mano`);
    assert.doesNotMatch(testo, /(addBtn|acts\.push)\(\s*\[?'/, `${nome}: un nome scritto a mano`);
  }
});
