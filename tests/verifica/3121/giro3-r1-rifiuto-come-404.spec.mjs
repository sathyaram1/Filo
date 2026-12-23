// Giro 3, rilievo 1 (lo stesso del giro 2): Maven Central rifiuta anche con un 404 su file che ha, e lo stesso indirizzo un
// attimo dopo dà 200. Android:prepara deve richiederlo. Corretta al giro 4: prima imitava il testo di Gradle in rete, che
// adesso non ci va più; qui il rifiuto arriva da dove arriva davvero, dal deposito. Aiuto: tests/helpers/androidFinto.mjs.

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { togliCartella } from '../../helpers/percorsi.mjs';
import { androidFinto } from '../../helpers/androidFinto.mjs';

const con = (scena, fai) => { const f = androidFinto(scena); try { fai(f); } finally { togliCartella(f.casa); } };
/** Ogni file di `rete` è rifiutato e poi c'è: il comando lo richiede, finisce pronto, e nel deposito c'è il file giusto. */
const riesce = (rete) => con({ rete }, (f) => {
  const r = f.prepara();
  expect(r.uscita).toContain('riprovo fra');
  expect(r.uscita).toContain('✓ Android è pronto');
  expect(r.codice).toBe(0);
  for (const nome of Object.keys(rete)) {
    const l = f.lib.find((x) => x.via.endsWith(`/${nome}`));
    expect(readFileSync(join(f.deposito, l.via), 'utf8')).toBe(l.contenuto);
  }
});

test.skip(process.platform === 'win32', 'i programmi finti sono script di sh');

test('r1 una libreria prevista che il deposito dice di non avere fa rilanciare', () => {
  riesce({ 'asm-tree-9.9.pom': ['404 finto', '404 finto'], 'guava-33-jre.pom': ['404 finto'] });
});

test('r1 anche se manca solo il jar di una libreria prevista', () => {
  riesce({ 'asm-tree-9.9.jar': ['404 finto', '429', '404 finto'] });
});

test('r1 anche se è il descrittore di un plugin, alla versione che il progetto usa e ha fra le impronte', () => {
  riesce({ 'org.jetbrains.kotlin.android.gradle.plugin-2.4.21.pom': ['404 finto', '404 finto'] });
});

test('r1 il 404 sul .module fa prendere a Gradle un jar che il progetto non prevede: è ancora la rete', () => {
  // Senza il .module Gradle ripiega in silenzio sul .pom: deve arrivare prima che Gradle parta.
  riesce({ 'ui-android-1.0.module': ['404 finto'], 'guava-33-jre.module': ['404 finto', '429'] });
});

test('un jar previsto con un\'impronta diversa continua a fermare al primo lancio', () => {
  con({ rete: { 'asm-tree-9.9.jar': ['altro file', 'altro file'] }, tetto: 3 }, (f) => {
    const r = f.prepara();
    expect(r.codice).toBe(1);
    expect(r.uscita).toContain('non è fra quelle previste');
    expect(r.uscita).not.toContain('riprovo fra');
  });
});

test('una versione che non esiste continua a fermarsi al primo lancio', () => {
  con({ chiede: [['org/esempio/libreria/9.9/libreria-9.9.pom']], tetto: 3 }, (f) => {
    for (const args of [[], ['--aggiorna-verifica']]) {
      const r = f.prepara(...args);
      expect(r.codice).toBe(1);
      expect(r.uscita).toContain('al lancio 1');
      expect(r.uscita).not.toContain('riprovo fra');
    }
  });
});
