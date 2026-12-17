// #1553: chi corregge contesta una prova del giro sbagliata invece di restare fermo; il rifiuto per un aiuto cambiato
// lo nomina; chi verifica dopo riceve le contestazioni e dichiara le prove dei giri passati che cambia o toglie.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { togliCartella } from '../helpers/percorsi.mjs';
import { sorgenteDispatch } from '../helpers/sorgenteDispatch.mjs';
import { giroFinto, preparaFinto, provaFinta } from '../helpers/giroFinto.mjs';
import { controllaProveTolte, proveDeiGiriPassatiCambiate, rigaGiriPassati } from '../../scripts/lib/prove-tolte.mjs';
import {
  contestazioniDalMessaggio, contestazioniNelGiro, contestazioniStorte, estraiContestazioni, registraContestazioni, testoContestate,
  testoContestatePerChiVerifica,
} from '../../scripts/lib/dichiarazioni-del-giro.mjs';
import { leggiOpzioniRegistrazione } from '../../scripts/lib/dispatch-stato.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CARTELLA = 'tests/verifica/1054';
const AIUTO = 'tests/helpers/menuContestuale.mjs';
const R1 = `${CARTELLA}/giro3-r1-menu.spec.mjs`;
const R2 = `${CARTELLA}/giro3-r2-salva.spec.mjs`;
const PERCHE = 'cerca il menu solo nello strato della finestra principale, non in quello della finestrella di accesso';

// Il caso vero di #1054: la prova r1 usa un aiuto comune, che la correzione cambia; com'era, sul codice nuovo è rossa.
function giro1054() {
  const t = giroFinto({
    [R1]: provaFinta([['', 'r1 il menu si apre', AIUTO]]),
    [R2]: provaFinta([['', 'r2 salva', 'stato-salva.txt']]),
    [AIUTO]: 'export const strato = "principale"; // rotto\n',
    'stato-salva.txt': 'rotto\n',
  });
  t.scrivi(AIUTO, 'export const strato = "accesso";\n');
  t.scrivi('stato-salva.txt', 'corretto\n');
  t.commit('correzione: il menu nella finestrella di accesso, e salva');
  return t;
}
const consegna = (t, extra = {}) => controllaProveTolte({
  shaPrima: t.critica, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: () => {}, conPulizia: false, cartella: CARTELLA, ...extra,
});

