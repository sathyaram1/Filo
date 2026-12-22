// Il redattore delle novità (scripts/redattore.mjs, SPEC-MANUTENTORE § 8): cosa legge, cosa rifiuta prima del server, e con
// quale operazione consegna. Il server è finto; git è vero, su un repo di prova.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
  mkdirSync(join(dir, 'src', 'shared'), { recursive: true });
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
async function lancia(argv, { dir, verde, server = (n) => ({ outcome: 'ok', body: { versione: n.versione, righe: n.features.length + n.fixes.length } }) }) {
  const out = []; const err = []; const consegnate = [];
  const [log, errore] = [console.log, console.error];
  console.log = (...a) => out.push(a.join(' '));
  console.error = (...a) => err.push(a.join(' '));
  try {
    const esito = await R.main(argv, {
      root: dir, verde: async () => ({ sha: verde }),
      consegna: async (n, ticket) => { consegnate.push({ novita: n, ticket }); return server(n); },
    });
    return { esito, out: out.join('\n'), err: err.join('\n'), consegnate };
  } finally { console.log = log; console.error = errore; }
}

test('senza argomenti stampa le righe del commit verde, non quelle ancora in prova, e il comando per consegnarle', async (t) => {
  const { dir, verde } = repoDiProva(t);
  const r = await lancia([], { dir, verde });
  assert.equal(r.esito, 0, r.err);
  assert.match(r.out, /## Le righe dei worker \(versione 0\.2\.256\)/);
  assert.match(r.out, /1\. Riga uno\.\n2\. Riga due\./);
  assert.match(r.out, new RegExp(`"commit": "${verde}"`));
  assert.match(r.out, /node scripts\/redattore\.mjs consegna <file>/);
  assert.doesNotMatch(r.out, /ancora in prova/);
  assert.deepEqual(r.consegnate, []);
});

test('niente da riscrivere: una riga sola, nessuna, o una versione già uscita', async (t) => {
  const una = repoDiProva(t, { righe: ['Riga uno.'] });
  assert.match((await lancia([], una)).out, /^NIENTE DA RISCRIVERE: la 0\.2\.256 ha una riga sola\. Chiudi col rapporto\.$/);
  const uscita = repoDiProva(t, { uscita: '0.2.256' });
  assert.match((await lancia([], uscita)).out, /^NIENTE DA RISCRIVERE: la 0\.2\.256 è già uscita/);
  assert.match(R.nienteDaRiscrivere({ version: '0.2.256' }), /nessuna riga/);
  assert.equal(R.nienteDaRiscrivere({ version: '0.2.256', features: ['A.'], fixes: ['B.'] }, '0.2.255'), '');
  assert.equal(R.nienteDaRiscrivere({ version: '0.10.0', features: ['A.', 'B.'] }, '0.9.9'), '', 'le versioni si confrontano per numeri');
});

test('la consegna arriva al server con le righe e le impronte di quelle lette, anche se main è andato avanti', async (t) => {
  const { dir, verde } = repoDiProva(t);
  const file = join(dir, 'consegna.json');
  writeFileSync(file, JSON.stringify({ versione: '0.2.256', commit: verde, features: [{ testo: 'Riga uno e due insieme.', da: [1, 2] }], fixes: [] }));
  const r = await lancia(['consegna', file, '--ticket', 'B-1'], { dir, verde: 'f'.repeat(40) });
  assert.equal(r.esito, 0, r.err);
  assert.deepEqual(r.consegnate, [{
    novita: { versione: '0.2.256', features: ['Riga uno e due insieme.'], fixes: [], originali: ['Riga uno.', 'Riga due.'].map(impronta) },
    ticket: 'B-1',
  }]);
  assert.match(r.out, /Novità della 0\.2\.256 accettate dal server \(1 righe\)/);
});

test('una consegna storta non parte, e un no del server o il server giù si vedono dall\'uscita', async (t) => {
  const repo = repoDiProva(t);
  const file = join(repo.dir, 'consegna.json');
  const scrivi = (x) => writeFileSync(file, typeof x === 'string' ? x : JSON.stringify({ versione: '0.2.256', commit: repo.verde, ...x }));
  scrivi({ features: ['Presto anche i PDF.'] });
  const storta = await lancia(['consegna', file], repo);
  assert.equal(storta.esito, 1);
  assert.match(storta.err, /non dice da quali righe dei worker nasce/);
  assert.deepEqual(storta.consegnate, []);
  scrivi('non è JSON');
  assert.equal((await lancia(['consegna', file], repo)).esito, 1);
  assert.equal((await lancia(['consegna'], repo)).esito, 1);
  assert.equal((await lancia(['novita'], repo)).esito, 1);

  scrivi({ features: ['Riga uno.', 'Riga due.'] });
  const no = await lancia(['consegna', file], { ...repo, server: () => ({ outcome: 'refused', reason: 'fuori_ambiente', detail: 'dai riservati no' }) });
  assert.equal(no.esito, 4);
  assert.match(no.err, /RIFIUTATO dal server: fuori_ambiente: dai riservati no/);
  assert.equal((await lancia(['consegna', file], { ...repo, server: () => ({ outcome: 'fault', reason: 'giù' }) })).esito, 3);
});

test('il redattore consegna con un\'operazione che vale solo fuori dall\'ambiente dei riservati, e non legge schede né feedback (#2184)', () => {
  const src = readFileSync(join(RADICE, 'scripts', 'redattore.mjs'), 'utf8');
  const op = /operazione\(biglietto, '([^']+)'/.exec(src)[1];
  const A = globalThis.SN_AMBITI;
  assert.equal(A.pubblicoDi(A.AMBITI.novita.puo), true);
  assert.ok(A.AMBITI.novita.puo.includes(op), `${op} sta nell'ambito del redattore`);
  assert.deepEqual([...A.AMBITI.novita.puo], [op], 'consegna e basta');
  assert.doesNotMatch(src, /manutentore\.mjs|schede\.mjs|tutteLeSchede/);
});

