// Dentro una prova nessuno strumento chiama il server vero (#2855): le prove di dispatch mandavano verdetto e
// controllo di sicurezza con un biglietto finto, e il registro del server contava centinaia di 401 bad_ticket al giorno.
// La regola è una (lib/server-vero-in-prova.mjs) per canale, spinte, fiducia e biglietto dell'owner (#2855.1).

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { figlioDiProva } from '../helpers/figliDiProva.mjs';

const DISPATCH = fileURLToPath(new URL('../../scripts/dispatch.mjs', import.meta.url));
const SCRIPTS = fileURLToPath(new URL('../../scripts/', import.meta.url));
const PRODUZIONE = /cloudfunctions\.net/;
const MOTIVO = 'niente server vero dentro una prova';
const BIGLIETTO = 'biglietto-finto';

/** La fetch globale al posto di quella di Node: si chiama «fetch» come lei, e annota ogni richiesta che parte. */
async function conFetchDiNode(fn, { frenata = false } = {}) {
  const prima = globalThis.fetch;
  const viste = [];
  globalThis.fetch = async function fetch(url) { viste.push(String(url)); return new Response('{"ok":false,"reason":"bad_ticket"}', { status: 401 }); };
  if (frenata) {
    // Ogni strumento che legge Firestore carica il freno, che avvolge la fetch globale e ne cambia il nome.
    const { conFreno } = await import('../../scripts/lib/freno-letture.mjs');
    globalThis.fetch = conFreno(globalThis.fetch);
    assert.notEqual(globalThis.fetch.name, 'fetch', 'il freno cambia il nome della fetch che avvolge');
  }
  try { return await fn(viste); } finally { globalThis.fetch = prima; }
}

function codaDiSpinte(tipo) {
  const dir = cartellaTemporanea('filo-2855-spinte-');
  spawnSync('git', ['init', '-q'], { cwd: dir });
  return import('../../scripts/lib/spinte.mjs').then((S) => {
    S.accoda(dir, { tipo, ticket: BIGLIETTO }, 'app', [{ ramo: 'claude/x', punta: 'a'.repeat(40), commits: ['a'.repeat(40)] }], 1000);
    return { S, dir };
  });
}

/** Le quattro strade che parlano col server, ognuna senza la sua fetch: → l'esito, e il motivo se si è fermata. */
const STRADE = {
  // L'indirizzo del canale si legge all'avvio: quello finto lo provano i casi coi processi figli.
  canale: async () => {
    const { call } = await import('../../scripts/routine-channel.mjs');
    const r = await call('routineDeliver', { ticket: BIGLIETTO, intent: 'verdict' }, { sleep: async () => {}, attempts: 1 });
    return { arrivata: r.status === 200, motivo: r.body.detail };
  },
  spinteRoutine: async (deps) => {
    const { S, dir } = await codaDiSpinte('routine');
    try {
      const r = await S.inviaSpinte({ root: dir, deps: { ritardoMs: 0, ...deps } });
      return { arrivata: r.inviate === 1, motivo: r.errori.join('; ') };
    } finally { togliCartella(dir); }
  },
  spinteLocali: async (deps) => {
    const { S, dir } = await codaDiSpinte('locale');
    try {
      const r = await S.inviaSpinte({ root: dir, deps: { ritardoMs: 0, ...deps } });
      return { arrivata: r.inviate === 1, motivo: r.errori.join('; ') };
    } finally { togliCartella(dir); }
  },
  fiducia: async (deps) => {
    const { chiamaOwnerFiducia } = await import('../../scripts/lib/owner-fiducia.mjs');
    const r = await chiamaOwnerFiducia({ op: 'stato' }, deps);
    return { arrivata: r.ok === true, motivo: r.motivo };
  },
  bigliettoOwner: async (deps) => {
    const { chiamaGrezzo } = await import('../../scripts/lib/biglietto-locale.mjs');
    try {
      const r = await chiamaGrezzo('stato', { ticket: BIGLIETTO }, deps);
      return { arrivata: r.status === 200, motivo: '' };
    } catch (e) { return { arrivata: false, motivo: e.message }; }
  },
};

