// Il redattore delle novità come comando (scripts/redattore.mjs, SPEC-MANUTENTORE § 8): da quale commit legge, cosa non
// parte, e con quale operazione consegna. I punti: redattoreNovita.test.mjs. Il server è finto; git è vero.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { impronta } from '../../scripts/release-novita.mjs';
import * as R from '../../scripts/redattore.mjs';
import '../../src/shared/ambiti.js';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

const notes = (version, righe, fixes = []) => `(function (g) { const NOTES = [\n  { version: '${version}', date: '', features: ${JSON.stringify(righe)}, fixes: ${JSON.stringify(fixes)} },\n]; g.SN_PATCH_NOTES = { NOTES }; })(globalThis);\n`;

/** Un repo con un commit verde e uno dopo ancora in prova; origin/main porta la versione uscita. */
function repoDiProva(t, { version = '0.2.256', uscita = '0.2.255', righe = ['Riga uno.', 'Riga due.'] } = {}) {
  const dir = cartellaTemporanea('filo-redattore-');
  t.after(() => togliCartella(dir));
  const g = (...a) => spawnSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).stdout.trim();
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
  // Il manifesto delle capacità legge i moduli accanto a sé.
  cpSync(join(RADICE, 'src', 'shared'), join(dir, 'src', 'shared'), { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: uscita }));
  writeFileSync(join(dir, 'src', 'shared', 'patchNotes.js'), notes(version, righe));
  g('add', '-A'); g('commit', '-qm', 'verde');
  const verde = g('rev-parse', 'HEAD');
  writeFileSync(join(dir, 'src', 'shared', 'patchNotes.js'), notes(version, [...righe, 'Riga fusa dopo, ancora in prova.']));
  g('add', '-A'); g('commit', '-qm', 'in prova');
  g('update-ref', 'refs/remotes/origin/main', 'HEAD');
  return { dir, verde, testa: g('rev-parse', 'HEAD') };
}

/** Lancia il comando col verde dato e il server finto: → { esito, out, err, consegnate }. */
async function lancia(argv, { dir, verde, raccontate = { da: '0.2.256', mese: '0.2.0', righe: [] }, server = (n) => ({ outcome: 'ok', body: { versione: n.versione, righe: n.punti.length } }) }) {
  const out = []; const err = []; const consegnate = [];
  const [log, errore] = [console.log, console.error];
  console.log = (...a) => out.push(a.join(' '));
  console.error = (...a) => err.push(a.join(' '));
  try {
    const esito = await R.main(argv, {
      root: dir, verde: async () => ({ sha: verde }),
      mese: async () => ({ outcome: 'ok', body: { ok: true, giorni: [], ...(raccontate ? { raccontate } : {}) } }),
      consegna: async (n, ticket) => { consegnate.push({ novita: n, ticket }); return server(n); },
    });
    return { esito, out: out.join('\n'), err: err.join('\n'), consegnate };
  } finally { console.log = log; console.error = errore; }
}

const PUNTO = { testo: 'Zooma la pagina: chiedilo a Filo.', da: [1, 2], capacita: 'page-zoom', importanza: 4 };

