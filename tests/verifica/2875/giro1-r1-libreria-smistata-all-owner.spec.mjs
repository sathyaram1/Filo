// #2875 giro 1, r1: la domanda «posso aggiungere questa libreria?» deve arrivare all'owner (D-468), non al manutentore.
// Legge il testo dei ruoli come lo consegna dispatch, senza aprire Filo.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RADICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const dispatch = pathToFileURL(path.join(RADICE, 'scripts/dispatch.mjs')).href;

function ruolo(nome) {
  return execFileSync(process.execPath, ['--input-type=module', '-e',
    `const m = await import(${JSON.stringify(dispatch)}); process.stdout.write(m.readRoleInstructions(${JSON.stringify(nome)}));`],
  { cwd: RADICE, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
}

test('r1 lo smistamento manda la richiesta di una libreria al passo che la pubblica per l\'owner', () => {
  const testo = ruolo('smistamento');
  const passi = Object.fromEntries([...testo.matchAll(/^### (\d+)\. (.+)$/gm)].map((m) => [m[1], m[2]]));
  const piatto = testo.replace(/\s+/g, ' ');
  // La frase che parla della libreria, fino al suo punto.
  const frase = (piatto.match(/[^.]*\blibreri[ae]\b[^.]*\./i) || [''])[0];
  expect(frase, 'lo smistamento parla delle librerie').not.toBe('');
  const citati = [...frase.matchAll(/passo (\d+)/g)].map((m) => passi[m[1]] || '');
  expect(citati.filter((t) => /manutentore/i.test(t)), `la frase manda a: ${citati.join(' | ')}`).toEqual([]);
  expect(citati.some((t) => /decide l'owner/i.test(t)), `la frase manda a: ${citati.join(' | ')}`).toBe(true);
});

test('r1 il manutentore sa che una libreria nuova la decide l\'owner', () => {
  const piatto = ruolo('manutentore').replace(/\s+/g, ' ');
  const detto = /\blibreri[ae]\b[^.]*\bowner\b|\bowner\b[^.]*\blibreri[ae]\b/i.test(piatto);
  expect(detto, 'il ruolo del manutentore nomina le librerie nuove come scelta dell\'owner').toBe(true);
});