test('un link nuovo e una versione diversa si rifiutano', () => {
  const blocco = { version: '0.2.255', features: ['Le schede si trascinano. Guida su https://filo.app/guida'], fixes: ['Il menu si apre.'] };
  const base = { versione: '0.2.255', features: [{ testo: 'Le schede si trascinano (guida su https://filo.app/guida).', da: [1] }], fixes: ['Il menu si apre.'] };
  assert.equal(R.controllaNovita(base, { blocco }).ok, true);
  const link = R.controllaNovita({ ...base, fixes: [{ testo: 'Il menu si apre: vedi www.altro.example/x', da: [2] }] }, { blocco });
  assert.match(link.errori.join('\n'), /link che le righe dei worker non avevano: www\.altro\.example\/x/);
  assert.match(R.controllaNovita({ ...base, versione: '0.2.254' }, { blocco }).errori[0], /il blocco in cima è 0\.2\.255/);
  assert.match(R.controllaNovita({ versione: '0.2.255' }, { blocco }).errori.join('\n'), /almeno una riga/);
});

test('una promessa si riconosce dal non avere fonte, e le parole fanno da rete sulle righe che una fonte la dichiarano', () => {
  const blocco = { version: '0.2.256', features: ['Le schede si trascinano fra le finestre.', 'Il menu si apre più in fretta.'], fixes: ['Il download non si blocca.'] };
  const prova = (righe, b = blocco) => R.controllaNovita({ versione: '0.2.256', features: righe }, { blocco: b });
  for (const riga of ['Tra poco potrai allegare i PDF.', 'Il supporto ai PDF è quasi pronto.', 'I PDF sono il prossimo passo.', 'Coming soon: audio.']) {
    assert.match(prova([riga]).errori.join('\n'), /non dice da quali righe dei worker nasce/, riga);
  }
  for (const testo of ['I formati audio arriveranno con il prossimo aggiornamento.', 'Nella prossima versione: i formati audio.', 'Stiamo preparando i formati audio.',
    'In futuro anche i formati audio.', 'Verrà aggiunto il supporto ai PDF.', 'Lavoriamo per portare le schede sul telefono.', 'Domani arriva la chat condivisa.',
    'Le schede si trascinano, e presto anche fra i dispositivi.']) {
    assert.match(prova([{ testo, da: [1] }]).errori.join('\n'), /promette qualcosa che le sue righe non dicono/, testo);
  }
  // Se la parola sta già nella riga del worker non è una promessa del redattore.
  const domani = { version: '0.2.256', features: ['Il calendario mostra gli impegni di domani.'], fixes: [] };
  assert.equal(prova([{ testo: 'Gli impegni di domani nel calendario.', da: [1] }], domani).ok, true);
  assert.equal(prova([{ testo: 'Ora il prossimo video parte da solo.', da: [1] }]).ok, true);
  // Una riga copiata uguale ha già la sua fonte; una riscritta la cita, features e fixes contati di seguito.
  assert.equal(prova(['Il menu si apre più in fretta.']).ok, true);
  const buona = prova([{ testo: 'Schede trascinabili fra le finestre, e un download che non si blocca.', da: [1, 3] }]);
  assert.equal(buona.ok, true, (buona.errori || []).join('\n'));
  assert.deepEqual(buona.novita.features, ['Schede trascinabili fra le finestre, e un download che non si blocca.']);
  for (const da of [[], [0], [4], ['1'], 1.5]) {
    assert.match(prova([{ testo: 'Schede trascinabili.', da }]).errori.join('\n'), /da sono i numeri delle righe dei worker da cui nasce, da 1 a 3/, JSON.stringify(da));
  }
  assert.match(R.contestoRedattore({ blocco }), /Novità:\n1\. Le schede si trascinano fra le finestre\.\n2\. Il menu si apre più in fretta\.\n\nCorrezioni:\n3\. Il download non si blocca\./);
});

