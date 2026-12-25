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

const FERME = {
  ferme: true,
  app: { ferma: true, pronti: 80, ultimaFusione: { minuti: 185, at: '2026-12-24T13:25:00.000Z', num: '#3425' }, daMinuti: 185, causa: { codice: 'conflitti', riga: '14 lavori arrivati in testa e tornati indietro per conflitto con main' }, allarme: '#3850' },
  server: { ferma: false, pronti: 0, ultimaFusione: null },
  testa: { num: '#3700', server: true, minuti: 90, attesa: 'suite' }, verdiInFila: 3, aspettanoMainVerde: 0,
  esiti: [{ num: '#3701', che: 'conflitto', minuti: 12, verde: true, file: ['src/shared/patchNotes.js'] }, { num: '#3702', che: 'prove_rosse', minuti: 130, server: true, prove: ['test/a.test.js'] },
    { num: '#3703', che: 'conflitto', minuti: 3, file: ['a.js', 'b.js'], altri: 4, inComune: true }, { num: '#3704', che: 'fonti_indietro', minuti: 4, server: true }],
  misuratoMinuti: 2, corsia: { num: '#3754', minuti: 20 },
};

test('le fusioni ferme aprono lo stato, prima dei fermi sull’owner: da quando, causa, testa, esiti coi file e le prove', () => {
  const righe = M.righeStato({ fusioni: FERME, fermiOwner: { riga: 'Fermi sull’owner: 3.' } });
  const testo = righe.join('\n');
  assert.equal(righe[0], 'Le fusioni scorrono: NO. app FERMA da 3 h, ultima fusione 3 h fa (#3425), pronti 80; server scorre, ultima fusione –, pronti 0.');
  assert.match(testo, /causa probabile \(app\): 14 lavori arrivati in testa[^\n]+; allarme #3850/);
  assert.match(testo, /in testa: #3700 \(con parte server\), pronto da 90 min, aspetta suite; verdi non ancora fusi 3/);
  assert.match(testo, /- #3701: tornato per conflitto con main, era verde, 12 min fa; in conflitto: src\/shared\/patchNotes\.js$/m);
  assert.match(testo, /- #3702 \(server\): tornato per prove rosse, 2 h fa; prove: test\/a\.test\.js/);
  assert.match(testo, /- #3703: tornato per conflitto con main, 3 min fa; cambiati anche su main: a\.js, b\.js e altri 4$/m);
  assert.match(testo, /- #3704 \(server\): tornato perché la copia dei file di Filo che sta nel server era indietro, 4 min fa$/m);
  assert.match(testo, /corsia di sblocco: #3754, da 20 min/);
  assert.ok(righe.indexOf('Fermi sull’owner: 3.') > righe.findIndex((r) => r.includes('#3702')), 'i fermi vengono dopo');
});

test('quando scorrono è una riga sola; un server che non le misura dà il trattino, non «sì»', () => {
  const bene = M.righeStato({ fusioni: { ...FERME, ferme: false, corsia: undefined, app: { ferma: false, pronti: 2, ultimaFusione: { minuti: 8, num: '#3800' } } }, fermiOwner: { riga: 'F' } });
  assert.match(bene[0], /^Le fusioni scorrono: sì\. app scorre, ultima fusione 8 min fa \(#3800\), pronti 2;/);
  assert.equal(bene[1], 'F');
  assert.match(M.righeStato({})[0], /^Le fusioni scorrono: – /);
  assert.match(M.righeStato({ fusioni: { nonLette: true } })[0], /^Le fusioni scorrono: – \(misura non letta\)/);
  assert.match(M.righeStato({ fusioni: { ...FERME, misuratoMinuti: 45, misuraVecchia: true } })[0], /ATTENZIONE: misura di 45 min fa/);
});

test('il segnale delle fusioni ferme si legge in una riga, senza JSON tagliato', () => {
  const tanti = Array.from({ length: 12 }, (_, i) => ({ num: `#${i}`, che: 'conflitto', minuti: 1, file: Array(5).fill('x'.repeat(200)) }));
  const righe = M.righeStato({ segnali: [{ id: 'sg1', tipo: 'fusioni_ferme', atMs: Date.parse('2026-12-24T14:25:00Z'), dettaglio: { ...FERME, esiti: tanti } }] });
  const sua = righe.filter((r) => r.startsWith('- sg1'));
  assert.deepEqual(sua, ['- sg1 fusioni_ferme 2026-12-24T14:25:00.000Z Le fusioni scorrono: NO. app FERMA da 3 h, ultima fusione 3 h fa (#3425), pronti 80; server scorre, ultima fusione –, pronti 0.']);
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

test('nel ruolo le fusioni vengono prima dei fermi, della fila e delle domande', () => {
  const ruolo = readFileSync(join(REPO, 'routines', 'roles', 'manutentore.md'), 'utf8');
  const fusioni = ruolo.indexOf('## Le fusioni scorrono: il primo numero');
  assert.ok(fusioni > 0 && fusioni < ruolo.indexOf('## I lavori fermi sull\'owner'));
  assert.match(ruolo.replace(/\s+/g, ' '), /Un feedback aperto che finisce in fondo alla fila ferma non vale come intervento/);
  assert.match(ruolo, /A ogni accensione: guardi se le fusioni scorrono/);
});