test('ogni strada, con la fetch di Node anche sotto il freno sulle letture e l\'indirizzo vero: nessuna richiesta parte, e l\'esito lo dice', async () => {
  for (const frenata of [false, true]) {
    for (const [nome, strada] of Object.entries(STRADE)) {
      await conFetchDiNode(async (viste) => {
        const r = await strada({ idToken: async () => 'tok' });
        const come = `${nome}${frenata ? ' col freno' : ''}`;
        assert.deepEqual(viste, [], `${come}: nessuna richiesta verso il server vero`);
        assert.equal(r.arrivata, false, come);
        assert.match(r.motivo, new RegExp(MOTIVO), `${come}: il motivo dice che è una prova`);
      }, { frenata });
    }
  }
});

test('ogni strada raggiunge un server finto dato per indirizzo su questa macchina, senza passargli la fetch', async () => {
  const viste = [];
  const server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      viste.push(req.url);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(req.url.startsWith('/routineSpinte') ? '{"ok":true,"fiducia":"fidato"}' : '{"result":{"ok":true}}');
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const deps = { idToken: async () => 'tok', base, url: `${base}/localTicket` };
    for (const nome of ['spinteRoutine', 'spinteLocali', 'bigliettoOwner']) {
      const r = await STRADE[nome](deps);
      assert.equal(r.arrivata, true, `${nome}: ${r.motivo}`);
    }
    const r = await STRADE.fiducia({ idToken: async () => 'tok', url: `${base}/ownerFiducia` });
    assert.equal(r.arrivata, true, `fiducia: ${r.motivo}`);
    assert.deepEqual(viste, ['/routineSpinte', '/localTicket', '/localTicket', '/ownerFiducia']);
  } finally {
    server.close();
  }
});

test('un indirizzo fuori da questa macchina è un server vero anche se non è quello di produzione', () => {
  const figlio = spawnSync(process.execPath, ['--input-type=module', '-e',
    `import { call } from ${JSON.stringify(pathToFileURL(resolve(SCRIPTS, 'routine-channel.mjs')).href)};
     const r = await call('routineDeliver', { ticket: 'biglietto-finto', intent: 'verdict' }, { attempts: 1 });
     process.stdout.write(JSON.stringify(r));`,
  ], { env: { ...process.env, FILO_ROUTINE_API: 'https://server-di-prova.esempio' }, encoding: 'utf8' });
  assert.equal(figlio.status, 0, figlio.stderr);
  const r = JSON.parse(figlio.stdout);
  assert.deepEqual([r.status, r.body.code, r.body.detail, r.forseArrivata], [0, 'IN_PROVA', MOTIVO, false]);
});

test('senza il token passato dalla prova, la credenziale vera dell’owner non si conia nemmeno con la fetch finta della chiamata', async () => {
  const chiamate = [];
  const fetchImpl = async (url) => { chiamate.push(String(url)); return new Response('{"result":{"ok":true}}', { status: 200 }); };
  for (const nome of ['fiducia', 'bigliettoOwner', 'spinteLocali']) {
    await conFetchDiNode(async (viste) => {
      const r = await STRADE[nome]({ fetchImpl });
      assert.equal(r.arrivata, false, nome);
      assert.match(r.motivo, new RegExp(MOTIVO), nome);
      assert.deepEqual(viste, [], `${nome}: niente rinnovo del token verso Google`);
    });
  }
  assert.deepEqual(chiamate, []);
});

