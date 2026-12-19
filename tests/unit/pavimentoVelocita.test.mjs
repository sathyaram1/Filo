// #2739, #2731, #2732, #2735, #2678.43 — il pavimento gira prima di ogni chiamata a un modello: una fila lunga di spazi,
// di tabulazioni o di righe vuote non lo fa diventare quadratico, e quello che toglie dopo la fila lo toglie ancora.
// Il cancello ricorda il risultato di un testo lungo: la conversazione rimandata a ogni risposta non si rilegge.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { costoInUnita } from '../helpers/tempoRelativo.mjs';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
const P = require('../../src/shared/pavimento.js');
const S = P.SEGNAPOSTO;

const costa = (t, tetto) => costoInUnita(() => P.oscura(t), { tetto });

test('un\'etichetta seguita da migliaia di spazi non ferma il filtro, in ogni lingua', () => {
  P.oscura('password is x');
  for (const t of [
    `password is${' '.repeat(8000)}x`,
    `mot de passe est${' '.repeat(120000)}x`,
    `Password${'\t'.repeat(16000)}x`,
    `password is${' \t'.repeat(8000)}x`,
    `${'password is'}${' '.repeat(1000)}`.repeat(100),
    `${'Password'}${' '.repeat(1000)}`.repeat(100),
    `The gate code ${' '.repeat(20000)}x 4829`,
    `Password: tramonto${' '.repeat(16000)}x`,
  ]) {
    const c = costa(t, 40);
    assert.ok(c.entro, `${JSON.stringify(t.slice(0, 20))}…: ${c.come}`);
  }
});

test('migliaia di righe vuote o di soli spazi non fermano il filtro', () => {
  for (const t of [`x${'\n  '.repeat(4000)}`, `x${'\n '.repeat(4000)}`, `Password:${'\n'.repeat(16000)}x`, `Password${'\n  '.repeat(8000)}x`]) {
    const c = costa(t, 8);
    assert.ok(c.entro, `${JSON.stringify(t.slice(0, 12))}…: ${c.come}`);
  }
});

test('dopo una fila lunga di spazi la password si toglie ancora, e gli spazi restano com\'erano', () => {
  const fila = ' '.repeat(5000);
  assert.equal(P.oscura(`Password:${fila}Mela!Verde77 fine`), `Password:${fila}${S} fine`);
  assert.equal(P.oscura(`la password è${fila}Mela!Verde77`), `la password è${fila}${S}`);
  assert.equal(P.oscura(`Utente: mario\t\t${fila}\tPassword: Faro#Blu55`), `Utente: mario\t\t${fila}\t${S.replace(/^/, 'Password: ')}`);
  // Una fila lunga si legge come una corta: dopo «Password:» la parola resta tolta, quanto che sia la fila dopo di lei.
  for (const n of [10, 200, 16000]) assert.ok(!P.oscura(`Password: tramonto${' '.repeat(n)}x`).includes('tramonto'), String(n));
  for (const t of [`x${' '.repeat(16000)}y`, `nessun segreto qui${'\t \n'.repeat(3000)}fine`]) assert.equal(P.oscura(t), t);
});

test('il cancello ricorda un testo lungo: la seconda lettura non costa, e toglie quello che toglie la prima', () => {
  const pagina = Array.from({ length: 400 }, (_, i) => `riga ${i}: utente mario${i}, password: Val${i}x!9q, nota ${'z'.repeat(120)}`).join('\n');
  const prima = P.oscuraRicordata(pagina);
  assert.equal(prima, P.oscura(pagina));
  assert.ok(!prima.includes('Val17x!9q') && prima.includes(S));
  const c = costoInUnita(() => assert.equal(P.oscuraRicordata(pagina), prima), { tetto: 0.5 });
  assert.ok(c.entro, c.come);
  const pulita = `${'una pagina qualunque, senza niente di riservato. '.repeat(100)}`;
  assert.equal(P.oscuraRicordata(pulita), pulita);
  assert.equal(P.oscuraRicordata(pulita), pulita);
  assert.equal(P.oscuraRicordata('Password: Mela!Verde77'), `Password: ${S}`);
});
