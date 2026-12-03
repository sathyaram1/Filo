// Verifica #2838, giro 1: in locale «verify-local.mjs corretto» accetta una prova del giro riparata (stesso controllo
// della consegna delle routine), ma il compito che riceve chi verifica dopo, in locale, non elenca le prove riparate da
// giudicare: in cloud dispatch le accoda alle istruzioni, in locale nessuno lo fa, e il cambio passa senza occhiata.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('r1 la verifica locale dopo una correzione elenca le prove del giro riparate da giudicare, come in cloud', () => {
  const locale = readFileSync(resolve(ROOT, 'scripts', 'verify-local.mjs'), 'utf8');
  const cloud = readFileSync(resolve(ROOT, 'scripts', 'dispatch.mjs'), 'utf8');
  // In cloud il compito del verificatore porta l'elenco: è il termine di paragone.
  expect(cloud).toMatch(/testoRiparatePerChiVerifica\(proveRiparateNelGiro\(/);
  // La consegna locale accetta le riparate: lo stesso controllo condiviso.
  expect(locale).toMatch(/controllaProveTolte\(/);
  // Il compito della verifica locale deve chiedere l'elenco delle prove riparate della cartella del giro.
  expect(locale).toMatch(/proveRiparateNelGiro|testoRiparatePerChiVerifica/);
});