test('fuori da una prova la regola non ferma niente; dentro, la ferma solo il server vero con la fetch di Node', async () => {
  const { serverVeroInProva, fetchDiNode } = await import('../../scripts/lib/server-vero-in-prova.mjs');
  const vero = 'https://europe-west1-filo-8b9cb.cloudfunctions.net/routineDeliver';
  await conFetchDiNode(async () => {
    assert.equal(serverVeroInProva({ url: vero }, {}), false, 'fuori da una prova');
    assert.equal(serverVeroInProva({ url: vero }, { NODE_TEST_CONTEXT: 'child' }), true);
    assert.equal(serverVeroInProva({ url: vero, fetchImpl: async () => {} }, { NODE_TEST_CONTEXT: 'child' }), false);
    for (const locale of ['http://127.0.0.1:9', 'http://localhost:8080', 'http://[::1]:9']) {
      assert.equal(serverVeroInProva({ url: locale }, { NODE_TEST_CONTEXT: 'child' }), false, locale);
    }
    for (const altro of ['https://altro.esempio', 'non è un indirizzo', undefined]) {
      assert.equal(serverVeroInProva({ url: altro }, { NODE_TEST_CONTEXT: 'child' }), true, String(altro));
    }
  });
  await conFetchDiNode(async () => assert.equal(fetchDiNode(), true), { frenata: true });
  const prima = globalThis.fetch;
  globalThis.fetch = async () => new Response('{}');
  try {
    assert.equal(fetchDiNode(), false, 'una fetch sostituita dalla prova è un server finto');
    assert.equal(serverVeroInProva({ url: vero }, { NODE_TEST_CONTEXT: 'child' }), false);
  } finally { globalThis.fetch = prima; }
});

test('la regola sta in un posto: nessuno strumento ne tiene una copia sua', () => {
  const copie = [];
  const giro = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== 'node_modules') giro(p); continue; }
      if (!/\.(mjs|cjs|js)$/.test(e.name) || /server-vero-in-prova\.mjs$/.test(p)) continue;
      const src = readFileSync(p, 'utf8');
      if (/niente server vero|fetch\.name\s*===|NODE_TEST_CONTEXT[^\n]*fetchImpl|fetchImpl[^\n]*NODE_TEST_CONTEXT/.test(src)) copie.push(p);
    }
  };
  giro(SCRIPTS);
  assert.deepEqual(copie, [], 'chi chiama il server chiede a serverVeroInProva');
});

test('call: col server vero e dentro una prova non parte nessuna richiesta, e l\'esito dice che non è mai partita', async () => {
  const prima = globalThis.fetch;
  const viste = [];
  // Si chiama «fetch» come quello di Node, e non è passato a call(): per il canale è il fetch vero di una sessione.
  globalThis.fetch = async function fetch(url) { viste.push(String(url)); return new Response('{"ok":false,"reason":"bad_ticket"}', { status: 401 }); };
  try {
    assert.ok(process.env.NODE_TEST_CONTEXT, 'il file gira sotto node --test');
    const { call } = await import('../../scripts/routine-channel.mjs');
    const r = await call('routineDeliver', { ticket: 'biglietto-finto', intent: 'verdict' }, { sleep: async () => {} });
    assert.deepEqual(viste, [], 'nessuna richiesta verso il server vero');
    assert.equal(r.status, 0);
    assert.equal(r.forseArrivata, false, 'una richiesta mai partita non lascia l\'esito ignoto');
    assert.equal(r.body.detail, 'niente server vero dentro una prova');
  } finally {
    globalThis.fetch = prima;
  }
});