test('una riga tiene la segnalazione delle righe lette, e la consegna porta le impronte di quelle righe', () => {
  const blocco = { version: '0.2.255', features: [{ testo: 'Le novità in una pagina.', segnalazione: 1956 }, 'Il menu si apre.'], fixes: ['Download più veloci.'] };
  const base = { versione: '0.2.255', features: [{ testo: 'Tutte le novità in una pagina, e il menu si apre.', segnalazione: 1956, da: [1, 2] }], fixes: ['Download più veloci.'] };
  const buona = R.controllaNovita(base, { blocco });
  assert.equal(buona.ok, true, (buona.errori || []).join('\n'));
  assert.deepEqual(buona.novita.features, [{ testo: 'Tutte le novità in una pagina, e il menu si apre.', segnalazione: 1956 }]);
  assert.deepEqual(buona.novita.originali, ['Le novità in una pagina.', 'Il menu si apre.', 'Download più veloci.'].map(impronta));
  const errori = (features, b = blocco) => R.controllaNovita({ versione: '0.2.255', features }, { blocco: b }).errori.join('\n');
  assert.match(errori([{ testo: 'Altro.', segnalazione: 42 }]), /la segnalazione 42 non sta fra le righe dei worker/);
  assert.match(errori([{ testo: 'Altro.', segnalazione: 'tanti' }]), /segnalazione è il numero intero/);
  assert.match(errori([{ testo: '   ', segnalazione: 1956 }]), /riga vuota/);
  assert.match(R.contestoRedattore({ blocco }), /1\. \[segnalazione 1956\] Le novità in una pagina\./);
  // Dimenticata dal redattore, la segnalazione viene dalle righe d'origine (citate in da, o copiate uguali).
  const dimenticata = R.controllaNovita({ ...base, features: [{ testo: 'Novità e menu.', da: [1, 2] }, 'Le novità in una pagina.'] }, { blocco });
  assert.deepEqual(dimenticata.novita.features, [{ testo: 'Novità e menu.', segnalazione: 1956 }, { testo: 'Le novità in una pagina.', segnalazione: 1956 }]);
  // #2270: da righe con segnalazioni diverse la riga le tiene tutte, come la riga di un pacchetto.
  const due = { version: '0.2.255', features: [{ testo: 'A.', segnalazione: 1956 }, { testo: 'B.', segnalazione: 1960 }], fixes: [] };
  const righe = (features) => R.controllaNovita({ versione: '0.2.255', features }, { blocco: due }).novita.features;
  assert.deepEqual(righe([{ testo: 'A e B.', da: [1, 2] }]), [{ testo: 'A e B.', segnalazione: [1956, 1960] }]);
  assert.deepEqual(righe([{ testo: 'A e B.', da: [1, 2], segnalazione: 1960 }]), [{ testo: 'A e B.', segnalazione: 1960 }]);
  assert.deepEqual(righe([{ testo: 'A e B.', da: [1, 2], segnalazione: [1956, 1960] }]), [{ testo: 'A e B.', segnalazione: [1956, 1960] }]);
  assert.match(errori([{ testo: 'A.', segnalazione: [1956, 42] }], due), /la segnalazione 42 non sta/);
  assert.match(errori([{ testo: 'A.', segnalazione: [1956, 1956] }], due), /l'elenco dei numeri/);
  assert.match(R.contestoRedattore({ blocco: { version: '0.2.255', features: [{ testo: 'A e B.', segnalazione: [1956, 1960] }], fixes: [] } }), /1\. \[segnalazioni 1956, 1960\] A e B\./);
});

test('il verde è quello che la pubblicazione costruirà, e senza GitHub lo dice', async (t) => {
  const { dir, verde, testa } = repoDiProva(t);
  const git = (...a) => (a[0] === 'fetch' ? '' : a[0] === 'remote' ? 'https://github.com/esempio/Filo' : a[0] === 'rev-list' ? `${testa}\n${verde}` : '');
  const gh = async (percorso) => (/\/jobs/.test(percorso)
    ? { jobs: [{ name: 'unit-windows', conclusion: 'success' }] }
    : { workflow_runs: [{ id: 7, head_sha: verde, conclusion: 'success', status: 'completed', event: 'push', head_branch: 'main' }] });
  assert.deepEqual(await R.ultimoVerde({ root: dir, git, gh }), { sha: verde });
  assert.deepEqual(R.bloccoAlCommit(dir, verde).features, ['Riga uno.', 'Riga due.']);
  const senza = await R.ultimoVerde({ root: dir, git, gh: async () => { throw new Error('GitHub 403'); } });
  assert.match(senza.motivo, /GitHub 403/);
  assert.match(R.contestoRedattore({ blocco: { version: '0.2.256', features: [], fixes: [] }, motivo: senza.motivo }), /Non so quale commit costruirà la pubblicazione/);
});