test('il rifiuto per un aiuto cambiato nomina l\'aiuto, dice di rimetterlo e cita la contestazione', () => {
  const t = giro1054();
  try {
    const e = consegna(t);
    assert.equal(e.ferma, true);
    assert.match(e.testo, /giro3-r1-menu\.spec\.mjs \(usa tests\/helpers\/menuContestuale\.mjs\)/);
    assert.match(e.testo, /L'aiuto tests\/helpers\/menuContestuale\.mjs è cambiato dopo la critica/);
    assert.match(e.testo, /va rimesso anche lui \(git checkout [0-9a-f]{12} -- tests\/helpers\/menuContestuale\.mjs\)/);
    assert.match(e.testo, /--contesta <prova> "<perché>"/);
  } finally {
    togliCartella(t.dir);
  }
});

test('una prova contestata non ferma la consegna e ne porta l\'esito; una rossa non contestata la ferma ancora', () => {
  const t = giro1054();
  try {
    const e = consegna(t, { contestate: [{ prova: R1, perche: PERCHE }] });
    assert.equal(e.ferma, false, e.testo);
    assert.deepEqual(e.contestate, [{ prova: R1, perche: PERCHE, rossa: true, casi: ['r1 il menu si apre'] }]);
    assert.match(e.testo, /contestate da chi ha corretto/);
    // La seconda porta torna aperta: la contestazione di r1 non la copre.
    t.scrivi('stato-salva.txt', 'rotto\n');
    t.commit('la correzione di salva tolta');
    t.g('rm', '-q', R2);
    t.commit('e la prova rossa di r2 tolta');
    const f = consegna(t, { contestate: [{ prova: R1, perche: PERCHE }] });
    assert.equal(f.ferma, true);
    assert.match(f.testo, /giro3-r2-salva\.spec\.mjs/);
    assert.doesNotMatch(f.testo.split('Prove del giro contestate')[0], /giro3-r1-menu/);
  } finally {
    togliCartella(t.dir);
  }
});

test('si contesta solo una prova della cartella del giro di questo feedback, com\'era, con un perché', () => {
  assert.deepEqual(contestazioniStorte([{ prova: R1, perche: PERCHE }], CARTELLA), []);
  assert.match(contestazioniStorte([{ prova: 'tests/verifica/999/giro1-r1-x.spec.mjs', perche: PERCHE }], CARTELLA)[0], /solo le prove di tests\/verifica\/1054\//);
  assert.match(contestazioniStorte([{ prova: `${CARTELLA}/../999/giro1-r1-x.spec.mjs`, perche: PERCHE }], CARTELLA)[0], /solo le prove/);
  assert.match(contestazioniStorte([{ prova: 'tests/menu.spec.mjs', perche: PERCHE }], CARTELLA)[0], /solo le prove/);
  assert.match(contestazioniStorte([{ prova: `${CARTELLA}/voci.json`, perche: PERCHE }], CARTELLA)[0], /non è una prova/);
  assert.match(contestazioniStorte([{ prova: R1, perche: 'sbagliata' }], CARTELLA)[0], /almeno 20/);
  assert.match(contestazioniStorte([{ prova: R1, perche: PERCHE }, { prova: R1, perche: PERCHE }], CARTELLA)[0], /due volte/);
  assert.match(contestazioniStorte([{ prova: R1, perche: PERCHE }], '')[0], /non so qual è la cartella/);
  const t = giro1054();
  try {
    const fuori = consegna(t, { contestate: [{ prova: 'tests/verifica/999/giro1-r1-x.spec.mjs', perche: PERCHE }] });
    assert.equal(fuori.ferma, true);
    assert.match(fuori.testo, /--contesta non vale così/);
    t.scrivi(R1, provaFinta([['', 'r1 il menu si apre', 'stato-salva.txt']]));
    t.commit('la prova contestata cambiata');
    const cambiata = consegna(t, { contestate: [{ prova: R1, perche: PERCHE }] });
    assert.equal(cambiata.ferma, true);
    assert.match(cambiata.testo, /una prova contestata resta com'era/);
  } finally {
    togliCartella(t.dir);
  }
});

test('--contesta si legge in coppia e si ripete, su --record-fixed e su verify-local corretto', () => {
  const r = leggiOpzioniRegistrazione(['--record-fixed', 'id', 'report', '--contesta', R1, PERCHE, `--contesta=${R2}`, 'perché due']);
  assert.equal(r.error, '');
  assert.deepEqual(r.args, ['--record-fixed', 'id', 'report']);
  assert.deepEqual(r.valori['--contesta'], [{ prova: R1, perche: PERCHE }, { prova: R2, perche: 'perché due' }]);
  assert.match(leggiOpzioniRegistrazione(['--record-fixed', 'id', 'report', '--contesta', R1]).error, /--contesta vuole la prova del giro/);
  assert.match(leggiOpzioniRegistrazione(['--record-verifier', 'id', 'x', '--contesta', R1, PERCHE]).error, /non vale con --record-verifier/);
  const l = estraiContestazioni(['report', '--contesta', R1, PERCHE]);
  assert.deepEqual(l, { resto: ['report'], contestate: [{ prova: R1, perche: PERCHE }], errore: '' });
  assert.match(estraiContestazioni(['report', '--contesta', R1]).errore, /--contesta vuole la prova/);
});

test('le contestazioni vanno nel testo della consegna e, in un commit vuoto, a chi verifica dopo', () => {
  const esiti = [{ prova: R1, perche: PERCHE, rossa: true, casi: ['r1 il menu si apre'] }];
  assert.match(testoContestate(esiti), new RegExp(`${R1}: ${PERCHE} \\(ultimo esito: rossa sul codice nuovo, casi rossi «r1 il menu si apre»\\)`));
  const t = giro1054();
  try {
    const prima = t.g('rev-parse', 'HEAD');
    const s = registraContestazioni(esiti, t.dir);
    assert.notEqual(s.sha, prima);
    assert.equal(t.g('diff', '--name-only', prima, s.sha), '', 'il commit è vuoto');
    assert.equal(registraContestazioni(esiti, t.dir).sha, s.sha, 'rilanciata, la consegna non ne aggiunge un altro');
    const lette = contestazioniNelGiro('#1054', t.dir);
    assert.deepEqual(lette, [{ prova: R1, perche: PERCHE, esito: 'rossa sul codice nuovo, casi rossi «r1 il menu si apre»' }]);
    const testo = testoContestatePerChiVerifica(lette);
    assert.match(testo, /## Prove del giro contestate da chi ha corretto/);
    assert.match(testo, new RegExp(`${R1}: ${PERCHE} \\(alla consegna: rossa`));
    assert.match(testo, /Se la porta è ancora aperta, la prova aveva ragione: è un rilievo/);
    // Chi ha verificato dopo ha toccato la cartella: le contestazioni di prima non si ripropongono.
    t.scrivi(`${CARTELLA}/giro4-r1-nuova.spec.mjs`, provaFinta([['', 'r1 x', 'stato-salva.txt']]));
    t.commit('verifica #1054 giro 4: prove');
    assert.deepEqual(contestazioniNelGiro('1054', t.dir), []);
  } finally {
    togliCartella(t.dir);
  }
  assert.deepEqual(contestazioniDalMessaggio('x\n\nFilo-contesta: {storto\nFilo-contesta: {"prova":"a.spec.mjs","perche":"p"}'), [{ prova: 'a.spec.mjs', perche: 'p', esito: '' }]);
});

test('la consegna e il ruolo di chi verifica portano le contestazioni, in cloud e in locale', () => {
  const dispatch = sorgenteDispatch(ROOT);
  assert.match(dispatch, /report = `\$\{report\}\\n\\n\$\{testoContestate\(tolte\.contestate\)\}`/);
  assert.match(dispatch, /registraContestazioni\(tolte\.contestate, ROOT\)/);
  assert.match(dispatch, /recordFixed\([^)]*opz\['--contesta'\]/);
  assert.match(dispatch, /testoContestatePerChiVerifica\(contestazioniNelGiro\(numGiro, ROOT/);
  const locale = readFileSync(resolve(ROOT, 'scripts', 'verify-local.mjs'), 'utf8');
  assert.match(locale, /contestate: contestateLocali/);
  assert.match(locale, /registraContestazioni\(tolte\.contestate, ROOT\)/);
  assert.match(locale, /testoContestatePerChiVerifica\(contestazioniNelGiro\(/);
});

test('chi verifica e cambia o toglie prove dei giri passati, o un aiuto che usano, lo trova dichiarato nella critica', () => {
  const R3 = `${CARTELLA}/giro2-r1-titolo.spec.mjs`;
  const t = giroFinto({}, {
    avvio: {
      [R1]: provaFinta([['', 'r1 il menu si apre', AIUTO]]), [R2]: provaFinta([['', 'r2 salva', 'stato-salva.txt']]),
      [R3]: provaFinta([['', 'r1 titolo', 'stato-salva.txt']]), [AIUTO]: 'export const strato = "principale";\n',
      'tests/verifica/altro/giro1-r1-x.spec.mjs': provaFinta([]),
    },
  });
  try {
    assert.deepEqual(proveDeiGiriPassatiCambiate(t.avvio, t.dir), [], 'la critica senza prove cambiate non dichiara niente');
    t.scrivi(R2, provaFinta([['', 'r2 salva', 'altro.txt']]));
    t.g('rm', '-q', R3);
    t.scrivi(AIUTO, 'export const strato = "accesso";\n');
    t.scrivi(`${CARTELLA}/giro4-r1-nuova.spec.mjs`, provaFinta([]));
    t.commit('verifica giro 4: prove');
    const l = proveDeiGiriPassatiCambiate(t.avvio, t.dir);
    assert.deepEqual(l.map((x) => [x.prova, x.come, x.aiuti]).sort(), [
      [R2, 'cambiata', []],
      [R3, 'tolta', []],
      [R1, 'invariata', [AIUTO]],
    ].sort());
    const riga = rigaGiriPassati(l);
    assert.match(riga, /^Prove dei giri passati cambiate o tolte da questa verifica: /);
    assert.match(riga, /giro3-r1-menu\.spec\.mjs \(invariata; usa tests\/helpers\/menuContestuale\.mjs, cambiato\)/);
    assert.doesNotMatch(riga, /giro4-r1-nuova/, 'le prove scritte adesso non sono di un giro passato');
    assert.doesNotMatch(riga, /\[/, 'la riga non sembra un rilievo');
  } finally {
    togliCartella(t.dir);
  }
  const dispatch = sorgenteDispatch(ROOT);
  assert.match(dispatch, /rigaGiriPassati\(proveDeiGiriPassatiCambiate\(avvio, ROOT\)\)/);
  assert.match(readFileSync(resolve(ROOT, 'scripts', 'verify-local.mjs'), 'utf8'), /rigaGiriPassati\(proveDeiGiriPassatiCambiate\(prev\.requestedSha, ROOT\)\)/);
});
