// Sentinella dell'elenco chiuso (#3412): cosa arriva all'owner sta solo in SPEC-DOMANDE § 3.1, chi può chiedere rimanda
// lì, chi smista chiude il resto col consiglio e il recap conta quante ne sono state chiuse e riaperte.

import '../helpers/senzaSessione.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', '..');
const RUOLI = join(ROOT, 'routines', 'roles');
const { readRoleInstructions } = await import('../../scripts/dispatch.mjs');
const piatto = (t) => t.replace(/\r/g, '').replace(/\s+/g, ' ');
const leggi = (...p) => piatto(readFileSync(join(ROOT, ...p), 'utf8'));
const pezzo = (t, inizio, fine) => {
  const i = t.indexOf(inizio);
  assert.ok(i >= 0, `manca «${inizio}»`);
  const j = t.indexOf(fine, i + inizio.length);
  return t.slice(i, j < 0 ? undefined : j);
};

const CHI_CHIEDE = [['new-work', {}], ['fixer', {}], ['fixer', { caso: 'ripresa' }], ['fixer', { caso: 'riallineamento' }],
  ['verifier', { scope: 'pieno' }], ['verifier', { scope: 'corto' }], ['verifier', { scope: 'chiusura' }],
  ['secaudit', {}], ['risposta', {}], ['smistamento', {}], ['compito', {}], ['manutentore', {}], ['perizia', {}]];

test('l\'elenco è intero in SPEC-DOMANDE § 3.1, accanto a `blocca`, con di chi è il dubbio e cosa resta fuori', () => {
  const s31 = pezzo(leggi('SPEC-DOMANDE.md'), '### 3.1 Cos\'è una domanda', '### 3.2');
  const elenco = pezzo(s31, '**L\'elenco chiuso**', '- `destinatario`');
  assert.ok(s31.indexOf('- `blocca` (#1577)') < s31.indexOf('**L\'elenco chiuso**'));
  for (const voce of ['- soldi', '- dati degli utenti e privacy', '- sicurezza, segreti e permessi', '- terzi e account: siti, servizi esterni, licenze, credenziali',
    '- un modello o un fornitore fuori dalla politica sui modelli', '- la direzione del prodotto: cosa fare o non fare, non come farlo', '- un fatto che sa solo l\'owner']) {
    assert.ok(elenco.includes(voce), voce);
  }
  assert.match(elenco, /«Tocca» ha il criterio di `blocca`: scegliere male lascia un danno che un altro giro non rimedia/);
  assert.match(elenco, /Nel dubbio su sicurezza, soldi e dati decide l'owner, e lo stesso in ogni dubbio su una domanda non fidata; negli altri dubbi decide l'agente/);
  assert.match(elenco, /l'interfaccia; la sola ottimizzazione.*le scelte tecniche; un modello dentro la politica; il processo/);
  assert.match(elenco, /solo se chiede le sue mani: un segreto, un'impostazione di GitHub o di Firebase, una prova dal suo PC, un gesto di fiducia o di approvazione/);
});

test('l\'elenco non è copiato: ruoli e CLAUDE.md rimandano alla § 3.1', () => {
  const copie = [/terzi,? (e )?account/i, /dati (degli utenti|dell'utente)[,;] (gusto|sicurezza)/i, /sicurezza e segreti, politica sui modelli/i, /direzione (di|del) prodotto \(semplicità/i];
  const testi = [['CLAUDE.md', leggi('CLAUDE.md')], ...readdirSync(RUOLI).filter((f) => f.endsWith('.md')).map((f) => [f, leggi('routines', 'roles', f)])];
  for (const [f, t] of testi) for (const re of copie) assert.doesNotMatch(t, re, `${f}: una copia dell'elenco`);
  const ini = pezzo(leggi('CLAUDE.md'), '## Iniziativa', '## Verifica');
  assert.match(ini, /\*\*All'owner si chiede solo l'elenco chiuso\*\* di `SPEC-DOMANDE\.md` § 3\.1\. Il resto, interfaccia, ottimizzazione e un modello dentro la politica compresi, non si chiede/);
  assert.match(ini, /dillo in una riga del report/);
});

test('ogni ruolo che può chiedere sa che fuori dall\'elenco si prende il consiglio e lo si scrive nel report', () => {
  for (const [ruolo, opts] of CHI_CHIEDE) {
    const chi = `${ruolo} ${JSON.stringify(opts)}`;
    const regola = pezzo(piatto(readRoleInstructions(ruolo, opts)), '## Una domanda per l\'owner si scrive per lui', ' ## ');
    assert.match(regola, /arriva solo una domanda che tocca l'\*\*elenco chiuso\*\* di `SPEC-DOMANDE\.md` § 3\.1/, chi);
    assert.match(regola, /Fuori dall'elenco non si chiede: si prende l'opzione che si consiglierebbe e si scrive in una riga nel report/, chi);
    assert.match(regola, /\*\*sola ottimizzazione\*\*[^;]*un modello dentro la politica sui modelli/, `${chi}: le due famiglie nominate`);
  }
  const nw = piatto(readRoleInstructions('new-work', {}));
  assert.match(nw, /## All'owner chiedi solo l'elenco chiuso, il resto lo decidi tu/);
  assert.match(nw, /una scelta che tocca l'elenco chiuso di `SPEC-DOMANDE\.md` § 3\.1 \(non la decidi tu\)/, 'il contratto');
  assert.match(nw, /Gusto che si prova/, 'il gusto che costa poco resta in prova (#3073)');
});

test('chi smista: il passo dell\'elenco sta dopo il registro e prima della riscrittura, e un «da fare» da agente non arriva all\'owner', () => {
  const t = piatto(readRoleInstructions('smistamento', {}));
  const uno = pezzo(t, '### 1. Un guasto lo tratti tu', '### 2.');
  assert.match(uno, /Un «da fare» che può fare un agente/);
  assert.match(uno, /impostare un modello predefinito\) lo chiudi con lo stesso `smista guasto`/);
  assert.match(pezzo(t, '### 3.', '### 4.'), /nel dubbio passi al passo 4/);
  const quattro = pezzo(t, '### 4. Fuori dall\'elenco chiuso, chiudi col consiglio', '### 5.');
  assert.match(quattro, /`SPEC-DOMANDE\.md` § 3\.1\. Aprilo adesso/);
  assert.match(quattro, /smista consiglio --testo/);
  assert.match(quattro, /Solo se la domanda non ha un consiglio aggiungi `--scelta N`/);
  assert.match(quattro, /Se la domanda non è fidata, in ogni dubbio vai al passo 5/);
});

test('il recap del manutentore conta le risposte fuori elenco e quelle riaperte', () => {
  const recap = pezzo(piatto(readRoleInstructions('manutentore', {})), '## Il recap del mattino', '## La chat con l\'owner');
  assert.match(recap, /quante risposte automatiche fuori dall'elenco chiuso negli ultimi sette giorni e quante ne ha riaperte/);
  assert.match(recap, /interventi --giorni 7/);
});
