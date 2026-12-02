// #2777: finish:check su un ramo largo non sta nelle due ore di un comando in sottofondo di Claude Code. Il lancio si
// ferma da sé fra due lotti prima del tetto, esce con un codice suo e il rilancio riprende dai verdi; chi lo lancia
// (ruoli, orchestratore) lo rilancia invece di chiamarlo guasto.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MINUTI_DOPO_GLI_SPEC, SECONDI_PER_SPEC, SPEC_PER_LOTTO, TETTO_COMANDO_MIN, TETTO_LANCIO_MIN, USCITA_A_META, VAR_TETTO,
  apriTetto, lanciPrevisti, minutiDelTetto, testoAMeta,
} from '../../scripts/lib/tetto-controlli.mjs';
import { stimaDurataControlli } from '../../scripts/finish-local.mjs';
import { exitCodeForOwnerMerge } from '../../scripts/lib/owner-merge.mjs';
import { classificaFinish } from '../../scripts/lib/orchestratore.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const senzaCommenti = (f) => readFileSync(resolve(ROOT, f), 'utf8').split('\n').filter((r) => !/^\s*(\/\/|\*|\/\*)/.test(r)).join('\n');

test('il tetto c\'è dentro Claude Code, non in un terminale, e la variabile lo cambia o lo toglie', () => {
  assert.deepEqual(minutiDelTetto({ CLAUDECODE: '1' }), { minuti: TETTO_LANCIO_MIN });
  assert.deepEqual(minutiDelTetto({}), { minuti: 0 });
  assert.deepEqual(minutiDelTetto({ CLAUDECODE: '1', [VAR_TETTO]: '0' }), { minuti: 0 });
  assert.deepEqual(minutiDelTetto({ [VAR_TETTO]: '45' }), { minuti: 45 });
  assert.deepEqual(minutiDelTetto({ CLAUDECODE: '1', [VAR_TETTO]: '  ' }), { minuti: TETTO_LANCIO_MIN });
  for (const brutto of ['mezz\'ora', '-5']) assert.match(minutiDelTetto({ [VAR_TETTO]: brutto }).errore, /non è un numero di minuti/, brutto);
  assert.equal(apriTetto(0), null);
});

test('il tetto del lancio lascia allo spec più lento il margine prima che il comando muoia', () => {
  assert.ok(TETTO_LANCIO_MIN + 10 <= TETTO_COMANDO_MIN, `${TETTO_LANCIO_MIN} contro ${TETTO_COMANDO_MIN}`);
  // Un lotto a tempo è corto: la decisione di fermarsi arriva ogni dieci minuti circa, non ogni ora.
  assert.ok((SPEC_PER_LOTTO * SECONDI_PER_SPEC[1]) / 60 <= 15);
  // Il codice d'uscita non si confonde con quelli della fusione né con un rosso.
  for (const outcome of ['merged', 'blocked', 'conflict', 'stale', 'unit_rossi', 'boh']) assert.notEqual(exitCodeForOwnerMerge({ outcome }), USCITA_A_META);
  assert.notEqual(USCITA_A_META, 1);
});

test('il primo lotto parte sempre, gli altri solo se finiscono prima del tetto', () => {
  let ms = 0;
  const t = apriTetto(100, { inizio: 0, ora: () => ms });
  ms = 99 * 60_000;
  assert.equal(t.cePosto(SPEC_PER_LOTTO), true, 'un lancio lento va avanti comunque di un lotto');
  t.lottoCorso();
  assert.equal(t.cePosto(1), false);
  ms = 0;
  t.lottoCorso();
  const ultimo = 100 - MINUTI_DOPO_GLI_SPEC - (SPEC_PER_LOTTO * SECONDI_PER_SPEC[1]) / 60;
  ms = ultimo * 60_000;
  assert.equal(t.cePosto(SPEC_PER_LOTTO), true, 'lotto e prove importanti finiscono al tetto');
  ms += 60_000;
  assert.equal(t.cePosto(SPEC_PER_LOTTO), false);
});

