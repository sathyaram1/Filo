// #2777: finish:check su un ramo largo non sta nelle due ore di un comando in sottofondo di Claude Code. Il lancio si
// ferma da sé fra due lotti prima del tetto, esce con un codice suo e il rilancio riprende dai verdi; chi lo lancia
// (ruoli, orchestratore) lo rilancia invece di chiamarlo guasto.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MINUTI_ANDROID, MINUTI_DOPO_GLI_SPEC, MINUTI_PREPARA_ANDROID, MINUTI_UNIT, SECONDI_PER_SPEC, SPEC_PER_LOTTO, TETTO_COMANDO_MIN, TETTO_LANCIO_MIN, USCITA_A_META,
  VAR_TETTO, apriTetto, lanciPrevisti, minutiDelTetto, minutiPreparaAndroid, stimaDelLancio, stimaDurataControlli, testoAMeta, uscitaAlTetto,
} from '../../scripts/lib/tetto-controlli.mjs';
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
  for (const outcome of ['merged', 'blocked', 'conflict', 'stale', 'boh']) assert.notEqual(exitCodeForOwnerMerge({ outcome }), USCITA_A_META);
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

// Il lancio vero al caso peggiore, spec dopo spec: ogni lancio rifà gli unit, i gruppi vanno a lotti interi e il
// primo lotto che non sta ferma tutto il resto (#2777.1).
function lanciVeri(gruppi, tettoMin, android = [0, 0]) {
  const resti = [...gruppi];
  let lanci = 0;
  while (resti.some((r) => r > 0) && lanci < 500) {
    lanci += 1;
    let min = MINUTI_UNIT[1] + (lanci === 1 ? android[1] : android[0]);
    let fermo = false;
    let lotti = 0;
    for (let g = 0; g < resti.length; g += 1) {
      const n = resti[g];
      for (let i = 0; i < n && !fermo; i += SPEC_PER_LOTTO) {
        const k = Math.min(SPEC_PER_LOTTO, n - i);
        const fine = min + (k * SECONDI_PER_SPEC[1]) / 60;
        if (lotti && fine + MINUTI_DOPO_GLI_SPEC > tettoMin) { fermo = true; break; }
        lotti += 1;
        min = fine;
        resti[g] -= k;
      }
    }
  }
  return lanci;
}

test('la stima promette i lanci che la fermata a lotti interi chiede davvero', () => {
  // Il caso della segnalazione: 334 spec stampava «fino a 2 lanci», ne servono 3.
  assert.equal(lanciVeri([334], TETTO_LANCIO_MIN), 3);
  assert.equal(stimaDurataControlli(334, TETTO_LANCIO_MIN).lanci, 3);
  assert.match(stimaDurataControlli(334, TETTO_LANCIO_MIN).testo, /fino a 3 lanci/);
  const sbagliati = [];
  for (const tetto of [TETTO_LANCIO_MIN, 45, 30]) {
    for (let n = 0; n <= 1000; n += 1) {
      const stima = stimaDurataControlli(n, tetto).lanci;
      const veri = Math.max(1, lanciVeri([n], tetto));
      if (stima !== veri) sbagliati.push(`${n} spec, tetto ${tetto}: stimati ${stima}, servono ${veri}`);
    }
  }
  assert.deepEqual(sbagliati.slice(0, 5), []);
});

