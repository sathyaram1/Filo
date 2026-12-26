// I rifiuti di `npm run finish` dicono il caso vero: dove sta il giro di verifica, e dove sta il ramo su origin.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { checkVerdict, withRequest } from '../../scripts/verify-local.mjs';
import { testoRifiutoVerifica } from '../../scripts/lib/rifiuto-verifica.mjs';
import { posizioneDelRamo, testoPosizione } from '../../scripts/lib/posizione-ramo.mjs';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const rifiuto = (entry, head) => testoRifiutoVerifica({ entry, head, reason: checkVerdict(entry, head).reason });
const RIENTRO = /verify-local\.mjs start/;

test('dopo il rientro in verifica il via libera di prima è tolto, e il secondo rifiuto non ridetta lo stesso comando', () => {
  const passata = { r: { request: 'il bottone', requestedSha: A, verdict: 'pass', sha: A, critique: 'provato tutto', counts: { count2: 1 } } };
  assert.equal(checkVerdict(passata.r, A).ok, true);
  const primo = rifiuto(passata.r, B);
  assert.match(primo, RIENTRO);
  assert.match(primo, /il codice è cambiato dopo la verifica/);

  const dopo = withRequest(passata, 'r', { request: 'il bottone', sha: B }).r;
  assert.equal(dopo.verdict, undefined, 'il via libera non resta');
  assert.equal(dopo.sha, undefined);
  assert.equal(checkVerdict(dopo, A).ok, false, 'nemmeno per il commit di prima');
  const secondo = rifiuto(dopo, B);
  assert.notEqual(secondo, primo);
  assert.doesNotMatch(secondo, RIENTRO);
  assert.match(secondo, /già registrata come avviata, e manca la critica/);
  assert.match(secondo, /bbbbbbbb/);
});