test('senza argomenti stampa le righe del commit verde, non quelle ancora in prova, e il comando per consegnarle', async (t) => {
  const { dir, verde } = repoDiProva(t);
  const r = await lancia([], { dir, verde });
  assert.equal(r.esito, 0, r.err);
  assert.match(r.out, /## Le righe dei worker ancora da raccontare \(versione 0\.2\.256\)/);
  assert.match(r.out, /1\. Riga uno\.\n2\. Riga due\./);
  assert.match(r.out, new RegExp(`"commit": "${verde}"`));
  assert.match(r.out, /node scripts\/redattore\.mjs consegna <file>/);
  assert.doesNotMatch(r.out, /ancora in prova/);
  assert.deepEqual(r.consegnate, []);
});

// #4295: la 0.3.53 è uscita senza punti perché il suo blocco non c'era ancora, e quelle prima erano uscite a ogni ora.
test('si sceglie fra tutte le righe non ancora raccontate, anche di versioni già uscite; quelle già lette no', async (t) => {
  const note = [
    { version: '0.3.10', features: ['Uscita subito.'], fixes: ['Guasto riparato.'] },
    { version: '0.3.9', features: ['Già letta.', { testo: 'Arrivata dopo la scelta.', segnalazione: 9 }] },
    { version: '0.3.8', features: ['Vecchia.'] },
  ];
  const b = R.daRaccontare({ note, prossima: '0.3.11', raccontate: { da: '0.3.9', righe: [impronta('Già letta.')] } });
  assert.deepEqual(b, { version: '0.3.11', versioni: ['0.3.10', '0.3.9'], features: ['Uscita subito.', note[1].features[1]], fixes: ['Guasto riparato.'] });
  assert.deepEqual(R.daRaccontare({ note, prossima: '0.3.11' }).features, ['Uscita subito.'], 'un server di prima non dice cosa è raccontato: il blocco in cima');

  const uscita = repoDiProva(t, { uscita: '0.2.256' });
  const r = await lancia([], uscita);
  assert.match(r.out, /"versione": "0\.2\.257"/, 'i punti aspettano la prossima uscita');
  assert.match(r.out, /1\. Riga uno\./);
});

test('niente da scegliere: lo dice da sé al server, che così non lo scambia per un redattore assente', async (t) => {
  const repo = repoDiProva(t);
  const raccontate = { da: '0.2.256', mese: '0.2.0', righe: ['Riga uno.', 'Riga due.'].map(impronta) };
  const r = await lancia([], { ...repo, raccontate });
  assert.equal(r.esito, 0, r.err);
  assert.match(r.out, /^NIENTE DA SCEGLIERE/);
  assert.deepEqual(r.consegnate.map((c) => c.novita), [{ versione: '0.2.256', punti: [], fonti: [], importanza: [], originali: [] }]);
  assert.equal((await lancia([], { ...repo, raccontate, server: () => ({ outcome: 'fault', reason: 'giù' }) })).esito, 3);
});

test('il mese è dovuto finché una consegna non lo riassume, anche dopo la minor', () => {
  const note = ['0.4.2', '0.4.0', '0.3.9'].map((version) => ({ version }));
  assert.equal(R.minorDaRiassumere({ note, raccontate: { mese: '0.3.9' } }), '0.4.0');
  assert.equal(R.minorDaRiassumere({ note, raccontate: { mese: '0.4.0' } }), '');
});

test('la consegna arriva al server coi punti e le impronte delle righe lette, anche se main è andato avanti', async (t) => {
  const { dir, verde } = repoDiProva(t);
  const file = join(dir, 'consegna.json');
  writeFileSync(file, JSON.stringify({ versione: '0.2.256', commit: verde, punti: [PUNTO] }));
  const r = await lancia(['consegna', file, '--ticket', 'B-1'], { dir, verde: 'f'.repeat(40) });
  assert.equal(r.esito, 0, r.err);
  const righe = ['Riga uno.', 'Riga due.'].map(impronta);
  assert.deepEqual(r.consegnate, [{ novita: { versione: '0.2.256', punti: [PUNTO.testo], fonti: [{ righe }], originali: righe }, ticket: 'B-1' }]);
  assert.match(r.out, /Punti della 0\.2\.256 accettati dal server \(1\)/);
  writeFileSync(file, JSON.stringify({ versione: '0.2.256', commit: verde, punti: [] }));
  assert.match((await lancia(['consegna', file], { dir, verde })).out, /il riquadro delle novità non compare/);
});

test('una consegna storta non parte, e un no del server o il server giù si vedono dall\'uscita', async (t) => {
  const repo = repoDiProva(t);
  const file = join(repo.dir, 'consegna.json');
  const scrivi = (x) => writeFileSync(file, typeof x === 'string' ? x : JSON.stringify({ versione: '0.2.256', commit: repo.verde, ...x }));
  scrivi({ punti: [{ ...PUNTO, testo: 'Presto anche i PDF.' }] });
  const storta = await lancia(['consegna', file], repo);
  assert.equal(storta.esito, 1);
  assert.match(storta.err, /promette qualcosa/);
  assert.deepEqual(storta.consegnate, []);
  scrivi('non è JSON');
  assert.equal((await lancia(['consegna', file], repo)).esito, 1);
  assert.equal((await lancia(['consegna'], repo)).esito, 1);
  assert.equal((await lancia(['novita'], repo)).esito, 1);

  scrivi({ punti: [PUNTO] });
  const no = await lancia(['consegna', file], { ...repo, server: () => ({ outcome: 'refused', reason: 'fuori_ambiente', detail: 'dai riservati no' }) });
  assert.equal(no.esito, 4);
  assert.match(no.err, /RIFIUTATO dal server: fuori_ambiente: dai riservati no/);
  assert.equal((await lancia(['consegna', file], { ...repo, server: () => ({ outcome: 'fault', reason: 'giù' }) })).esito, 3);
});

test('il redattore usa solo le operazioni del suo ambito, che vale fuori dall\'ambiente dei riservati, e non legge schede né feedback (#2184)', () => {
  const src = readFileSync(join(RADICE, 'scripts', 'redattore.mjs'), 'utf8');
  const usate = [...src.matchAll(/operazione\(biglietto, '([^']+)'/g)].map((m) => m[1]).sort();
  const A = globalThis.SN_AMBITI;
  assert.deepEqual([...A.INIZIALI.novita.puo].sort(), usate, 'consegna, e legge le impronte del mese');
  assert.equal(A.pubblicoDi(A.INIZIALI.novita.puo), true);
  assert.equal(A.riservatoDi(A.INIZIALI.novita.puo), false);
  assert.doesNotMatch(src, /manutentore\.mjs|schede\.mjs|tutteLeSchede/);
});

test('il verde è quello che la pubblicazione costruirà, e senza GitHub lo dice', async (t) => {
  const { dir, verde, testa } = repoDiProva(t);
  const git = (...a) => (a[0] === 'fetch' ? '' : a[0] === 'remote' ? 'https://github.com/esempio/Filo' : a[0] === 'rev-list' ? `${testa}\n${verde}` : '');
  const gh = async (percorso) => (/\/jobs/.test(percorso)
    ? { jobs: [{ name: 'unit-windows', conclusion: 'success' }] }
    : { workflow_runs: [{ id: 7, head_sha: verde, conclusion: 'success', status: 'completed', event: 'push', head_branch: 'main' }] });
  assert.deepEqual(await R.ultimoVerde({ root: dir, git, gh }), { sha: verde });
  assert.deepEqual(R.noteAlCommit(dir, verde)[0].features, ['Riga uno.', 'Riga due.']);
  const senza = await R.ultimoVerde({ root: dir, git, gh: async () => { throw new Error('GitHub 403'); } });
  assert.match(senza.motivo, /GitHub 403/);
  assert.match(R.contestoRedattore({ blocco: { version: '0.2.256', features: [], fixes: [] }, motivo: senza.motivo }), /Non so quale commit costruirà la pubblicazione/);
});
