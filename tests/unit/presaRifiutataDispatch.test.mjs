// Dopo una presa in carico rifiutata dispatch non consegna un ruolo che lo stato vero non regge (#2674); la ripresa di
// un lavoro in verifica sì, col suo stato nel payload. Giro vero col biglietto contro un server finto; cartelle usa-e-getta.
import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { esitoDellaPresa } from '../../scripts/dispatch.mjs';
import { cartellaConsegna } from '../../scripts/lib/consegna-file.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ID = 'fid-2674';
const RAMO = `worker/${ID}-20261125T201740Z`;
const BIGLIETTO = 'biglietto-di-prova';
const RIPRESA = { motivo: 'locale', ruolo: 'resolver', at: '2026-11-25T20:17:40.000Z', domanda: 'Ripresa fermata prima del biglietto: il ramo è 323 commit dietro main.', risposta: '', rilievi: [] };

const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a],
  { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function commit(cwd, file, body) {
  writeFileSync(resolve(cwd, file), body, 'utf8');
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-qm', `add ${file}`);
}

/**
 * Il server finto: consegna il lavoro `busta` e rifiuta la presa in carico dallo stato `da`, come applyStatus.
 * `primaPagina`: la prima presa riceve la pagina del gateway (forse arrivata); `no` sostituisce il rifiuto; `perso` lo
 * porta dentro l'esito perso della stessa presa partita prima senza esito (#2810.3).
 */
function fintoServer({ busta, da, primaPagina = false, no = null, perso = null }) {
  const consegne = [];
  const srv = createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url.includes('config')) return res.end(JSON.stringify({ fields: { enabled: { booleanValue: true } } }));
      if (req.url.endsWith('/routineWork')) return res.end(JSON.stringify({ ok: true, id: ID, num: '#1905.1', ...busta }));
      if (req.url.endsWith('/routineDeliver')) {
        const { data = {} } = JSON.parse(corpo || '{}');
        consegne.push(data.status);
        if (primaPagina && consegne.length === 1) {
          res.statusCode = 504;
          return res.end('<html><body>upstream request timeout</body></html>');
        }
        if (data.status === 'working' && perso) {
          res.statusCode = 409;
          return res.end(JSON.stringify(esitoPerso(perso)));
        }
        if (data.status === 'working' && no) {
          res.statusCode = 409;
          return res.end(JSON.stringify({ ok: false, ...no }));
        }
        if (data.status === 'working' && da !== 'todo') {
          res.statusCode = 409;
          return res.end(JSON.stringify({ ok: false, reason: 'illegal_transition', detail: `${da} → working` }));
        }
      }
      res.end(JSON.stringify({ ok: true }));
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, consegne, port: srv.address().port })));
}

/** Una casa col ramo del lavoro già su origin, come per chi riprende. */
function scena(base) {
  const origin = resolve(base, 'origin.git');
  const casa = resolve(base, 'casa');
  mkdirSync(casa, { recursive: true });
  git(base, 'init', '-q', '--bare', '-b', 'main', origin);
  git(casa, 'init', '-q', '-b', 'main');
  cpSync(resolve(REPO, 'routines', 'roles'), resolve(casa, 'routines', 'roles'), { recursive: true });
  writeFileSync(resolve(casa, '.gitignore'),
    '.claude/routine-ticket.json\n.claude/routine-beat.json\n.claude/routine-state/\n.claude/branch-expect.json\n.claude/routine-role.json\n', 'utf8');
  commit(casa, 'segnaposto.txt', 'x\n');
  git(casa, 'remote', 'add', 'origin', origin);
  git(casa, 'push', '-q', '-u', 'origin', 'main');
  git(casa, 'checkout', '-q', '-b', RAMO);
  commit(casa, 'lavoro.js', 'fatto a metà\n');
  git(casa, 'push', '-q', 'origin', RAMO);
  git(casa, 'checkout', '-q', 'main');
  return casa;
}

