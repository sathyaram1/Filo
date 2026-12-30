// Il materiale vero del giro di lettura (#3042) su un clone vero: i testi, la scheda della lettura di prima, le fusioni di
// main che citano il numero coi file toccati, e la copia di main che si toglie a fine giro. Il server è finto, git no.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const G = await import('../../scripts/giro-lettura.mjs');

function clone(dir) {
  const root = join(dir, 'clone');
  mkdirSync(join(root, 'src'), { recursive: true });
  const git = (...a) => execFileSync('git', ['-C', root, '-c', 'user.name=prova', '-c', 'user.email=prova@esempio.it', ...a], { stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  // Il git di Windows, su ogni macchina; la regola di fine riga di Filo tiene la copia di main a LF lo stesso.
  git('config', 'core.autocrlf', 'true');
  writeFileSync(join(root, '.gitattributes'), '* text=auto eol=lf\n');
  writeFileSync(join(root, 'src', 'barra.js'), 'module.exports = 1;\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'merge-gate: #12 via server');
  writeFileSync(join(root, 'src', 'altro.js'), 'module.exports = 2;\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'merge-gate: #120 via server');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  return root;
}

test('il materiale: testi, scheda di prima con la sua data, fusioni che citano il numero e la copia di main, che poi se ne va', async () => {
  const dir = cartellaTemporanea('giro-materiale-');
  try {
    const root = clone(dir);
    const cartella = join(dir, 'giro');
    for (const d of ['schede', 'domande', 'testi', 'git']) mkdirSync(join(cartella, d), { recursive: true });
    const chiesteSchede = [];
    const materiale = G.materialeVero('tk-giro', {
      root,
      leggiTesto: async (n, o) => (n === '13' ? { codice: 3, errore: 'il server non risponde' } : { testo: `Testo del ${n}, letto con ${o.ticket}` }),
      leggiSchede: async (ticket, o) => {
        chiesteSchede.push({ ticket, ...o });
        return { ok: true, voci: [{ num: '#12', scheda: { numero: '12', titolo_breve: 'La barra', riassunto: 'Prima lettura.', _fonte: { id: 'x', at: '2026-12-01T10:00:00.000Z' } } }] };
      },
    });
    const g = { candidati: [{ numero: '12', conScheda: true }, { numero: '13', conScheda: false }], fileServer: ['functions/index.js', 'firebase.json'] };
    const togli = await materiale(cartella, g);

    assert.equal(readFileSync(join(cartella, 'testi', '12.md'), 'utf8'), 'Testo del 12, letto con tk-giro\n');
    assert.match(readFileSync(join(cartella, 'testi', '13.md'), 'utf8'), /^Non letto: il server non risponde/, 'chi non si legge lo dice: l\'agente non gli dà voce');
    // Alla seconda lettura l'agente parte dalla scheda di prima: chiesta solo per chi ce l'ha, senza testi.
    assert.deepEqual(chiesteSchede, [{ ticket: 'tk-giro', numeri: ['12'], testi: false, schede: true }]);
    assert.deepEqual(JSON.parse(readFileSync(join(cartella, 'schede', '12.json'), 'utf8')), { _scritta_il: '2026-12-01T10:00:00.000Z', numero: '12', titolo_breve: 'La barra', riassunto: 'Prima lettura.' });
    assert.equal(existsSync(join(cartella, 'schede', '13.json')), false);
    // Le fusioni che citano il #12 coi file toccati, non quella del #120.
    const git12 = readFileSync(join(cartella, 'git', '12.txt'), 'utf8');
    assert.match(git12, /merge-gate: #12 via server/);
    assert.match(git12, /src\/barra\.js/);
    assert.doesNotMatch(git12, /#120/);
    assert.match(readFileSync(join(cartella, 'git', '13.txt'), 'utf8'), /Nessuna fusione di main cita questo numero/);
    // La copia di main da cui Haiku e l'agente guardano il codice.
    assert.equal(readFileSync(join(cartella, 'main', 'src', 'barra.js'), 'utf8'), 'module.exports = 1;\n');
    // I nomi dei file del server, col prefisso che la scheda accetta (#3042.2).
    const righe = readFileSync(join(cartella, 'server-file.txt'), 'utf8').trim().split('\n');
    assert.deepEqual(righe, ['filo-security/functions/index.js', 'filo-security/firebase.json']);
    assert.ok(righe.every((f) => !globalThis.SN_SCHEDE.fileStorto(f)));
    assert.match(G.promptGiro('Ruolo', { giro: g }), /`server-file\.txt`/);
    assert.doesNotMatch(G.promptGiro('Ruolo', { giro: { ...g, fileServer: null } }), /server-file/);
    await togli();
    assert.equal(existsSync(join(cartella, 'main')), false, 'a fine giro la copia di main se ne va');
    assert.equal(execFileSync('git', ['-C', root, 'worktree', 'list'], { encoding: 'utf8' }).trim().split('\n').length, 1, 'e git non la ricorda');
  } finally { togliCartella(dir); }
});
