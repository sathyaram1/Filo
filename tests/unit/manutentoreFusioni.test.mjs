// #3843: «le fusioni scorrono» in testa allo stato del manutentore, il segnale delle fusioni ferme e la corsia di sblocco,
// col server finto. Un numero che il server non sa è un trattino, mai uno zero.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import '../helpers/senzaSessione.mjs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import * as M from '../../scripts/manutentore.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MODULO = pathToFileURL(join(REPO, 'scripts', 'manutentore.mjs')).href;

function lancia(argv, risposte = {}) {
  const root = cartellaTemporanea('filo-manutentore-fusioni-');
  const codice = `
    const M = await import(${JSON.stringify(MODULO)});
    const R = ${JSON.stringify(risposte)};
    globalThis.fetch = async (_u, init) => { const b = JSON.parse(init.body); console.log('INVIATO ' + JSON.stringify({ op: b.op, dati: b.dati })); return { status: 200, ok: true, text: async () => JSON.stringify(R[b.op] || { ok: true }) }; };
    process.exitCode = await M.main(${JSON.stringify(argv)}, { env: { FILO_MANUTENTORE_KEY: 'k' }, root: ${JSON.stringify(root)} });`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', codice], { encoding: 'utf8', cwd: root });
  const inviati = r.stdout.split('\n').filter((l) => l.startsWith('INVIATO ')).map((l) => JSON.parse(l.slice(8)));
  return { status: r.status, out: r.stdout + r.stderr, inviati };
}

const LENTE = {
  pronti: 80, prontiServer: 12, fusi: { ultime6Ore: 3, ultime24Ore: 14 },
  primo: { num: '#3700', server: true, minuti: 90, attesa: 'suite_server' }, daPiuTempo: { num: '#3425', server: false, minuti: 540, attesa: 'unit_fusione' }, verdiInFila: 3, aspettanoMainVerde: 0,
  esiti: [{ num: '#3701', che: 'conflitto', minuti: 12, verde: true, file: ['src/shared/patchNotes.js'] }, { num: '#3702', che: 'prove_rosse', minuti: 130, server: true, prove: ['test/a.test.js'] },
    { num: '#3703', che: 'conflitto', minuti: 3, file: ['a.js', 'b.js'], altri: 4, inComune: true }, { num: '#3704', che: 'fonti_indietro', minuti: 4, server: true }],
  misuratoMinuti: 2, corsia: { num: '#3754', minuti: 20 },
};

test('una fila che si muove piano apre lo stato: pronti, fusi nelle ultime ore, da quanto aspetta il primo; sotto, gli esiti coi file e le prove', () => {
  const righe = M.righeStato({ fusioni: LENTE, fermiOwner: { riga: 'Fermi sull’owner: 3.' } });
  const testo = righe.join('\n');
  assert.equal(righe[0], 'Fusioni: pronti 80; fusi nelle ultime 6 ore 3, nelle ultime 24 14; il primo aspetta: #3700 (con parte server) da 90 min.');
  assert.match(testo, /chi aspetta da più tempo: #3425 da 9 h; con parte server 12; verdi non ancora fusi 3; aspettano main del server verde 0$/m);
  assert.match(testo, /- #3701: tornato per conflitto con main, era verde, 12 min fa; in conflitto: src\/shared\/patchNotes\.js$/m);
  assert.match(testo, /- #3702 \(server\): tornato per prove rosse, 2 h fa; prove: test\/a\.test\.js/);
  assert.match(testo, /- #3703: tornato per conflitto con main, 3 min fa; cambiati anche su main: a\.js, b\.js e altri 4$/m);
  assert.match(testo, /- #3704 \(server\): tornato perché la copia dei file di Filo che sta nel server era indietro, 4 min fa$/m);
  assert.match(testo, /corsia di sblocco: #3754, da 20 min/);
  assert.ok(righe.indexOf('Fermi sull’owner: 3.') > righe.findIndex((r) => r.includes('#3702')), 'i fermi vengono dopo');
});

test('un numero che manca è un trattino, mai uno zero: server vecchio, misura non letta, conto dei fusi fallito, fila vuota', () => {
  const NIENTE = 'Fusioni: pronti –; fusi nelle ultime 6 ore –, nelle ultime 24 –; il primo aspetta: –. La fila non è stata letta.';
  assert.equal(M.righeStato({})[0], NIENTE);
  assert.equal(M.righeStato({ fusioni: { nonLette: true, fusi: { ultime6Ore: null, ultime24Ore: null } } })[0], NIENTE);
  assert.match(M.righeStato({ fusioni: { ...LENTE, pronti: 0, primo: null, daPiuTempo: null } })[0], /pronti 0; .* il primo aspetta: nessuno\.$/);
  assert.match(M.righeStato({ fusioni: { ...LENTE, misuratoMinuti: 45, misuraVecchia: true } })[0], /ATTENZIONE: misura di 45 min fa/);
});

test('corsia: indica un lavoro o la libera, dice il rifiuto del server, e un numero storto non parte', () => {
  const messo = lancia(['corsia', '#3754'], { corsia: { ok: true, num: '#3754' } });
  assert.equal(messo.status, 0, messo.out);
  assert.deepEqual(messo.inviati, [{ op: 'corsia', dati: { numero: '3754' } }]);
  assert.match(messo.out, /#3754 è nella corsia di sblocco: passa davanti nella fila delle fusioni, coi controlli di tutti\./);
  const tolto = lancia(['corsia', 'togli'], { 'corsia.togli': { ok: true, num: '#3754' } });
  assert.deepEqual(tolto.inviati, [{ op: 'corsia.togli', dati: {} }]);
  assert.match(tolto.out, /#3754 fuori dalla corsia/);
  const no = lancia(['corsia', '3755'], { corsia: { ok: false, reason: 'non_fidato', detail: 'il feedback non è fidato' } });
  assert.equal(no.status, 4);
  assert.match(no.out, /il feedback non è fidato/);
  for (const a of [[], ['pippo']]) {
    const r = lancia(['corsia', ...a]);
    assert.notEqual(r.status, 0, a.join());
    assert.deepEqual(r.inviati, []);
  }
});

