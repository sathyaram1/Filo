// Una fermata arriva al server solo col lavoro della cartella su origin, sul ramo che chi riprende riceverà (#2516.2):
// dalle due strade (il canale e dispatch --record-fixed), e rifiutata quando la cartella non sta su quel ramo.
import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { clearExpectation, withCheckpoint, writeBranchState, writeExpectation } from '../../scripts/lib/branch-integrity.mjs';
import { portaCommit } from '../../scripts/lib/porta-commit.mjs';
import { writeTicket } from '../../scripts/lib/routine-ticket.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ID = 'fid-2516-2';
const RAMO = `worker/${ID}-20261107T120000Z`;
const BIGLIETTO = 'f'.repeat(43);
const REPORT = 'Corretta la prima parte; per la seconda serve sapere quale strada prendere, e il lavoro si ferma qui.';
const DOMANDA = {
  titolo: 'Quale strada?', priorita: 'importante', contesto: 'Due strade per la seconda parte.', problema: 'Scegli tu quale.',
  opzioni: [
    { testo: 'La prima', pro: 'Costa meno', contro: 'Più lenta', azione: { tipo: 'riprendi', feedbackId: ID } },
    { testo: 'La seconda', pro: 'Più veloce', contro: 'Costa di più', azione: { tipo: 'riprendi', feedbackId: ID } },
  ],
  consiglio: { opzione: 0, perche: 'Costa meno.' },
};

const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a],
  { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_EDITOR: 'true' } }).trim();
function commit(cwd, file, body) {
  writeFileSync(resolve(cwd, file), body, 'utf8');
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-qm', `add ${file}`);
  return git(cwd, 'rev-parse', 'HEAD');
}