test('la durata prevista dice quanti lanci servono quando passa il tetto, e niente quando ci sta', () => {
  // Il ramo di #2555: 334 spec, da 115 a 175 minuti.
  const largo = stimaDurataControlli(334, TETTO_LANCIO_MIN);
  assert.equal(largo.lanci, lanciPrevisti(334, TETTO_LANCIO_MIN));
  assert.ok(largo.lanci >= 2);
  assert.match(largo.testo, new RegExp(`tetto di un lancio \\(${TETTO_LANCIO_MIN} minuti\\)[\\s\\S]*riprende dai verdi[\\s\\S]*${largo.lanci} lanci`));
  const corto = stimaDurataControlli(40, TETTO_LANCIO_MIN);
  assert.equal(corto.lanci, 1);
  assert.doesNotMatch(corto.testo, /tetto/);
  assert.doesNotMatch(stimaDurataControlli(334).testo, /tetto/, 'senza tetto (un terminale) non promette fermate');
  // Ogni lancio previsto sta sotto il tetto del comando anche al caso peggiore della stima.
  const perLancio = Math.ceil(334 / largo.lanci);
  assert.ok(8 + (perLancio * SECONDI_PER_SPEC[1]) / 60 + MINUTI_DOPO_GLI_SPEC <= TETTO_LANCIO_MIN);
});

test('il messaggio della fermata dice che non è passato, quanti ne restano e di rilanciare', () => {
  const t = testoAMeta({ minuti: 100, rimasti: ['tests/a', 'tests/b'], verdi: 170 });
  assert.match(t, /non ancora passati/);
  assert.match(t, /restano 2 spec/);
  assert.match(t, /170 sono già verdi/);
  assert.match(t, /Rilancia lo stesso comando/);
  assert.match(t, /Non è un guasto/);
});

test('finish:check passa il tetto a ogni lancio di spec ed esce a metà prima delle prove importanti', () => {
  const src = senzaCommenti('scripts/finish-local.mjs');
  const main = src.slice(src.indexOf('async function main('));
  const apre = main.indexOf('apriTetto(tettoLetto.minuti');
  assert.ok(apre > 0 && apre < main.indexOf('runSpecsALotti('), 'il tempo si conta dall\'avvio, unit compresi');
  const lanci = main.split('\n').filter((r) => r.includes('runSpecsALotti('));
  assert.equal(lanci.length, 2);
  for (const l of lanci) assert.match(l, /, corsa\.fase, tetto\)/, l.trim());
  const ferma = main.indexOf('process.exit(USCITA_A_META)');
  assert.ok(ferma > main.lastIndexOf('runSpecsALotti('), 'dopo i rossi noti');
  assert.ok(ferma < main.indexOf("'Prove importanti'"), 'le prove importanti girano solo a spec finiti');
  assert.ok(ferma < main.indexOf('Controlli passati'), 'un lancio a metà non dice mai «passati»');
  assert.match(main, /stimaDurataControlli\(qui\.length, tetto \? tetto\.minuti : 0\)/);
});

test('l\'orchestratore rilancia un finish fermato a metà invece di fermarsi', () => {
  assert.equal(classificaFinish({ code: USCITA_A_META, out: 'Controlli a metà' }), 'a-meta');
  const src = senzaCommenti('scripts/lib/orchestratore.mjs');
  assert.match(src, /if \(k === 'a-meta'\) \{[^}]*continue; \}/);
});

test('i ruoli dicono di rilanciare un finish:check fermato a metà', () => {
  for (const f of ['_contratto-worker.md', '_critica-e-livelli.md']) {
    const testo = readFileSync(resolve(ROOT, 'routines', 'roles', f), 'utf8');
    assert.match(testo, new RegExp(`a metà[^]{0,200}${USCITA_A_META}|${USCITA_A_META}[^]{0,200}a metà`), f);
    assert.match(testo, /rilancia/i, f);
  }
});