test('dispatch --record-verifier e --record-secaudit dentro una prova: niente arriva al server vero', () => {
  const sandbox = cartellaTemporanea('filo-2855-repo-');
  const fuori = cartellaTemporanea('filo-2855-fuori-');
  try {
    const g = (args) => spawnSync('git', args, { cwd: sandbox, encoding: 'utf8' });
    g(['init', '-q', '--initial-branch=main']);
    g(['config', 'user.email', 't@t']); g(['config', 'user.name', 't']);
    writeFileSync(resolve(sandbox, 'base.txt'), 'base\n', 'utf8');
    g(['add', '-A']); g(['commit', '-qm', 'base']);
    const NOTA = resolve(fuori, 'nota.md');
    writeFileSync(NOTA, 'Letto il diff riga per riga: solo CSS e un test. Niente di sospetto.', 'utf8');
    // Il gancio registra ogni richiesta che il processo figlio manda, e risponde come il server vero a un biglietto finto.
    // Si chiama «fetch» come quello di Node: per dispatch è il fetch della sessione.
    const LOG = resolve(fuori, 'richieste.log');
    const GANCIO = resolve(fuori, 'gancio.mjs');
    writeFileSync(GANCIO, [
      "import { appendFileSync } from 'node:fs';",
      'globalThis.fetch = async function fetch(url) {',
      `  appendFileSync(${JSON.stringify(LOG)}, String(url) + '\\n');`,
      "  return new Response('{\"ok\":false,\"reason\":\"bad_ticket\"}', { status: 401, headers: { 'content-type': 'application/json' } });",
      '};',
    ].join('\n'), 'utf8');
    const env = {
      ...process.env,
      NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --import ${pathToFileURL(GANCIO).href}`.trim(),
      FILO_REPO_ROOT: sandbox,
      FILO_TOOLS_ROOT: sandbox,
      FILO_DISPATCH_STATE_DIR: resolve(fuori, 'stato'),
      FILO_NO_BEAT: '1',
      FILO_ROUTINE_TICKET: 'biglietto-finto',
    };
    delete env.FILO_ROUTINE_API;
    const lancia = (args) => spawnSync(process.execPath, [DISPATCH, ...args], { env, cwd: sandbox, encoding: 'utf8' });

    const verdetto = lancia(['--record-verifier', 'ID1',
      'Provato ad aprire la pagina e a salvare con il titolo vuoto: funziona tutto, non ho trovato niente da segnalare.']);
    assert.notEqual(verdetto.status, 1, `la critica passa i controlli locali: ${verdetto.stderr}`);
    const sicurezza = lancia(['--record-secaudit', 'ID1', 'pass', '--nota', NOTA]);
    assert.notEqual(sicurezza.status, 1, `il pass con la nota passa i controlli locali: ${sicurezza.stderr}`);

    const richieste = existsSync(LOG) ? readFileSync(LOG, 'utf8').split('\n').filter(Boolean) : [];
    assert.deepEqual(richieste.filter((u) => PRODUZIONE.test(u)), [], 'nessuna consegna verso il server vero');
  } finally {
    togliCartella(sandbox);
    togliCartella(fuori);
  }
});

test('un server finto dato con FILO_ROUTINE_API riceve la consegna anche dentro una prova', async () => {
  const corpi = [];
  const server = createServer((req, res) => {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => {
      corpi.push({ url: req.url, body: JSON.parse(b || '{}') });
      res.writeHead(401, { 'content-type': 'application/json' });
      res.end('{"ok":false,"reason":"bad_ticket"}');
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    const { port } = server.address();
    const figlio = spawn(process.execPath, ['--input-type=module', '-e',
      `import { call } from ${JSON.stringify(pathToFileURL(fileURLToPath(new URL('../../scripts/routine-channel.mjs', import.meta.url))).href)};
       const r = await call('routineDeliver', { ticket: 'biglietto-finto', intent: 'verdict' }, { attempts: 1 });
       process.stdout.write(JSON.stringify(r));`,
    ], { env: { ...process.env, FILO_ROUTINE_API: `http://127.0.0.1:${port}` } });
    let out = '';
    figlio.stdout.on('data', (c) => { out += c; });
    const codice = await new Promise((ok) => figlio.on('close', ok));
    assert.equal(codice, 0);
    assert.equal(JSON.parse(out).status, 401);
    assert.deepEqual(corpi.map((c) => [c.url, c.body.intent]), [['/routineDeliver', 'verdict']]);
  } finally {
    server.close();
  }
});