test('un commit nuovo dopo l\'avvio vuole un altro avvio; a correzione aperta il passo è la consegna', () => {
  const avviata = withRequest({}, 'r', { request: 'il bottone', sha: A }).r;
  assert.match(rifiuto(avviata, B), RIENTRO);
  assert.match(rifiuto(avviata, B), /il codice è cambiato dopo l'avvio/);
  assert.match(rifiuto(undefined, A), RIENTRO);

  const daCorreggere = rifiuto({ request: 'x', verdict: 'fix-pending', sha: A }, A);
  assert.match(daCorreggere, /verify-local\.mjs corretto/);
  assert.doesNotMatch(daCorreggere, RIENTRO);
});

test('a verifica in corso le prove di chi verifica non sono codice cambiato; il prodotto e il ramo del server sì', () => {
  const casa = cartellaTemporanea('filo-rifiuto-');
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: casa, encoding: 'utf8' }).trim();
  const committa = (file) => {
    mkdirSync(resolve(casa, file, '..'), { recursive: true });
    writeFileSync(resolve(casa, file), file, 'utf8');
    git('add', '-A');
    git('commit', '-qm', file);
    return git('rev-parse', 'HEAD');
  };
  try {
    git('init', '-q', '-b', 'claude/prova');
    const avvio = committa('prodotto.js');
    const server = { ramo: 'claude/prova', sha: A };
    const avviata = withRequest({}, 'r', { request: 'il bottone', sha: avvio, server }).r;
    const testo = (head, ora = server) => testoRifiutoVerifica({ entry: avviata, head, reason: checkVerdict(avviata, head).reason, root: casa, server: ora });

    const prove = committa('tests/verifica/locale-prova/giro1-r1-salva.spec.mjs');
    assert.match(testo(prove), /manca la critica/);
    assert.doesNotMatch(testo(prove), RIENTRO);
    assert.match(testo(prove, { ramo: 'claude/prova', sha: B }), /il ramo del server si è mosso dopo l'avvio/);
    assert.match(testo(prove, { ramo: 'claude/prova', sha: B }), RIENTRO);

    const prodotto = committa('altro.js');
    assert.match(testo(prodotto), /il codice è cambiato dopo l'avvio/);
    assert.match(testo(prodotto), RIENTRO);
  } finally { togliCartella(casa); }
});

const RAMO = 'claude/prova';

/** Un origin vero e due cloni: `qui` è la cartella del lavoro, `altrove` quella da cui può essere arrivato altro. */
function banco() {
  const base = cartellaTemporanea('filo-posizione-');
  const g = (cwd) => (args) => {
    try { return { ok: true, out: execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }; } catch (e) { return { ok: false, out: String(e.stderr || e.message) }; }
  };
  mkdirSync(resolve(base, 'origin.git'));
  g(resolve(base, 'origin.git'))(['init', '--bare', '-q', '--initial-branch=main']);
  const clone = (nome) => {
    g(base)(['clone', '-q', resolve(base, 'origin.git'), nome]);
    const cwd = resolve(base, nome);
    const git = g(cwd);
    git(['config', 'user.email', 't@t']);
    git(['config', 'user.name', 't']);
    const committa = (file) => { writeFileSync(resolve(cwd, file), file, 'utf8'); git(['add', '-A']); git(['commit', '-qm', file]); return git(['rev-parse', 'HEAD']).out; };
    const spedisci = () => git(['push', 'origin', `refs/heads/${RAMO}:refs/heads/${RAMO}`]);
    return { git, committa, spedisci };
  };
  const qui = clone('qui');
  qui.git(['checkout', '-q', '-b', RAMO]);
  qui.committa('primo.txt');
  assert.equal(qui.spedisci().ok, true);
  const altrove = clone('altrove');
  altrove.git(['checkout', '-q', RAMO]);
  return { qui, altrove, chiudi: () => togliCartella(base) };
}

test('origin indietro: la storia è la stessa, il passo è rilanciare tolta la causa', () => {
  const { qui, chiudi } = banco();
  try {
    const fermo = qui.git(['rev-parse', 'HEAD']).out;
    qui.committa('secondo.txt');
    const p = posizioneDelRamo(qui.git, RAMO);
    assert.deepEqual([p.caso, p.qui, p.la], ['indietro', 1, 0]);
    const t = testoPosizione(RAMO, p, 'fatal: unable to access');
    assert.match(t, new RegExp(`è fermo a ${fermo.slice(0, 8)}`));
    assert.match(t, /git: fatal: unable to access/, 'la causa di git resta davanti');
    assert.doesNotMatch(t, /force|storie diverse|merge/);
  } finally { chiudi(); }
});

test('origin avanti: si prendono i commit di là, senza forzare', () => {
  const { qui, altrove, chiudi } = banco();
  try {
    const la = altrove.committa('altrove.txt');
    altrove.spedisci();
    const p = posizioneDelRamo(qui.git, RAMO);
    assert.deepEqual([p.caso, p.qui, p.la], ['avanti', 0, 1]);
    const t = testoPosizione(RAMO, p);
    assert.match(t, /è più avanti/);
    assert.doesNotMatch(t, /force|fermo/);
    const comando = /git merge --ff-only [0-9a-f]+/.exec(t)[0].split(' ').slice(1);
    assert.equal(qui.git(comando).ok, true, 'il comando suggerito funziona così com\'è');
    assert.equal(qui.git(['rev-parse', 'HEAD']).out, la);
  } finally { chiudi(); }
});

test('storie divergenti: lo dice, e non consiglia né la spedizione semplice né di tirare in casa quel contenuto', () => {
  const { qui, altrove, chiudi } = banco();
  try {
    const la = altrove.committa('altrove.txt');
    altrove.spedisci();
    const mia = qui.committa('mio.txt');
    const vista = qui.git(['rev-parse', `origin/${RAMO}`]).out;
    const rifiutata = qui.spedisci();
    assert.equal(rifiutata.ok, false);

    const p = posizioneDelRamo(qui.git, RAMO);
    assert.deepEqual([p.caso, p.qui, p.la, p.remoto], ['divergenti', 1, 1, la]);
    assert.equal(qui.git(['rev-parse', `origin/${RAMO}`]).out, vista, 'guardare non sposta origin/<ramo>');
    const t = testoPosizione(RAMO, p, rifiutata.out);
    assert.match(t, /due storie diverse/);
    assert.doesNotMatch(t, /git pull|git merge|fermo|indietro/);
    for (const riga of t.split('\n').filter((r) => /git push/.test(r))) assert.match(riga, new RegExp(`--force-with-lease=refs/heads/${RAMO}:${la} `));

    const comando = t.split('\n').find((r) => /git push/.test(r)).trim().split(' ').slice(1);
    // Se intanto origin si muove ancora, la protezione regge.
    altrove.committa('ancora.txt');
    altrove.spedisci();
    assert.equal(qui.git(comando).ok, false);
    const dopo = testoPosizione(RAMO, posizioneDelRamo(qui.git, RAMO)).split('\n').find((r) => /git push/.test(r)).trim().split(' ').slice(1);
    assert.equal(qui.git(dopo).ok, true, 'il comando suggerito funziona così com\'è');
    assert.equal(altrove.git(['ls-remote', 'origin', `refs/heads/${RAMO}`]).out.slice(0, 40), mia);
  } finally { chiudi(); }
});

test('senza origin non si inventa un caso: resta l\'errore di git', () => {
  const { qui, chiudi } = banco();
  try {
    qui.git(['remote', 'set-url', 'origin', resolve('/', 'non-esiste.git')]);
    const p = posizioneDelRamo(qui.git, RAMO);
    assert.equal(p.caso, 'ignoto');
    assert.match(testoPosizione(RAMO, p, 'fatal: rete'), /Non riesco a spedire 'claude\/prova'\.\n {2}git: fatal: rete/);
  } finally { chiudi(); }
});

test('le due strade che spediscono il ramo e il cancello usano questi testi', () => {
  const leggi = (f) => readFileSync(new URL(`../../scripts/${f}`, import.meta.url), 'utf8');
  assert.match(leggi('finish-local.mjs'), /if \(!pushed\.ok\) return testoPosizione\(/);
  assert.match(leggi('finish-local.mjs'), /esito\.ferma\) \{\s*console\.error\(`\\n\$\{testoRifiutoVerifica\(/);
  assert.match(leggi('finish-local.mjs'), /testoRifiutoVerifica\(\{[^\n]*root: ROOT, server: serverDelRamo\(/, 'il cancello guarda cosa è cambiato, non solo la punta');
  assert.match(leggi('verify-local.mjs'), /if \(!push\.ok\) \{\s*console\.error\(`[^`]*\$\{testoPosizione\(/);
});
