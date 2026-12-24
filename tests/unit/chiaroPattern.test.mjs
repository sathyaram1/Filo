// La skill chiaro (#2534): la regola in SKILL.md, i tic di forma in un elenco a parte che si legge solo per i testi
// pubblici. I tic restano numerati senza buchi (#1484), così chi ne aggiunge uno in mezzo non lascia due «12.».

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CARTELLA = join(ROOT, '.claude', 'skills', 'chiaro');
const SKILL = readFileSync(join(CARTELLA, 'SKILL.md'), 'utf8');
const TIC = readFileSync(join(CARTELLA, 'tic-testi-pubblici.md'), 'utf8');
const voci = [...TIC.matchAll(/^(\d+)\. (.*)$/gm)];

test('i tic dei testi pubblici sono numerati da 1 senza salti né doppioni', () => {
  assert.ok(voci.length > 20, `trovati solo ${voci.length} tic: il file ha cambiato forma?`);
  assert.deepEqual(voci.map((v) => Number(v[1])), voci.map((_, i) => i + 1));
});

test('gli annunci di importanza stanno accanto a «Enfasi vuota», con almeno tre esempi e la correzione', () => {
  const i = voci.findIndex((v) => /^Annunci di importanza\./.test(v[2]));
  assert.ok(i >= 0, 'manca il pattern degli annunci di importanza');
  assert.match(voci[i - 1]?.[2] ?? '', /^Enfasi vuota\./);
  const riga = voci[i][2];
  const esempi = ['e la differenza conta', 'ecco il punto', 'questo cambia tutto', 'non è un dettaglio'];
  assert.ok(esempi.filter((e) => riga.includes(`"${e}"`)).length >= 3, riga);
  assert.match(riga, /Tagliala, o scrivi in cosa consiste la differenza/);
});

test('l\'elenco dei tic dice in cima che vale solo per un testo pubblico, e la skill ci rimanda per quelli', () => {
  assert.match(TIC.slice(0, TIC.indexOf('\n## ')), /solo per un testo pubblico/);
  assert.match(SKILL, /^\d+\. Se il testo è pubblico .*`tic-testi-pubblici\.md`/m);
});

// #1567: la skill si richiama solo se la sessione lo decide; CLAUDE.md, caricato sempre, la nomina.
test('CLAUDE.md rimanda alla skill e, per un testo pubblico, ai tic', () => {
  const md = readFileSync(join(ROOT, 'CLAUDE.md'), 'utf8').replace(/\r?\n(?=\S)/g, ' ');
  assert.match(md, /un testo destinato a un umano applica [`*]*\.claude\/skills\/chiaro\/SKILL\.md[^\n]*testo pubblico anche `tic-testi-pubblici\.md`/);
});

test('nella skill «Cosa tenere» viene prima di «Frasi»', () => {
  assert.match(SKILL, /^name: chiaro$/m);
  const tenere = SKILL.indexOf('\n## Cosa tenere\n');
  assert.ok(tenere > 0 && tenere < SKILL.indexOf('\n## Frasi\n'), 'manca la sezione «Cosa tenere» prima di «Frasi»');
});
