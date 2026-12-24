// #2407 giro 1 — un processo lanciato da Filo (la misura stessa su Windows, un comando nel terminale) non è un altro
// programma: la sua parte è di Filo, e Filo non propone di chiudere sé stesso.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const S = require('../../../src/main/services/batteriaSistema.js');

const finestra = (nome) => ({ chiave: nome.toLowerCase(), nome, chiudi: nome });

test('r1 un processo figlio di Filo non dà una riga «Filo» col tasto Chiudi', () => {
  const filo = { pid: 100, padre: 1, nome: 'Filo', cpuS: 50, gpuS: 0, memoriaMB: 200, nato: 1000, app: finestra('Filo') };
  const figlio = (cpuS) => ({ pid: 200, padre: 100, nome: 'powershell', cpuS, gpuS: 0, memoriaMB: 90, nato: 500_000, app: null });
  const prima = { ora: 1_000_000, processi: [filo, figlio(1)] };
  const dopo = { ora: 1_010_000, processi: [filo, figlio(9)] };
  const r = S.programmi(prima, dopo, { nuclei: 4, escludi: new Set([100]) });
  const chiudibili = r.programmi.filter((p) => p.chiudi).map((p) => p.nome);
  assert.deepEqual(chiudibili, [], 'Filo propone di chiudere sé stesso');
});