function giro(casa, port) {
  return new Promise((risolvi) => {
    const p = spawn(process.execPath, [resolve(REPO, 'scripts', 'dispatch.mjs'), '--ticket', BIGLIETTO], {
      cwd: casa,
      env: {
        ...process.env,
        FILO_ROUTINE_API: `http://127.0.0.1:${port}`,
        FILO_ROUTINE_CONFIG_URL: `http://127.0.0.1:${port}/config`,
        FILO_REPO_ROOT: casa,
        FILO_TOOLS_ROOT: casa,
        FILO_DISPATCH_STATE_DIR: resolve(casa, '..', 'stato'),
        FILO_ROUTINES_ENABLED: '1',
        FILO_FEEDBACK_PRIVKEY: '',
        FILO_NO_BEAT: '1',
      },
    });
    let so = ''; let se = '';
    p.stdout.on('data', (c) => { so += c; });
    p.stderr.on('data', (c) => { se += c; });
    p.on('close', (code) => {
      let json = null;
      try { json = JSON.parse(so.slice(so.indexOf('{'), so.lastIndexOf('}') + 1)); } catch (_) { /* lo dice l'assert */ }
      risolvi({ code, json, so, se });
    });
  });
}

async function conServer(busta, da, prova, extra = {}) {
  const base = cartellaTemporanea('filo-presa-rifiutata-');
  const { srv, consegne, port } = await fintoServer({ busta, da, ...extra });
  try {
    await prova(await giro(scena(base), port), consegne);
  } finally {
    srv.close();
    togliCartella(cartellaConsegna(resolve(base, 'casa')));
    togliCartella(base);
  }
}

const bustaRipresa = { role: 'fixer', branch: RAMO, payload: { role: 'fixer', num: '#1905.1', ripresa: RIPRESA, feedback: { name: 'Il lavoro', text: 'Testo.', num: '#1905.1' } } };

test('ripresa di un lavoro in verifica: il resolver riceve il lavoro con lo stato vero, senza un rifiuto stampato', async () => {
  await conServer(bustaRipresa, 'revision_capability', async (r, consegne) => {
    assert.equal(r.json && r.json.role, 'fixer', `il resolver lavora (uscita ${r.code}): ${r.se}`);
    assert.equal(r.code, 0);
    const istruzioni = r.json.istruzioniFile ? '' : r.json.instructions;
    assert.equal(r.json.payload.ripresa.statoDelFeedback, 'revision_capability');
    assert.equal(r.json.payload.ripresa.domanda, RIPRESA.domanda, 'il resto della ripresa resta quello del server');
    assert.doesNotMatch(r.se, /RIFIUTATA/, 'il rifiuto atteso non si presenta come una decisione persa');
    assert.match(r.se, /ripresa di un lavoro in verifica \(revision_capability\)/);
    if (istruzioni) assert.match(istruzioni, /statoDelFeedback/);
    assert.deepEqual(consegne, ['working']);
  });
});