/** La cartella di un biglietto vivo come la lascia dispatch, col ramo su origin fermo alla prima parte. */
async function scena(corpo) {
  const base = cartellaTemporanea('filo-fermata-origin-');
  const origin = resolve(base, 'origin.git');
  const casa = resolve(base, 'casa');
  mkdirSync(casa, { recursive: true });
  git(base, 'init', '-q', '--bare', '-b', 'main', origin);
  git(casa, 'init', '-q', '-b', 'main');
  writeFileSync(resolve(casa, '.gitignore'), '.claude/\n', 'utf8');
  commit(casa, 'segnaposto.txt', 'x\n');
  git(casa, 'remote', 'add', 'origin', origin);
  git(casa, 'push', '-q', '-u', 'origin', 'main');
  git(casa, 'checkout', '-q', '-b', RAMO);
  const prima = commit(casa, 'parte-1.js', 'uno\n');
  git(casa, 'push', '-q', 'origin', `${RAMO}:refs/heads/${RAMO}`);
  writeTicket(casa, BIGLIETTO);
  writeBranchState(casa, withCheckpoint({ id: ID, branch: RAMO }, prima, 'new-work:checkout'));
  writeExpectation(casa, { branch: RAMO, id: ID });
  const domanda = resolve(base, 'domanda.json');
  writeFileSync(domanda, JSON.stringify(DOMANDA), 'utf8');

  const suOrigin = () => git(origin, 'rev-parse', `refs/heads/${RAMO}`);
  // Il server vede origin nell'istante della consegna: una spinta fatta dopo non conta.
  const consegne = [];
  const srv = createServer((req, res) => {
    let testo = '';
    req.on('data', (c) => { testo += c; });
    req.on('end', () => {
      if (req.url.endsWith('/routineDeliver')) consegne.push({ ...JSON.parse(testo || '{}'), originAllora: suOrigin() });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, id: ID, reply: { outcome: 'stop' } }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const lancia = (script, args) => new Promise((risolvi) => {
    const env = {
      ...process.env, FILO_ROUTINE_API: `http://127.0.0.1:${srv.address().port}`, FILO_REPO_ROOT: casa, FILO_TOOLS_ROOT: casa,
      FILO_ROUTINE_TICKET: '', FILO_NO_BEAT: '1',
    };
    delete env.FILO_DISPATCH_STATE_DIR;
    const p = spawn(process.execPath, [resolve(REPO, 'scripts', script), ...args], { cwd: casa, env });
    let testo = '';
    p.stdout.on('data', (c) => { testo += c; });
    p.stderr.on('data', (c) => { testo += c; });
    p.on('close', (code) => risolvi({ code, testo }));
  });
  const strade = {
    server: () => lancia('routine-channel.mjs', ['deliver', 'status', '--status', 'design', '--reason', 'locale', '--notes', REPORT]),
    domanda: () => lancia('routine-channel.mjs', ['deliver', 'status', '--status', 'design', '--reason', 'clarify', '--notes', REPORT, '--domanda', domanda]),
    revisione: () => lancia('routine-channel.mjs', ['deliver', 'status', '--status', 'revision_capability', '--notes', REPORT, '--domanda', domanda]),
    correzioneCanale: () => lancia('routine-channel.mjs', ['deliver', 'fixed', '--report', REPORT, '--domanda', domanda]),
    correzione: (...in_piu) => lancia('dispatch.mjs', ['--record-fixed', ID, REPORT, '--domanda', domanda, ...in_piu]),
  };
  try {
    await corpo({ base, origin, casa, prima, consegne, suOrigin, strade });
  } finally {
    srv.close();
    togliCartella(base);
  }
}

test('la fermata fuori dal ramo del lavoro si rifiuta e dice dove stanno i commit; portati sul ramo, parte e origin li ha', async () => {
  const luoghi = {
    'HEAD staccata': ['checkout', '-q', '--detach'],
    'un altro ramo': ['checkout', '-q', '-b', 'claude/altro'],
    'la linea principale': ['checkout', '-q', 'main'],
  };
  for (const [luogo, vai] of Object.entries(luoghi)) {
    await scena(async ({ casa, prima, consegne, suOrigin, strade }) => {
      git(casa, ...vai);
      const punta = commit(casa, 'parte-2.js', 'due\n');
      for (const strada of ['server', 'domanda']) {
        const r = await strade[strada]();
        assert.equal(r.code, 1, `${luogo}, ${strada}: ${r.testo}`);
        assert.match(r.testo, /Non ho consegnato la fermata/, `${luogo}, ${strada}`);
        assert.ok(/routine-channel\.mjs"? porta-commit`/.test(r.testo) && r.testo.includes(`"${RAMO}"`) && r.testo.includes(punta.slice(0, 12)), `${luogo}: il rimedio coi nomi veri: ${r.testo}`);
      }
      assert.equal(consegne.length, 0, `${luogo}: al server non arriva niente`);
      assert.equal(suOrigin(), prima);

      const portato = portaCommit({ root: casa });
      assert.equal(portato.ok, true, `${luogo}: ${portato.righe.join(' ')}`);
      const r = await strade.server();
      assert.equal(r.code, 0, `${luogo}: ${r.testo}`);
      assert.equal(consegne.length, 1);
      assert.equal(consegne[0].originAllora, git(casa, 'rev-parse', 'HEAD'), `${luogo}: origin ha la punta quando il server registra`);
      assert.equal(git(casa, 'show', `origin/${RAMO}:parte-2.js`), 'due');
    });
  }
});

test('anche senza il ramo atteso scritto nella cartella, da staccata o dalla linea principale la fermata si rifiuta', async () => {
  for (const vai of [['checkout', '-q', '--detach'], ['checkout', '-q', 'main']]) {
    await scena(async ({ casa, consegne, strade }) => {
      git(casa, ...vai);
      commit(casa, 'parte-2.js', 'due\n');
      clearExpectation(casa);
      const r = await strade.server();
      assert.equal(r.code, 1, r.testo);
      assert.match(r.testo, /arrivano a [0-9a-f]{12}.*porta-commit <i tuoi commit>/);
      assert.equal(consegne.length, 0);
    });
  }
});

test('la fermata con un riallineamento a metà si rifiuta; annullato, parte', async () => {
  await scena(async ({ casa, consegne, suOrigin, strade }) => {
    const punta = commit(casa, 'c.txt', 'dal ramo\n');
    git(casa, 'checkout', '-q', 'main');
    commit(casa, 'c.txt', 'da main\n');
    git(casa, 'checkout', '-q', RAMO);
    assert.throws(() => git(casa, 'rebase', 'main'), 'premessa: il rebase si ferma sul conflitto');
    const r = await strade.server();
    assert.equal(r.code, 1, r.testo);
    assert.match(r.testo, /rebase in corso/);
    assert.match(r.testo, /--abort/);
    assert.equal(consegne.length, 0);

    git(casa, 'rebase', '--abort');
    const dopo = await strade.server();
    assert.equal(dopo.code, 0, dopo.testo);
    assert.equal(consegne[0].originAllora, punta);
    assert.equal(suOrigin(), punta);
  });
});

async function domandaColRamoSuOrigin(casi) {
  for (const [strada, extra] of casi) {
    await scena(async ({ base, origin, casa, prima, consegne, suOrigin, strade }) => {
      const nome = `${strada} ${extra.join(' ')}`;
      const punta = commit(casa, 'parte-2.js', 'due\n');
      git(casa, 'remote', 'set-url', 'origin', resolve(base, 'non-c-e.git'));
      const giu = await strade[strada](...extra);
      assert.equal(giu.code, 1, `${nome}: ${giu.testo}`);
      assert.match(giu.testo, /non è su origin/i, nome);
      assert.equal(consegne.length, 0, `${nome}: senza il ramo su origin non arriva al server`);
      assert.equal(suOrigin(), prima);

      git(casa, 'remote', 'set-url', 'origin', origin);
      const su = await strade[strada](...extra);
      assert.equal(su.code, 0, `${nome}: ${su.testo}`);
      assert.equal(consegne.length, 1, nome);
      assert.equal(consegne[0].data.domanda.titolo, DOMANDA.titolo);
      assert.equal(consegne[0].data.sha, punta);
      assert.equal(consegne[0].originAllora, punta, `${nome}: origin ha la punta quando il server registra`);
    });
  }
}

test('chi corregge e si ferma con una domanda: il ramo è su origin prima del server, o la consegna non parte', () => (
  domandaColRamoSuOrigin([['correzione', []], ['correzione', ['--ticket', BIGLIETTO]]])
));

test('la correzione e la messa in revisione dal canale, ferme su una domanda: stessa regola', () => (
  domandaColRamoSuOrigin([['correzioneCanale', []], ['revisione', []]])
));

test('domandaCheFerma: senza «blocca» ferma, con false no', async () => {
  const { domandaCheFerma } = await import('../../scripts/routine-channel.mjs');
  assert.equal(domandaCheFerma({ domanda: DOMANDA }), true);
  assert.equal(domandaCheFerma({ domanda: { ...DOMANDA, blocca: false } }), false);
  assert.equal(domandaCheFerma({ ferma: true }), true);
  assert.equal(domandaCheFerma({}), false);
});