test('le prove Android entrano nella durata prevista e nei lanci promessi, se girano (#3121)', () => {
  const android = { android: true };
  const senza = stimaDurataControlli(0);
  const con = stimaDurataControlli(0, 0, android);
  assert.deepEqual([con.da - senza.da, con.a - senza.a], MINUTI_ANDROID);
  assert.match(con.testo, /unit, prove Android \(da \d+ a \d+ minuti/);
  assert.doesNotMatch(con.testo, /solo unit/);
  assert.doesNotMatch(senza.testo, /Android/);
  const sbagliati = [];
  let diversi = 0;
  for (let n = 0; n <= 1000; n += 1) {
    const stima = stimaDurataControlli(n, TETTO_LANCIO_MIN, android).lanci;
    const veri = Math.max(1, lanciVeri([n], TETTO_LANCIO_MIN, MINUTI_ANDROID));
    if (stima !== veri) sbagliati.push(`${n} spec: stimati ${stima}, servono ${veri}`);
    if (stima !== stimaDurataControlli(n, TETTO_LANCIO_MIN).lanci) diversi += 1;
  }
  assert.deepEqual(sbagliati.slice(0, 5), []);
  assert.ok(diversi > 0, 'su qualche ramo largo i minuti di Android chiedono un lancio in più');
});

test('al rilancio con SDK e librerie già scaricati i lanci promessi sono quelli che servono, non uno di più (#2430.1)', () => {
  const pronto = { android: true, androidPronto: true };
  // 205 spec: il primo lancio ne lascia 105, e il rilancio li finisce da solo.
  assert.equal(stimaDurataControlli(105, TETTO_LANCIO_MIN, pronto).lanci, 1);
  assert.doesNotMatch(stimaDurataControlli(105, TETTO_LANCIO_MIN, pronto).testo, /Servono fino a/);
  const sbagliati = [];
  let diversi = 0;
  for (let n = 0; n <= 1000; n += 1) {
    const stima = stimaDurataControlli(n, TETTO_LANCIO_MIN, pronto).lanci;
    const veri = Math.max(1, lanciVeri([n], TETTO_LANCIO_MIN, [MINUTI_ANDROID[0], MINUTI_ANDROID[0]]));
    if (stima !== veri) sbagliati.push(`${n} spec: stimati ${stima}, servono ${veri}`);
    if (stima !== stimaDurataControlli(n, TETTO_LANCIO_MIN, { android: true }).lanci) diversi += 1;
  }
  assert.deepEqual(sbagliati.slice(0, 5), []);
  assert.ok(diversi > 0);
  const nomi = Array.from({ length: 205 }, (_, i) => `tests/a${i}`);
  const rilancio = stimaDelLancio([nomi, []], new Set(nomi.slice(0, 100)), TETTO_LANCIO_MIN, pronto);
  assert.equal(rilancio.lanci, 1);
  assert.match(rilancio.testo, /prove Android \(circa 1 minuto: SDK e librerie ci sono già\)/);
  assert.equal(rilancio.a - stimaDelLancio([nomi, []], new Set(nomi.slice(0, 100)), TETTO_LANCIO_MIN).a, MINUTI_ANDROID[0]);
});

test('la preparazione di Android dura al più quanto è annunciato, e mai oltre il tetto del lancio', () => {
  assert.ok(MINUTI_PREPARA_ANDROID < MINUTI_ANDROID[1], 'nei minuti annunciati stanno anche le prove');
  const dopo = (minuti, tetto = TETTO_LANCIO_MIN) => minutiPreparaAndroid(apriTetto(tetto, { inizio: 0, ora: () => minuti * 60_000 }));
  assert.equal(minutiPreparaAndroid(null), MINUTI_PREPARA_ANDROID, 'in un terminale, senza tetto');
  assert.equal(dopo(5), MINUTI_PREPARA_ANDROID);
  assert.equal(dopo(5, 20), 20 - 5 - MINUTI_DOPO_GLI_SPEC);
  assert.equal(dopo(30, 20), 1);
});

test('la stima conta aree toccate e rossi noti come gruppi, come li lancia finish:check', () => {
  const sbagliati = [];
  for (let a = 0; a <= 400; a += 7) {
    for (let b = 0; b <= 60; b += 3) {
      const stima = stimaDurataControlli([a, b], TETTO_LANCIO_MIN);
      const veri = Math.max(1, lanciVeri([a, b], TETTO_LANCIO_MIN));
      if (stima.lanci !== veri) sbagliati.push(`${a}+${b}: stimati ${stima.lanci}, servono ${veri}`);
      assert.match(stima.testo, new RegExp(`${a + b} spec|solo unit`));
    }
  }
  assert.deepEqual(sbagliati.slice(0, 5), []);
  assert.deepEqual(stimaDurataControlli([334, 0], TETTO_LANCIO_MIN), stimaDurataControlli(334, TETTO_LANCIO_MIN));
});

test('al rilancio la stima conta solo gli spec che restano, non i già verdi (#2777.1)', () => {
  const nomi = (n, p) => Array.from({ length: n }, (_, i) => `tests/${p}${i}`);
  const [aree, rossiNoti] = [nomi(334, 'a'), nomi(3, 'r')];
  const stima = (verdi) => stimaDelLancio([aree, rossiNoti], verdi, TETTO_LANCIO_MIN);
  assert.deepEqual(stima(null), stimaDurataControlli([334, 3], TETTO_LANCIO_MIN), 'senza memoria contano tutti');
  // Un lancio dopo l'altro, coi verdi che ognuno lascia: i lanci promessi scendono fino all'ultimo.
  const visti = [];
  const verdi = new Set();
  while (verdi.size < 337) {
    const s = stima(verdi);
    visti.push(s.lanci);
    if (verdi.size) assert.match(s.testo, new RegExp(`unit più ${337 - verdi.size} spec.*; ${verdi.size} già verdi`));
    [...aree, ...rossiNoti].filter((x) => !verdi.has(x)).slice(0, 160).forEach((x) => verdi.add(x));
  }
  assert.deepEqual(visti, [3, 2, 1]);
  assert.ok(stima(new Set(aree.slice(0, 160))).a < stima(null).a, 'anche la durata scende');
  const tutti = stima(verdi);
  assert.match(tutti.testo, /solo unit: gli spec scelti \(337\) sono già verdi/);
  assert.equal(tutti.lanci, 1);
  // Con le prove Android i minuti loro restano, gli spec già verdi no.
  const conAndroid = stimaDelLancio([aree, rossiNoti], verdi, TETTO_LANCIO_MIN, { android: true });
  assert.match(conAndroid.testo, /unit, prove Android \(.*\): gli spec scelti \(337\) sono già verdi/);
  assert.equal(conAndroid.a - tutti.a, MINUTI_ANDROID[1]);
  // I verdi di un altro ramo, fuori dalla scelta, non tolgono niente.
  assert.deepEqual(stima(new Set(['tests/altro'])), stima(null));
});

test('il tetto ferma al primo lotto che non sta e tutti quelli dopo, senza saltarne', () => {
  let ms = 0;
  const t = apriTetto(100, { inizio: 0, ora: () => ms });
  assert.equal(t.corre(['a']), true, 'il primo lotto parte sempre');
  ms = 95 * 60_000;
  assert.equal(t.corre(['b', 'c']), false);
  assert.equal(t.corre(['d']), false, 'dopo una fermata non parte nemmeno un lotto piccolo');
  assert.deepEqual(t.rimasti, ['b', 'c', 'd']);
});

test('il messaggio della fermata dice che non è passato, quanti ne restano e di rilanciare', () => {
  const t = testoAMeta({ minuti: 100, rimasti: ['tests/a', 'tests/b'], verdi: 170 });
  assert.match(t, /non ancora passati/);
  assert.match(t, /restano 2 spec/);
  assert.match(t, /170 sono già verdi/);
  assert.match(t, /Rilancia lo stesso comando/);
  assert.match(t, /Non è un guasto/);
  assert.deepEqual(uscitaAlTetto({ minuti: 100, rimasti: ['tests/a', 'tests/b'], verdi: 170 }), { codice: USCITA_A_META, testo: t });
});

test('con i controlli di logica già rossi il lancio fermato al tetto esce rosso, senza chiedere di rilanciare uguale', () => {
  const fine = uscitaAlTetto({ minuti: 100, rimasti: ['tests/a', 'tests/b', 'tests/c'], verdi: 40, unitRossi: true });
  assert.equal(fine.codice, 1);
  assert.equal(classificaFinish({ code: fine.codice, out: fine.testo }) === 'a-meta', false);
  assert.match(fine.testo, /^✗ Controlli di logica rossi/);
  assert.match(fine.testo, /Sistema e rilancia/);
  assert.match(fine.testo, /restavano ancora 3 spec/);
  assert.doesNotMatch(fine.testo, /a metà|Rilancia lo stesso comando|senza cambiare il ramo|Non è un guasto/);
  const android = uscitaAlTetto({ minuti: 100, rimasti: ['tests/a'], androidRosso: true });
  assert.equal(android.codice, 1, 'le prove Android rosse fermano come gli unit');
  assert.match(android.testo, /^✗ Prove Android rosse/);
});

test('finish:check passa il tetto a ogni lancio di spec ed esce a metà prima delle prove importanti', () => {
  const src = senzaCommenti('scripts/finish-local.mjs');
  const main = src.slice(src.indexOf('async function main('));
  const apre = main.indexOf('apriTetto(tettoLetto.minuti');
  assert.ok(apre > 0 && apre < main.indexOf('runSpecsALotti('), 'il tempo si conta dall\'avvio, unit compresi');
  const lanci = main.split('\n').filter((r) => r.includes('runSpecsALotti('));
  assert.equal(lanci.length, 2);
  for (const l of lanci) assert.match(l, /, corsa\.fase, tetto\)/, l.trim());
  const ferma = main.indexOf('process.exit(fine.codice)');
  assert.ok(ferma > main.lastIndexOf('runSpecsALotti('), 'dopo i rossi noti');
  assert.ok(ferma < main.indexOf("'Prove importanti'"), 'le prove importanti girano solo a spec finiti');
  assert.ok(ferma < main.lastIndexOf('testoCheckPassato('), 'un lancio a metà non dice mai «passati»');
  assert.match(main, /uscitaAlTetto\(\{[^}]*unitRossi \}\)/, 'la fermata sa se i controlli di logica sono già rossi');
  assert.doesNotMatch(main, /process\.exit\(USCITA_A_META\)/, 'nessuna strada esce a metà senza passare dalla regola');
  assert.match(main, /stimaDelLancio\(\[blocking, informative\], memoria && memoria\.verdi, tetto \? tetto\.minuti : 0, \{ android: provaAndroid, androidPronto, tempi \}\)/);
  assert.match(main, /const androidPronto = provaAndroid && existsSync\(segnoDiPronta\(join\(albero\.dir, 'android'\)\)\)/, 'lo dice il segno di prepara, non i verdi: quelli viaggiano nel piano su una macchina vuota');
  // La stima e la fermata dividono gli spec con la stessa regola.
  const lotti = src.slice(src.indexOf('export function runSpecsALotti('), src.indexOf('export { leggiSpecVerdi'));
  assert.match(lotti, /aLotti\(restano, tetto\.specPerLotto, tetto\.tempi\)/);
  assert.match(lotti, /tetto\.corre\(/);
});

test('l\'orchestratore rilancia un finish fermato a metà invece di fermarsi', () => {
  assert.equal(classificaFinish({ code: USCITA_A_META, out: 'Controlli a metà' }), 'a-meta');
  const src = senzaCommenti('scripts/lib/orchestratore.mjs');
  assert.match(src, /if \(k === 'a-meta'\) \{.*continue; \}/);
});