test('presa rifiutata da uno stato che il ruolo non regge: niente lavoratore, un guasto col motivo del server', async () => {
  await conServer(bustaRipresa, 'done', async (r, consegne) => {
    assert.equal(r.json && r.json.role, 'halt', `nessun resolver su un feedback chiuso: ${r.so.slice(0, 300)}`);
    assert.equal(r.code, 3);
    assert.equal(r.json.payload.kind, 'transient');
    assert.match(r.json.payload.message, /illegal_transition: done → working/);
    assert.doesNotMatch(r.json.payload.message, /["`$\\]/, 'si ricopia dentro le virgolette di --guasto');
    assert.ok(r.json.instructions.includes('--role halt --guasto'), 'il testo è quello del guasto');
    assert.deepEqual(consegne, ['working'], 'dopo il rifiuto non parte nessun\'altra consegna');
  });
});

test('primo lavoro con la presa rifiutata: niente lavoratore', async () => {
  const busta = { role: 'new-work', branch: '', payload: { role: 'new-work', num: '#1905.1', feedback: { name: 'Il lavoro', text: 'Testo.', num: '#1905.1' } } };
  await conServer(busta, 'revision_capability', async (r) => {
    assert.equal(r.json && r.json.role, 'halt', `un primo lavoro su un feedback in verifica non parte: ${r.so.slice(0, 300)}`);
    assert.match(r.json.payload.message, /revision_capability → working/);
  });
});

test('esitoDellaPresa: lavora solo con la presa accettata, o con la ripresa di un lavoro in verifica', () => {
  const no = (reason, detail) => ({ outcome: 'refused', reason, detail });
  assert.deepEqual(esitoDellaPresa({ outcome: 'ok' }), { azione: 'lavora' });
  assert.deepEqual(esitoDellaPresa({ outcome: 'fault', reason: 'rete' }), { azione: 'lavora' }, 'server giù: la consegna lo dirà');
  assert.deepEqual(esitoDellaPresa(no('illegal_transition', 'revision_security → working'), { ripresa: true }), { azione: 'lavora', statoVero: 'revision_security' });
  assert.equal(esitoDellaPresa(no('illegal_transition', 'revision_capability → working')).azione, 'ferma', 'senza ripresa no');
  assert.equal(esitoDellaPresa(no('illegal_transition', 'archived → working'), { ripresa: true }).azione, 'ferma');
  assert.equal(esitoDellaPresa(no('dead_ticket', ''), { ripresa: true }).azione, 'ferma');
  assert.match(esitoDellaPresa(no('branch_mismatch', 'a ≠ b'), { branch: 'a' }).messaggio, /legato questo biglietto a un altro ramo.*su a/);
});

// #2810.2: la prima presa riceve una pagina (forse arrivata), quella ripetuta un no sul biglietto o sullo stato vero.
const bustaNuova = { role: 'new-work', branch: '', payload: { role: 'new-work', num: '#1905.1', feedback: { name: 'Il lavoro', text: 'Testo.', num: '#1905.1' } } };

test('#2810.2 presa forse arrivata e poi il no dello stato vero: niente lavoratore, come col no subito', async () => {
  await conServer(bustaNuova, 'revision_capability', async (r, consegne) => {
    assert.equal(r.json && r.json.role, 'halt', `un primo lavoro su un feedback in verifica non parte: ${r.so.slice(0, 300)}\n${r.se}`);
    assert.match(r.json.payload.message, /revision_capability → working/);
    assert.ok(consegne.length >= 2, 'la presa si è richiesta dopo la pagina');
  }, { primaPagina: true });
});

test('#2810.2 presa forse arrivata e poi il biglietto legato a un altro ramo: niente lavoratore', async () => {
  await conServer(bustaNuova, 'todo', async (r) => {
    assert.equal(r.json && r.json.role, 'halt', `${r.so.slice(0, 300)}\n${r.se}`);
    assert.match(r.json.payload.message, /legato questo biglietto a un altro ramo/);
  }, { primaPagina: true, no: { reason: 'branch_mismatch', detail: 'worker/x ≠ worker/y' } });
});

test('#2810.2 ripresa di un lavoro in verifica con la presa forse arrivata: lavora, con lo stato vero', async () => {
  await conServer(bustaRipresa, 'revision_security', async (r) => {
    assert.equal(r.json && r.json.role, 'fixer', `${r.so.slice(0, 300)}\n${r.se}`);
    assert.equal(r.json.payload.ripresa.statoDelFeedback, 'revision_security');
  }, { primaPagina: true });
});

test('#2810.2 esitoDellaPresa dopo una richiesta forse arrivata: un no sul biglietto o sullo stato risponde, gli altri no', () => {
  const ignoto = (reason, detail, ultimoNo = true) => ({ outcome: 'fault', esitoIgnoto: true, ultimaNonDice: true, ultimoNo, reason, detail });
  assert.equal(esitoDellaPresa(ignoto('illegal_transition', 'done → working')).azione, 'ferma');
  assert.equal(esitoDellaPresa(ignoto('branch_mismatch', 'a ≠ b'), { branch: 'a' }).azione, 'ferma');
  assert.equal(esitoDellaPresa(ignoto('dead_ticket', '')).azione, 'ferma');
  assert.deepEqual(esitoDellaPresa(ignoto('illegal_transition', 'revision_capability → working'), { ripresa: true }), { azione: 'lavora', statoVero: 'revision_capability' });
  // Un tetto o un collegamento mai partito non dicono niente dello stato: resta il guasto che la consegna dirà.
  assert.equal(esitoDellaPresa(ignoto('rate_limited', '')).azione, 'lavora');
  assert.equal(esitoDellaPresa(ignoto('network', '', false)).azione, 'lavora');
  assert.equal(esitoDellaPresa({ outcome: 'fault', esitoIgnoto: true, reason: 'malformed_response' }).azione, 'lavora');
});

// #2810.3: la stessa presa era partita prima senza lasciare l'esito, e il server porta il no di adesso dentro l'esito perso.
/** La risposta di functions/src/routine/consegnaRipetibile.js (esitoPerso) di filo-security; `vecchio`: senza il no intero. */
function esitoPerso(no, { vecchio = false } = {}) {
  return {
    ok: false, reason: 'consegna_esito_perso', motivo: no.reason,
    ...(vecchio ? {} : { no }),
    detail: `la stessa consegna era partita alle 12:00:00 UTC senza lasciare il suo esito: può essere già registrata, e il no di adesso può venire da lei (${no.reason}: ${no.detail})`,
  };
}

test('#2810.3 presa ripetuta dopo una partita senza esito, col biglietto legato a un altro ramo: niente lavoratore, col ramo detto', async () => {
  await conServer(bustaNuova, 'todo', async (r, consegne) => {
    assert.equal(r.json && r.json.role, 'halt', `la presa sul ramo sbagliato manda a lavorare: ${r.so.slice(0, 300)}\n${r.se}`);
    assert.match(r.json.payload.message, /legato questo biglietto a un altro ramo[^]*branch_mismatch: worker\/x ≠ worker\/y/);
    assert.doesNotMatch(r.json.payload.message, /consegna_esito_perso/, 'il motivo è il no di adesso, non la busta che lo porta');
    assert.deepEqual(consegne, ['working'], 'l\'esito perso non si richiede');
  }, { perso: { reason: 'branch_mismatch', detail: 'worker/x ≠ worker/y' } });
});

test('#2810.3 ripresa di un lavoro in verifica con la presa partita prima senza esito: lavora, con lo stato vero', async () => {
  await conServer(bustaRipresa, 'revision_security', async (r) => {
    assert.equal(r.json && r.json.role, 'fixer', `${r.so.slice(0, 300)}\n${r.se}`);
    assert.equal(r.json.payload.ripresa.statoDelFeedback, 'revision_security');
  }, { perso: { reason: 'illegal_transition', detail: 'revision_security → working' } });
});

test('#2810.3 esitoDellaPresa con il no dentro l\'esito perso: lo giudica come gli altri, anche da un server che porta solo il motivo', () => {
  const perso = (reason, detail) => ({ outcome: 'fault', esitoIgnoto: true, daFermare: true, ultimoNo: true, reason: 'consegna_esito_perso', detail: 'la stessa consegna era partita…', noDentro: { reason, detail } });
  assert.match(esitoDellaPresa(perso('branch_mismatch', 'a ≠ b'), { branch: 'a' }).messaggio, /legato questo biglietto a un altro ramo.*su a \(branch_mismatch: a ≠ b\)/);
  assert.equal(esitoDellaPresa(perso('illegal_transition', 'done → working')).azione, 'ferma');
  assert.deepEqual(esitoDellaPresa(perso('illegal_transition', 'revision_capability → working'), { ripresa: true }), { azione: 'lavora', statoVero: 'revision_capability' });
  assert.equal(esitoDellaPresa(perso('illegal_transition', 'revision_capability → working')).azione, 'ferma', 'senza ripresa no');
  assert.equal(esitoDellaPresa(perso('rate_limited', '')).azione, 'lavora', 'un tetto non dice niente dello stato');
  assert.equal(esitoDellaPresa(perso('branch_mismatch', '')).azione, 'ferma', 'il server di prima: il motivo basta per il ramo');
});
