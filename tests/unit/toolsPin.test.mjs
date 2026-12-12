// GLI STRUMENTI DEL GIRO NON VENGONO DAL RAMO SU CUI SI LAVORA.
//
// PERCHÉ QUESTO FILE ESISTE
//   Un giro di routine scarica la versione aggiornata, poi apre il ramo del
//   feedback su cui deve lavorare. Da quel momento ogni file del progetto è
//   quello del ramo: strumenti del giro e ricette dei ruoli compresi.
//
//   Il 24 agosto è costato un'ora di lavoro. Il battito automatico, aggiunto il
//   giorno prima, non esisteva sul ramo del 22: il lavoratore ha eseguito lo
//   strumento vecchio, che quel battito non lo avvia. Nessun errore e nessuna
//   traccia — quel codice semplicemente non fa quella cosa. Quaranta minuti di
//   silenzio, il server ha dato il giro per morto e ne ha acceso un altro
//   sopra, e la consegna è stata rifiutata. Con la correzione già in
//   produzione da un giorno.
//
//   Il controllo che conta è l'ultimo: si costruisce un progetto finto con uno
//   strumento "nuovo" e un ramo che ne contiene uno "vecchio", si apre il ramo,
//   e si guarda quale dei due viene eseguito. Senza la copia fissata esce il
//   vecchio, ed è rosso.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sorgenteDispatch } from '../helpers/sorgenteDispatch.mjs';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

// Il preflight riuscito installa il gancio dell'orchestratore cieco nelle impostazioni utente: mai in quelle vere.
process.env.CLAUDE_CONFIG_DIR = cartellaTemporanea('filo-claude-utente-');

// Un percorso alla unix, su Windows, viene ancorato al disco corrente. L'atteso
// si costruisce con la stessa normalizzazione dello strumento, o il controllo
// fallirebbe per il sistema operativo invece che per il codice.
const comeScritto = (p) => resolve(p).split('\\').join('/');

import {
  PINNED_PATHS, TOOLS_ROOT, pinTools, pinnedRepoRoot, absolutizeRecipe, pinWorkerTools, pinnedDirWorker,
  absolutizeOutput, absolutizePrinted, pinnedCommit, lavoroGiaPreso,
} from '../../scripts/lib/tools-pin.mjs';

function progettoFinto() {
  const casa = cartellaTemporanea('filo-strumenti-');
  // Tutto quello che la copia deve contenere: se qui ne manca un pezzo, il
  // banco di prova diverge dalla produzione e nasconde proprio il guasto che
  // ha bocciato la prima versione (copia incompleta, giro che si ferma).
  for (const p of PINNED_PATHS) {
    if (p.endsWith('.js')) { mkdirSync(dirname(resolve(casa, p)), { recursive: true }); writeFileSync(resolve(casa, p), '', 'utf8'); }
    else mkdirSync(resolve(casa, p), { recursive: true });
  }
  mkdirSync(resolve(casa, 'scripts', 'lib'), { recursive: true });
  mkdirSync(resolve(casa, 'routines', 'roles'), { recursive: true });
  return casa;
}

// ── La copia ───────────────────────────────────────────────────────────────

test('la copia degli strumenti finisce FUORI dal progetto', () => {
  const casa = progettoFinto();
  const dove = resolve(tmpdir(), `filo-strumenti-prova-${process.pid}`);
  try {
    writeFileSync(resolve(casa, 'scripts', 'x.mjs'), 'export const v = "nuovo";\n', 'utf8');
    writeFileSync(resolve(casa, 'routines', 'roles', 'r.md'), 'ricetta\n', 'utf8');
    const r = pinTools(casa, { dest: dove });
    assert.equal(r.ok, true, r.why);
    assert.ok(!resolve(r.dir).startsWith(resolve(casa)),
      'dentro il progetto sarebbe di nuovo soggetta al cambio di ramo');
    for (const p of PINNED_PATHS) assert.ok(existsSync(resolve(r.dir, p)), `manca ${p}`);
  } finally {
    togliCartella(dove);
    togliCartella(casa);
  }
});

test('la copia si ricorda da sola dove sta il progetto', () => {
  // Nessuno deve passarselo di mano in mano: è la stessa scelta del marcatore
  // del biglietto, e per lo stesso motivo.
  const casa = progettoFinto();
  const dove = resolve(tmpdir(), `filo-strumenti-prova2-${process.pid}`);
  try {
    writeFileSync(resolve(casa, 'scripts', 'x.mjs'), 'x\n', 'utf8');
    const r = pinTools(casa, { dest: dove });
    assert.equal(pinnedRepoRoot(r.dir), resolve(casa));
  } finally {
    togliCartella(dove);
    togliCartella(casa);
  }
});

test('strumenti non fissati: nessun progetto da ricordare', () => {
  const casa = progettoFinto();
  try {
    assert.equal(pinnedRepoRoot(casa), '');
  } finally {
    togliCartella(casa);
  }
});

test('non si fissa sopra la copia che sta girando', () => {
  // A metà giro il progetto è aperto sul ramo di lavoro: ricopiare da lì
  // sovrascriverebbe gli strumenti buoni con quelli del ramo, cioè il guasto
  // eseguito dalle nostre mani.
  const casa = progettoFinto();
  try {
    const r = pinTools(casa, { dest: TOOLS_ROOT });
    assert.equal(r.ok, true);
    assert.equal(r.why, 'già fissati');
    assert.equal(r.dir, TOOLS_ROOT);
  } finally {
    togliCartella(casa);
  }
});

test('una copia vecchia non sopravvive alla nuova', () => {
  // Una copia rimasta lì dal giro prima sarebbe lo stesso difetto con un'altra
  // faccia: strumenti vecchi eseguiti da un giro nuovo.
  const casa = progettoFinto();
  const dove = resolve(tmpdir(), `filo-strumenti-prova3-${process.pid}`);
  try {
    writeFileSync(resolve(casa, 'scripts', 'vecchio.mjs'), 'v\n', 'utf8');
    pinTools(casa, { dest: dove });
    rmSync(resolve(casa, 'scripts', 'vecchio.mjs'));
    writeFileSync(resolve(casa, 'scripts', 'nuovo.mjs'), 'n\n', 'utf8');
    const r = pinTools(casa, { dest: dove });
    assert.ok(existsSync(resolve(r.dir, 'scripts', 'nuovo.mjs')));
    assert.ok(!existsSync(resolve(r.dir, 'scripts', 'vecchio.mjs')),
      'il residuo del giro prima non deve restare in giro');
  } finally {
    togliCartella(dove);
    togliCartella(casa);
  }
});

test('worker in parallelo (#1157): una copia a testa, presa dagli strumenti dell\'orchestratore, col clone come progetto', () => {
  // Con una sola copia condivisa, ripinnare un worker a giro iniziato toglie gli
  // strumenti da sotto chi lavora, e tutti scriverebbero nella stessa cartella.
  const orchestratore = progettoFinto();
  const cloneA = progettoFinto();
  const cloneB = progettoFinto();
  const base = resolve(tmpdir(), `filo-strumenti-prova-worker-${process.pid}`);
  try {
    writeFileSync(resolve(orchestratore, 'scripts', 'buono.mjs'), 'o\n', 'utf8');
    writeFileSync(resolve(cloneA, 'scripts', 'del-ramo.mjs'), 'r\n', 'utf8');
    const suo = pinTools(orchestratore, { dest: base });
    assert.equal(suo.ok, true);
    const a = pinWorkerTools(cloneA, 1, { da: orchestratore, base });
    const b = pinWorkerTools(cloneB, 2, { da: orchestratore, base });
    assert.equal(a.ok && b.ok, true, `${a.why} ${b.why}`);
    assert.equal(a.dir, pinnedDirWorker(1, base));
    assert.notEqual(a.dir, b.dir);
    assert.equal(pinnedRepoRoot(a.dir), resolve(cloneA), 'il progetto del worker 1 è il suo clone');
    assert.equal(pinnedRepoRoot(b.dir), resolve(cloneB));
    assert.ok(existsSync(resolve(a.dir, 'scripts', 'buono.mjs')), 'gli strumenti vengono dall\'orchestratore');
    assert.ok(!existsSync(resolve(a.dir, 'scripts', 'del-ramo.mjs')), 'non dal clone, che è già sul ramo');

    // Ripinnare il worker 1 non tocca la copia dell'orchestratore né quella del worker 2.
    writeFileSync(resolve(b.dir, 'in-uso.txt'), 'x\n', 'utf8');
    assert.equal(pinWorkerTools(cloneA, 1, { da: orchestratore, base }).ok, true);
    assert.ok(existsSync(resolve(b.dir, 'in-uso.txt')), 'la copia del worker 2 resta');
    assert.equal(pinnedRepoRoot(base), resolve(orchestratore), 'e quella dell\'orchestratore pure');
    assert.throws(() => pinnedDirWorker(0, base), /non valido/);
    assert.equal(pinWorkerTools(cloneA, 'x', { da: orchestratore, base }).ok, false);
  } finally {
    for (const d of [base, `${base}-1`, `${base}-2`, orchestratore, cloneA, cloneB]) togliCartella(d);
  }
});

// ── La regola, non l'elenco ────────────────────────────────────────────────

test('nessuno strumento importa roba che la copia non contiene', async () => {
  // L'elenco di cosa copiare si legge e sembra sempre giusto: è così che è
  // passata la prima versione, senza la configurazione degli accessi. Questo
  // controllo guarda gli IMPORT veri e chiede se ognuno cade dentro la copia.
  // Chi domani aggiunge un import fuori dal recinto lo scopre qui, non in cloud
  // con un giro che si ferma dicendo che è colpa della rete.
  const { readdirSync, statSync } = await import('node:fs');
  const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

  const file = [];
  const cammina = (dir) => {
    for (const n of readdirSync(dir)) {
      const p = resolve(dir, n);
      if (statSync(p).isDirectory()) cammina(p);
      else if (p.endsWith('.mjs') || p.endsWith('.js')) file.push(p);
    }
  };
  cammina(resolve(REPO, 'scripts'));

  const dentro = (p) => PINNED_PATHS.some((q) => {
    const base = resolve(REPO, q);
    return p === base || p.startsWith(base + '\\') || p.startsWith(base + '/');
  });

  const fuori = [];
  for (const f of file) {
    const testo = readFileSync(f, 'utf8');
    // Import e require con percorso relativo che RISALE fuori da scripts/.
    for (const m of testo.matchAll(/(?:from|import|require)\s*\(?\s*['"](\.\.[^'"]*)['"]/g)) {
      const bersaglio = resolve(dirname(f), m[1]);
      if (!dentro(bersaglio)) {
        fuori.push(`${f.slice(REPO.length + 1)} → ${m[1]}`);
      }
    }
  }

  assert.deepEqual(fuori, [],
    `questi strumenti importano roba fuori dalla copia: o si aggiunge il percorso a quelli fissati, o l'import va tolto:\n${fuori.join('\n')}`);
});

test('dalla copia, git continua a parlare col PROGETTO', async () => {
  // La copia non è un deposito git. Uno strumento che dalla copia interroga git
  // per ritrovare le credenziali dell'owner non troverebbe niente, e direbbe
  // "nessuna credenziale" invece di "sto guardando nel posto sbagliato".
  const { spawn } = await import('node:child_process');
  const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const finto = cartellaTemporanea('filo-progetto-');
  const dove = resolve(tmpdir(), `filo-strumenti-git-${process.pid}`);

  try {
    execFileSync('git', ['init', '-q'], { cwd: finto, stdio: 'ignore' });
    mkdirSync(resolve(finto, 'tests', 'agent'), { recursive: true });
    writeFileSync(resolve(finto, 'tests', 'agent', '.env'),
      'FILO_ADMIN_REFRESH_TOKEN=segno-del-progetto\n', 'utf8');

    const pin = pinTools(REPO, { dest: dove });
    assert.equal(pin.ok, true, pin.why);
    // La copia punta al progetto finto, come farebbe in cloud.
    writeFileSync(resolve(dove, '.filo-repo-root'), `${finto}\n`, 'utf8');

    const out = await new Promise((fine) => {
      const p = spawn(process.execPath, [
        '--input-type=module', '-e',
        `import { findAdminRefreshToken } from ${JSON.stringify(`file:///${resolve(dove, 'scripts', 'lib', 'firestore-auth.mjs').split('\\').join('/')}`)};
         console.log(String(findAdminRefreshToken()));`,
      ], {
        cwd: dove,
        env: { ...process.env, FILO_ADMIN_REFRESH_TOKEN: '', FILO_SA_KEY: '', GOOGLE_APPLICATION_CREDENTIALS: '' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let so = ''; let se = '';
      p.stdout.on('data', (c) => { so += c; });
      p.stderr.on('data', (c) => { se += c; });
      p.on('close', () => fine({ so, se }));
    });

    assert.match(out.so, /segno-del-progetto/,
      `dalla copia non ha ritrovato il progetto: ${out.so.trim()} ${out.se.slice(-200)}`);
  } finally {
    togliCartella(dove);
    togliCartella(finto);
  }
});

// ── Le ricette ─────────────────────────────────────────────────────────────

test('le ricette puntano agli strumenti fissati, non a quelli del ramo', () => {
  // Le ricette dicono `node scripts/…`, che dalla cartella di lavoro porta
  // dritto agli strumenti del ramo: il difetto rientrerebbe dalla porta delle
  // istruzioni anche con la copia in piedi.
  const testo = 'Rilascia con `node scripts/routine-channel.mjs release <biglietto>`.';
  const fuori = absolutizeRecipe(testo, '/tmp/strumenti', '/progetto');
  assert.ok(fuori.includes(`node "${comeScritto('/tmp/strumenti')}/scripts/routine-channel.mjs"`),
    `percorso non riscritto: ${fuori}`);
  assert.ok(!/node scripts\//.test(fuori), 'non deve restare nessun percorso relativo');
});

test('a strumenti NON fissati la ricetta resta quella scritta', () => {
  // In locale gli strumenti sono quelli del progetto: riscrivere i percorsi
  // sarebbe rumore, e renderebbe le ricette illeggibili per chi le mantiene.
  const testo = 'Lancia `node scripts/dispatch.mjs --ticket <b>`.';
  assert.equal(absolutizeRecipe(testo, '/progetto', '/progetto'), testo);
});

test('più comandi nella stessa ricetta vengono riscritti tutti', () => {
  const testo = 'node scripts/a.mjs poi node scripts/lib/b.mjs infine node scripts/c.mjs --x';
  const fuori = absolutizeRecipe(testo, '/t', '/p');
  const base = comeScritto('/t');
  assert.equal(fuori.split(`node "${base}/scripts/`).length - 1, 3);
  assert.ok(fuori.includes(`node "${base}/scripts/lib/b.mjs"`), fuori);
});

// ── I testi stampati (#763) ────────────────────────────────────────────────

const REPO_VERO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const flussoFinto = () => {
  const scritto = [];
  return { scritto, write: (c) => { scritto.push(c); return true; } };
};

test('i comandi che gli strumenti stampano, quelli del server compresi, portano agli strumenti fissati', async () => {
  // Le porte di #763: il pass senza nota, la pulizia delle prove, e le istruzioni del server che dispatch ristampa.
  const { verifierReplyText, secauditSenzaNota } = await import('../../scripts/dispatch.mjs');
  const f = flussoFinto();
  assert.equal(absolutizeOutput('/progetto', { toolsRoot: '/strumenti', streams: [f] }), true);
  f.write(verifierReplyText({
    outcome: 'fix',
    phase2: {
      findings: [{ level: 2, text: 'rotto' }],
      derived: [{ level: 0, text: 'raro' }],
      instructions: 'Consegna con node scripts/dispatch.mjs --record-fixed X "<report>".\nPoi node scripts/routine-channel.mjs release <biglietto> --role fixer',
    },
  }, 'X'));
  f.write(`${secauditSenzaNota('pass', '')}\n`);
  const tutto = f.scritto.join('');
  assert.ok(!/node scripts\//.test(tutto), `resta un comando relativo:\n${tutto}`);
  const base = comeScritto('/strumenti');
  for (const c of ['dispatch.mjs" --record-pulizia X', 'dispatch.mjs" --record-fixed X', 'routine-channel.mjs" release', 'dispatch.mjs" --record-secaudit <id> pass', 'dispatch.mjs" --record-fixed <id>']) {
    assert.ok(tutto.includes(`node "${base}/scripts/${c}`), `manca ${c}:\n${tutto}`);
  }
});

test('un JSON stampato resta intatto: dentro c\'è testo di altri, e le virgolette lo romperebbero', () => {
  const busta = `${JSON.stringify({ feedback: 'danno ancora `node scripts/dispatch.mjs …`' }, null, 2)}\n`;
  assert.equal(absolutizePrinted(busta, '/strumenti', '/progetto'), busta);
  assert.doesNotThrow(() => JSON.parse(absolutizePrinted(busta, '/strumenti', '/progetto')));
  // Una parentesi in testa non basta a fare un JSON.
  assert.ok(absolutizePrinted('[dispatch] rilancia: node scripts/dispatch.mjs --help', '/strumenti', '/progetto')
    .includes(`node "${comeScritto('/strumenti')}/scripts/dispatch.mjs"`));
  assert.equal(absolutizePrinted(Buffer.from('node scripts/x.mjs'), '/t', '/p').toString(), 'node scripts/x.mjs');
});

test('a strumenti NON fissati le stampe restano quelle scritte, e il filtro non si somma', () => {
  const f = flussoFinto();
  const scrivi = f.write;
  assert.equal(absolutizeOutput('/progetto', { toolsRoot: '/progetto', streams: [f] }), false);
  assert.equal(f.write, scrivi);
  const g = flussoFinto();
  absolutizeOutput('/progetto', { toolsRoot: '/strumenti', streams: [g] });
  const una = g.write;
  absolutizeOutput('/progetto', { toolsRoot: '/altrove', streams: [g] });
  assert.equal(g.write, una);
});

test('ogni strumento che le ricette nominano passa le sue stampe dal filtro', () => {
  const ruoli = resolve(REPO_VERO, 'routines', 'roles');
  const nomi = new Set();
  for (const f of readdirSync(ruoli).filter((n) => n.endsWith('.md'))) {
    for (const m of readFileSync(resolve(ruoli, f), 'utf8').matchAll(/\bnode\s+scripts\/([A-Za-z0-9._-]+\.mjs)/g)) nomi.add(m[1]);
  }
  assert.ok(nomi.has('dispatch.mjs') && nomi.has('routine-channel.mjs'), [...nomi].join(', '));
  for (const n of nomi) {
    assert.match(readFileSync(resolve(REPO_VERO, 'scripts', n), 'utf8'), /\babsolutizeOutput\(/,
      `${n} stampa comandi che dalla cartella di lavoro portano agli strumenti del ramo`);
  }
});

test('dalla copia, i testi che gli strumenti stampano portano alla copia', () => {
  const dove = resolve(tmpdir(), `filo-strumenti-stampe-${process.pid}`);
  const casa = cartellaTemporanea('filo-progetto-stampe-');
  try {
    const pin = pinTools(REPO_VERO, { dest: dove });
    assert.equal(pin.ok, true, pin.why);
    const env = { ...process.env, FILO_REPO_ROOT: casa, FILO_DISPATCH_STATE_DIR: resolve(casa, 'stato'), FILO_NO_BEAT: '1', FILO_ROUTINE_TICKET: '' };
    const casi = [
      ['dispatch.mjs', ['--record-secaudit', 'X', 'pass'], 'dispatch.mjs" --record-secaudit'],
      ['routine-channel.mjs', ['deliver', 'b-prova-con-la-forma-vera-di-un-biglietto', 'domanda', '--notes', 'x'], 'domanda.mjs" chiedi'],
      ['lancia-electron.mjs', [], 'lancia-electron.mjs" <comando>'],
    ];
    for (const [strumento, args, atteso] of casi) {
      const r = spawnSync(process.execPath, [resolve(dove, 'scripts', strumento), ...args], { cwd: casa, env, encoding: 'utf8' });
      const tutto = `${r.stdout}${r.stderr}`;
      assert.ok(tutto.includes(`${basename(dove)}/scripts/${atteso}`), `${strumento}: il comando non nomina la copia:\n${tutto.slice(-600)}`);
      assert.ok(!/node scripts\//.test(tutto), `${strumento}: resta un comando relativo:\n${tutto.slice(-600)}`);
    }
  } finally {
    togliCartella(dove);
    togliCartella(casa, { tentativi: 10 });
  }
});

// ── Il controllo che conta ─────────────────────────────────────────────────

test('il preflight FISSA gli strumenti e consegna istruzioni che puntano lì', async () => {
  // La giuntura vera: non la funzione che copia, ma il momento del giro in cui
  // viene chiamata. Il preflight è l'unico punto in cui la cartella è ancora
  // sulla versione aggiornata; se la copia non parte da lì non serve a niente.
  const { createServer } = await import('node:http');
  const { spawn } = await import('node:child_process');
  const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

  const srv = createServer((req, res) => {
    let b = ''; req.on('data', (c) => { b += c; });
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url.includes('config')) res.end(JSON.stringify({ fields: { enabled: { booleanValue: true } } }));
      else res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const dove = resolve(tmpdir(), `filo-strumenti-preflight-${process.pid}`);

  try {
    const out = await new Promise((fine) => {
      const p = spawn(process.execPath, [resolve(REPO, 'scripts', 'dispatch.mjs'), '--preflight'], {
        cwd: REPO,
        env: {
          ...process.env,
          FILO_ROUTINE_API: `http://127.0.0.1:${port}`,
          FILO_ROUTINE_CONFIG_URL: `http://127.0.0.1:${port}/config`,
          FILO_ROUTINES_ENABLED: '1',
          FILO_PREFLIGHT_ANY_BRANCH: '1',
          FILO_TOOLS_DIR: dove,
          FILO_NO_BEAT: '1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let so = ''; let se = '';
      p.stdout.on('data', (c) => { so += c; });
      p.stderr.on('data', (c) => { se += c; });
      p.on('close', (code) => fine({ so, se, code }));
    });

    assert.equal(out.code, 0, `il preflight doveva dire che si lavora: ${out.se.slice(-300)}`);
    assert.ok(existsSync(resolve(dove, 'scripts', 'dispatch.mjs')),
      'gli strumenti non sono stati copiati fuori dal progetto');
    assert.ok(existsSync(resolve(dove, 'routines', 'roles', 'orchestrator.md')),
      'anche le ricette dei ruoli devono seguire gli strumenti');
    assert.equal(pinnedRepoRoot(dove), resolve(REPO), 'la copia deve ricordare il progetto');
    // Senza il commit la sessione vecchia non si riconosce più, in silenzio (#1796).
    assert.equal(pinnedCommit(dove), execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO, encoding: 'utf8' }).trim(),
      'la copia deve ricordare il commit intero da cui viene');
    assert.equal(lavoroGiaPreso(dove), false, 'una copia appena fissata non ha ancora preso biglietti');
    // E le istruzioni consegnate devono puntare alla copia, non al progetto.
    assert.ok(!/node scripts\//.test(out.so),
      `le istruzioni rimandano ancora agli strumenti del ramo:\n${out.so.slice(0, 400)}`);
    assert.ok(out.so.includes(`${resolve(dove).split('\\').join('/')}/scripts/`),
      'le istruzioni devono nominare la copia');
  } finally {
    srv.close();
    togliCartella(dove);
  }
});

test('al lavoratore arrivano le ricette FISSATE, non quelle del ramo', async () => {
  // Il caso di produzione: dispatch gira dalla copia, il progetto è aperto su un
  // ramo vecchio, e le ricette del ramo dicono un'altra cosa. Sono le istruzioni
  // che portano il lavoratore a usare gli strumenti giusti: se tornano indietro
  // loro, torna indietro tutto il resto dietro di loro.
  const { createServer } = await import('node:http');
  const { spawn } = await import('node:child_process');
  const { cpSync } = await import('node:fs');
  const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

  const srv = createServer((req, res) => {
    let b = ''; req.on('data', (c) => { b += c; });
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url.endsWith('/routineWork')) {
        res.end(JSON.stringify({ ok: true, role: 'new-work', id: '', num: '', branch: '', payload: {} }));
      } else if (req.url.includes('config')) {
        res.end(JSON.stringify({ fields: { enabled: { booleanValue: true } } }));
      } else res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;

  const casa = progettoFinto();
  const dove = resolve(tmpdir(), `filo-strumenti-ricette-${process.pid}`);
  try {
    // Il progetto: strumenti veri (servono a farlo girare) e ricetta AGGIORNATA.
    cpSync(resolve(REPO, 'scripts'), resolve(casa, 'scripts'), { recursive: true });
    // La busta del server finto non ha il feedback: dispatch consegna la ricetta del guasto, senza toccare git.
    writeFileSync(resolve(casa, 'routines', 'roles', 'halt.md'),
      'RICETTA AGGIORNATA\nRilascia con node scripts/routine-channel.mjs release <biglietto>\n', 'utf8');

    // Il giro fissa gli strumenti finché la cartella è ancora aggiornata.
    const pin = pinTools(casa, { dest: dove });
    assert.equal(pin.ok, true, pin.why);

    // Poi si apre il ramo vecchio: da qui il progetto dice un'altra cosa.
    writeFileSync(resolve(casa, 'routines', 'roles', 'halt.md'), 'RICETTA DI DUE GIORNI FA\n', 'utf8');

    const out = await new Promise((fine) => {
      const p = spawn(process.execPath, [resolve(dove, 'scripts', 'dispatch.mjs'), '--ticket', 'b-prova-con-la-forma-vera-di-un-biglietto'], {
        cwd: casa,
        env: {
          ...process.env,
          FILO_ROUTINE_API: `http://127.0.0.1:${port}`,
          FILO_ROUTINE_CONFIG_URL: `http://127.0.0.1:${port}/config`,
          FILO_REPO_ROOT: casa,
          FILO_DISPATCH_STATE_DIR: resolve(casa, 'stato'),
          FILO_ROUTINES_ENABLED: '1',
          FILO_NO_BEAT: '1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let so = ''; let se = '';
      p.stdout.on('data', (c) => { so += c; });
      p.stderr.on('data', (c) => { se += c; });
      p.on('close', () => fine({ so, se }));
    });

    assert.match(out.so, /RICETTA AGGIORNATA/,
      `al lavoratore è arrivata la ricetta del ramo:\n${out.so.slice(0, 400)}\n${out.se.slice(-200)}`);
    assert.ok(!out.so.includes('DI DUE GIORNI FA'), 'la ricetta del ramo non deve arrivare mai');
    // E i comandi dentro la ricetta devono portare agli strumenti fissati: un
    // percorso relativo, eseguito dalla cartella di lavoro, tornerebbe dritto
    // agli strumenti del ramo vecchio.
    assert.ok(!out.so.includes('node scripts/'),
      `nella ricetta consegnata resta un percorso relativo: ${out.so.slice(0, 500)}`);
    // Sul nome della cartella e non sul percorso intero: fra forma breve e
    // forma lunga dei percorsi di sistema il confronto fallirebbe per il
    // sistema operativo invece che per il codice.
    assert.ok(out.so.includes(`${basename(dove)}/scripts/routine-channel.mjs`),
      `il comando deve nominare gli strumenti fissati: ${out.so.slice(0, 500)}`);
  } finally {
    srv.close();
    togliCartella(dove);
    togliCartella(casa, { tentativi: 10 });
    if (typeof altrove === 'string') togliCartella(altrove);
  }
});

test('la copia SA GIRARE da sola: il preflight lanciato da lì non si guasta', async () => {
  // Il rilievo che ha bocciato la prima versione: la copia conteneva gli
  // strumenti ma non i moduli che quegli strumenti importano. Il preflight
  // lanciato dalla copia usciva con "guasto", accusando l'interruttore o la
  // rete invece della copia incompleta — e "guasto" per l'orchestratore vuol
  // dire chiudere il giro senza ritentare.
  //
  // Questo controllo esegue la copia. È l'unico modo di sapere se è completa:
  // un elenco di cartelle si legge e sembra sempre giusto.
  const { createServer } = await import('node:http');
  const { spawn } = await import('node:child_process');
  const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

  const srv = createServer((req, res) => {
    let b = ''; req.on('data', (c) => { b += c; });
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url.includes('config')) res.end(JSON.stringify({ fields: { enabled: { booleanValue: true } } }));
      else res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const dove = resolve(tmpdir(), `filo-strumenti-autosuff-${process.pid}`);

  try {
    const pin = pinTools(REPO, { dest: dove });
    assert.equal(pin.ok, true, pin.why);

    const out = await new Promise((fine) => {
      // Lanciato DALLA COPIA, e senza dire dove sta il progetto: deve
      // ritrovarselo da sé col promemoria che si è scritto.
      const p = spawn(process.execPath, [resolve(dove, 'scripts', 'dispatch.mjs'), '--preflight'], {
        cwd: dove,
        env: {
          ...process.env,
          FILO_ROUTINE_API: `http://127.0.0.1:${port}`,
          FILO_ROUTINE_CONFIG_URL: `http://127.0.0.1:${port}/config`,
          FILO_ROUTINES_ENABLED: '1',
          FILO_PREFLIGHT_ANY_BRANCH: '1',
          FILO_TOOLS_DIR: dove,
          FILO_REPO_ROOT: '',
          FILO_NO_BEAT: '1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let so = ''; let se = '';
      p.stdout.on('data', (c) => { so += c; });
      p.stderr.on('data', (c) => { se += c; });
      p.on('close', (code) => fine({ so, se, code }));
    });

    assert.equal(out.code, 0,
      `il preflight dalla copia si è guastato: ${out.se.slice(-400) || out.so.slice(-400)}`);
    assert.ok(!/Cannot find module/i.test(out.se), `alla copia manca un pezzo: ${out.se.slice(-300)}`);
  } finally {
    srv.close();
    togliCartella(dove);
  }
});

test('se la copia non riesce, il giro si FERMA invece di usare gli strumenti del ramo', async () => {
  // Proseguire vorrebbe dire eseguire gli strumenti del ramo, cioè il guasto
  // che tutto questo viene a togliere — e quel guasto non si vede finché non
  // costa un'ora di lavoro. Meglio un giro saltato.
  const { createServer } = await import('node:http');
  const { spawn } = await import('node:child_process');
  const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

  const srv = createServer((req, res) => {
    let b = ''; req.on('data', (c) => { b += c; });
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url.includes('config')) res.end(JSON.stringify({ fields: { enabled: { booleanValue: true } } }));
      else res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  // Una destinazione che NON si può creare: un file al posto della cartella.
  const dove = resolve(tmpdir(), `filo-strumenti-bloccata-${process.pid}`);
  togliCartella(dove);
  mkdirSync(dirname(dove), { recursive: true });

  try {
    const out = await new Promise((fine) => {
      const p = spawn(process.execPath, [resolve(REPO, 'scripts', 'dispatch.mjs'), '--preflight'], {
        cwd: REPO,
        env: {
          ...process.env,
          FILO_ROUTINE_API: `http://127.0.0.1:${port}`,
          FILO_ROUTINE_CONFIG_URL: `http://127.0.0.1:${port}/config`,
          FILO_ROUTINES_ENABLED: '1',
          FILO_PREFLIGHT_ANY_BRANCH: '1',
          // Dentro una cartella che non esiste e non è creabile come tale.
          FILO_TOOLS_DIR: resolve(REPO, 'package.json', 'sotto'),
          FILO_NO_BEAT: '1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let so = ''; let se = '';
      p.stdout.on('data', (c) => { so += c; });
      p.stderr.on('data', (c) => { se += c; });
      p.on('close', (code) => fine({ so, se, code }));
    });

    assert.equal(out.code, 3, `doveva fermarsi come guasto, invece: ${out.code} ${out.so.slice(0, 200)}`);
    assert.match(out.se, /strumenti non fissati/, 'e il motivo deve dire QUALE cosa non è riuscita');
  } finally {
    srv.close();
  }
});

test('dalla copia, i marcatori del giro finiscono nel PROGETTO', async () => {
  // Il collegamento copia→progetto letto da dispatch: in cloud nessuno gli dice
  // dove sta il progetto, se lo ritrova col promemoria che la copia si è
  // scritta. Senza, biglietto e battito finirebbero accanto alla copia, dove
  // chi consegna non li cerca — e git parlerebbe con una cartella che non è un
  // deposito.
  const { createServer } = await import('node:http');
  const { spawn } = await import('node:child_process');
  const { cpSync } = await import('node:fs');
  const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

  const srv = createServer((req, res) => {
    let b = ''; req.on('data', (c) => { b += c; });
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url.endsWith('/routineWork')) {
        res.end(JSON.stringify({ ok: true, role: 'new-work', id: '', num: '', branch: '', payload: {} }));
      } else if (req.url.includes('config')) {
        res.end(JSON.stringify({ fields: { enabled: { booleanValue: true } } }));
      } else res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;

  const casa = progettoFinto();
  const dove = resolve(tmpdir(), `filo-strumenti-marcatori-${process.pid}`);
  try {
    cpSync(resolve(REPO, 'scripts'), resolve(casa, 'scripts'), { recursive: true });
    cpSync(resolve(REPO, 'src', 'main', 'auth'), resolve(casa, 'src', 'main', 'auth'), { recursive: true });
    writeFileSync(resolve(casa, 'routines', 'roles', 'halt.md'), 'ricetta\n', 'utf8');
    const pin = pinTools(casa, { dest: dove });
    assert.equal(pin.ok, true, pin.why);

    await new Promise((fine) => {
      // NIENTE `FILO_REPO_ROOT`: è la condizione vera in cloud.
      const p = spawn(process.execPath, [resolve(dove, 'scripts', 'dispatch.mjs'), '--ticket', 'b-prova-con-la-forma-vera-di-un-biglietto'], {
        cwd: dove,
        env: {
          ...process.env,
          FILO_ROUTINE_API: `http://127.0.0.1:${port}`,
          FILO_ROUTINE_CONFIG_URL: `http://127.0.0.1:${port}/config`,
          FILO_REPO_ROOT: '',
          FILO_DISPATCH_STATE_DIR: resolve(casa, 'stato'),
          FILO_ROUTINES_ENABLED: '1',
          FILO_NO_BEAT: '1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      p.on('close', fine);
    });

    assert.ok(existsSync(resolve(casa, '.claude', 'routine-ticket.json')),
      'il biglietto deve stare nel progetto: è lì che lo cerca chi consegna');
    assert.ok(!existsSync(resolve(dove, '.claude', 'routine-ticket.json')),
      'accanto alla copia non lo troverebbe nessuno');
  } finally {
    srv.close();
    togliCartella(dove);
    togliCartella(casa, { tentativi: 10 });
    if (typeof altrove === 'string') togliCartella(altrove);
  }
});

// QUI VIVEVA un controllo che lanciava il preflight nella cartella del repo
// stesso e pretendeva che si fermasse perché il ramo non era la linea
// principale. Era verde su questo ramo e SAREBBE DIVENTATO ROSSO UNA VOLTA
// FUSO: su main, pulito e aggiornato, il preflight passa — giustamente.
//
// Il costo non era teorico: la suite gira come cancello di pubblicazione ogni
// sei ore, e sarebbe rimasta rossa per sempre, senza versioni agli utenti e
// con un feedback aperto a ogni giro. Un test che dipende dal nome del ramo su
// cui è stato scritto è la stessa forma di guasto che questo file sorveglia:
// funziona qui, si rompe là.
//
// Il comportamento è coperto sotto, nel laboratorio git, dove il ramo di
// lavoro viene COSTRUITO invece che ereditato dall'ambiente.

test('la guardia sul ramo NON dipende da come il giro si dichiara', () => {
  // Appesa a una variabile che l'orchestratore esporta seguendo le istruzioni
  // che riceve DAL preflight, la guardia avrebbe avuto i test verdi e non
  // sarebbe scattata mai in produzione: la variabile arriva dopo di lei. È la
  // stessa forma di guasto che questo lavoro viene a chiudere, e il controllo
  // qui sopra la prova SENZA dichiararsi routine in nessun modo.
  const testo = readFileSync(
    resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts', 'dispatch.mjs'), 'utf8');
  const i = testo.indexOf('function checkoutNonAdatto');
  assert.ok(i > 0);
  const corpo = testo.slice(i, i + 600);
  assert.ok(!corpo.includes('FILO_ROUTINE '), 'la guardia non deve leggere come il giro si dichiara');
  assert.ok(!/process.env.FILO_ROUTINE/.test(corpo),
    'la guardia non deve appendersi a una variabile che arriva dopo di lei');
});

// ── La guardia sul checkout di partenza ────────────────────────────────────
//
// Banco di prova: un progetto con un suo "altrove" da cui aggiornarsi, così i
// casi si costruiscono davvero invece di simularli.
async function laboratorioGit() {
  const casa = cartellaTemporanea('filo-guardia-');
  const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { cpSync } = await import('node:fs');
  const g = (args, cwd = casa) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

  // L'altrove sta FUORI dalla cartella di lavoro: dentro, comparirebbe fra le
  // modifiche non salvate e falserebbe ogni controllo sullo stato del checkout.
  const altrove = resolve(dirname(casa), `${basename(casa)}-altrove.git`);
  execFileSync('git', ['init', '-q', '--bare', altrove], { stdio: 'ignore' });
  g(['init', '-q', '-b', 'main']);
  g(['config', 'user.email', 't@t']);
  g(['config', 'user.name', 't']);
  // Come Windows di serie, così il suo rosso si vede anche dal cancello su Linux; la fine riga la decide
  // `.gitattributes` del repo, come nel progetto vero: senza, un file rimesso dal commit usciva CRLF (#2056).
  g(['config', 'core.autocrlf', 'true']);
  cpSync(resolve(REPO, '.gitattributes'), resolve(casa, '.gitattributes'));
  // Gli strumenti veri: la guardia gira dentro dispatch, non da sola.
  // Tutto quello che la copia pretende: enumerarlo a mano qui vorrebbe dire
  // ricostruire lo stesso elenco in due posti, e vederli divergere.
  for (const p of PINNED_PATHS) {
    const da = resolve(REPO, p);
    if (!existsSync(da)) continue;
    mkdirSync(dirname(resolve(casa, p)), { recursive: true });
    cpSync(da, resolve(casa, p), { recursive: true });
  }
  mkdirSync(resolve(casa, 'routines', 'roles'), { recursive: true });
  writeFileSync(resolve(casa, 'routines', 'roles', 'orchestrator.md'), 'ricetta\n', 'utf8');
  g(['add', '-A']); g(['commit', '-qm', 'primo']);
  g(['remote', 'add', 'origin', altrove]);
  g(['push', '-q', '-u', 'origin', 'main']);
  return { casa, altrove, g };
}

async function preflightIn(casa, extra = {}) {
  const { createServer } = await import('node:http');
  const { spawn } = await import('node:child_process');
  const srv = createServer((req, res) => {
    let b = ''; req.on('data', (c) => { b += c; });
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url.includes('config')) res.end(JSON.stringify({ fields: { enabled: { booleanValue: true } } }));
      else res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const dove = resolve(tmpdir(), `filo-strumenti-lab-${process.pid}`);
  try {
    return await new Promise((fine) => {
      const p = spawn(process.execPath, [resolve(casa, 'scripts', 'dispatch.mjs'), '--preflight'], {
        cwd: casa,
        env: {
          ...process.env,
          FILO_ROUTINE_API: `http://127.0.0.1:${port}`,
          FILO_ROUTINE_CONFIG_URL: `http://127.0.0.1:${port}/config`,
          FILO_ROUTINES_ENABLED: '1',
          FILO_REPO_ROOT: casa,
          FILO_TOOLS_DIR: dove,
          FILO_PREFLIGHT_ANY_BRANCH: '',
          FILO_NO_BEAT: '1',
          ...extra,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let so = ''; let se = '';
      p.stdout.on('data', (c) => { so += c; });
      p.stderr.on('data', (c) => { se += c; });
      p.on('close', (code) => fine({ so, se, code }));
    });
  } finally {
    srv.close();
    togliCartella(dove);
  }
}

test('testa staccata sulla PUNTA della linea principale: si passa', async () => {
  // Il contenuto è esattamente quello giusto. Rifiutarla guardando il nome del
  // ramo sarebbe anche una bugia: il messaggio direbbe "sei su un altro ramo"
  // mentre i file sono identici.
  const { casa, altrove, g } = await laboratorioGit();
  try {
    g(['checkout', '-q', '--detach', 'HEAD']);
    const out = await preflightIn(casa);
    assert.equal(out.code, 0, `doveva passare: ${out.se.slice(-300)}`);
  } finally {
    togliCartella(casa, { tentativi: 10 });
    togliCartella(altrove);
  }
});

test('checkout indietro: si allinea da solo invece di morire', async () => {
  // Morire qui vorrebbe dire fermare il giro PRIMA del passo in cui la sua
  // stessa ricetta gli dice di aggiornarsi, con un esito che significa "chiudi
  // e non ritentare". L'aggiornamento si fa adesso, che è il momento giusto.
  const { casa, altrove, g } = await laboratorioGit();
  try {
    // Un commit nuovo sull'altrove, e il progetto resta indietro.
    writeFileSync(resolve(casa, 'nuovo.txt'), 'x', 'utf8');
    g(['add', '-A']); g(['commit', '-qm', 'secondo']); g(['push', '-q', 'origin', 'main']);
    const punta = g(['rev-parse', 'HEAD']);
    g(['reset', '--hard', '-q', 'HEAD~1']);
    assert.notEqual(g(['rev-parse', 'HEAD']), punta);

    const out = await preflightIn(casa);
    assert.equal(out.code, 0, `doveva allinearsi e proseguire: ${out.se.slice(-300)}`);
    assert.equal(g(['rev-parse', 'HEAD']), punta, 'e il checkout deve essere aggiornato davvero');
  } finally {
    togliCartella(casa, { tentativi: 10 });
    if (typeof altrove === 'string') togliCartella(altrove);
  }
});

test('ramo di lavoro: si ferma, e dice come si fa apposta', async () => {
  const { casa, altrove, g } = await laboratorioGit();
  try {
    g(['checkout', '-q', '-b', 'claude/qualcosa']);
    writeFileSync(resolve(casa, 'suo.txt'), 'x', 'utf8');
    g(['add', '-A']); g(['commit', '-qm', 'lavoro']);

    const out = await preflightIn(casa);
    assert.equal(out.code, 3, `doveva fermarsi: ${out.so.slice(0, 200)}`);
    assert.match(out.se, /claude\/qualcosa/, 'e dire da dove è partito');
    assert.match(out.se, /FILO_PREFLIGHT_ANY_BRANCH/,
      'e nominare la via di fuga: un rifiuto che non dice come si fa apposta è un muro');
  } finally {
    togliCartella(casa, { tentativi: 10 });
    if (typeof altrove === 'string') togliCartella(altrove);
  }
});

test('cartella sporca: ci si ferma ANCHE se il commit è quello giusto', async () => {
  // Un progetto fermo a metà di un'operazione può stare esattamente sul commit
  // giusto e avere i file rotti: un conflitto irrisolto lascia i suoi segni
  // dentro le ricette, e la copia se li porterebbe dietro. Il controllo del
  // pulito deve venire PRIMA del confronto dei contenuti, non dopo.
  const { casa, altrove, g } = await laboratorioGit();
  try {
    writeFileSync(resolve(casa, 'routines', 'roles', 'orchestrator.md'),
      '<<<<<<< HEAD\nricetta mia\n=======\nricetta loro\n>>>>>>> origin/main\n', 'utf8');
    const out = await preflightIn(casa);
    assert.equal(out.code, 3, `doveva fermarsi: ${out.so.slice(0, 200)}`);
    assert.match(out.se, /non salvata|non salvato/, 'e dire che la cartella non è pulita');
  } finally {
    togliCartella(casa, { tentativi: 10 });
    if (typeof altrove === 'string') togliCartella(altrove);
  }
});

// Un install fatto prima del preflight (dall'ambiente, o in una sessione ripresa) riscrive package-lock.json: non è
// roba di nessuno, e non deve costare il giro (#2040). Il resto della cartella sporca ferma ancora, qui sopra.
test('lockfile riscritto da npm prima del preflight: torna com\'è nel commit e il giro parte', async () => {
  const { casa, altrove, g } = await laboratorioGit();
  try {
    const lock = (v) => `{\n  "name": "filo",\n  "version": "${v}",\n  "lockfileVersion": 3\n}\n`;
    writeFileSync(resolve(casa, 'package-lock.json'), lock('0.2.246'), 'utf8');
    g(['add', '-A']); g(['commit', '-qm', 'lockfile']); g(['push', '-q', 'origin', 'main']);
    writeFileSync(resolve(casa, 'package-lock.json'), lock('0.2.256'), 'utf8');
    const out = await preflightIn(casa);
    assert.equal(out.code, 0, `doveva passare: ${out.se.slice(-300)}`);
    assert.match(out.se, /package-lock\.json riscritto da npm: rimesso com'è nel commit/);
    assert.equal(g(['status', '--porcelain']), '');
    assert.equal(readFileSync(resolve(casa, 'package-lock.json'), 'utf8'), lock('0.2.246'));

    // Con altro di sporco accanto non si tocca niente: la cartella ferma il giro com'è.
    writeFileSync(resolve(casa, 'package-lock.json'), lock('0.2.256'), 'utf8');
    writeFileSync(resolve(casa, 'routines', 'roles', 'orchestrator.md'), 'ricetta mezza\n', 'utf8');
    const ferma = await preflightIn(casa);
    assert.equal(ferma.code, 3, `doveva fermarsi: ${ferma.so.slice(0, 200)}`);
    assert.equal(readFileSync(resolve(casa, 'package-lock.json'), 'utf8'), lock('0.2.256'));
  } finally {
    togliCartella(casa, { tentativi: 10 });
    if (typeof altrove === 'string') togliCartella(altrove);
  }
});

test('guardia che non ha potuto guardare: passa, ma lo DICE', async () => {
  // Fallire aperti va bene: questo controllo non deve essere il punto in cui un
  // giro muore per un intoppo di rete. Farlo in silenzio no: con un remoto
  // chiamato in un altro modo il controllo saltava e il giro fissava strumenti
  // vecchi con un tranquillo "prontezza OK". È il guasto che la guardia esiste
  // per prevenire, riprodotto senza nemmeno un avviso.
  const { casa, altrove, g } = await laboratorioGit();
  try {
    g(['remote', 'rename', 'origin', 'altrimenti']);
    const out = await preflightIn(casa);
    assert.equal(out.code, 0, 'un remoto con un altro nome non è un motivo per morire');
    assert.match(out.se, /ATTENZIONE/,
      `un controllo saltato non deve somigliare a un controllo passato: ${out.se.slice(-200)}`);
  } finally {
    togliCartella(casa, { tentativi: 10 });
    if (typeof altrove === 'string') togliCartella(altrove);
  }
});

test('senza remoto la guardia lascia passare', async () => {
  // Fallire aperti: questo controllo esiste per accorgersi di una deriva, non
  // per essere il punto in cui un giro muore perché la rete non c'è.
  const { casa, altrove, g } = await laboratorioGit();
  try {
    g(['remote', 'remove', 'origin']);
    const out = await preflightIn(casa);
    assert.equal(out.code, 0, `doveva passare: ${out.se.slice(-300)}`);
  } finally {
    togliCartella(casa, { tentativi: 10 });
    if (typeof altrove === 'string') togliCartella(altrove);
  }
});

// (Qui fino al 2026-09-16 c'era un test che leggeva VERIFIER_CAPS dalla copia
// fissata di dispatch.mjs. Quel dato non esiste più: i tre bilanci del giro
// non hanno un default nel codice, li scrive l'owner in config/routines e li
// applica il server. Il principio — i DATI del giro vengono dalla copia, non
// dal ramo — resta coperto dal codice: VERIFIER_ROUND si carica da TOOLS_ROOT.)

test('aprire un ramo VECCHIO non riporta indietro gli strumenti del giro', () => {
  // Il guasto del 24 agosto, riprodotto: un progetto con lo strumento nuovo, un
  // ramo che ne contiene uno vecchio, e il ramo che viene aperto a metà giro.
  const casa = progettoFinto();
  const dove = resolve(tmpdir(), `filo-strumenti-prova4-${process.pid}`);
  const g = (args) => execFileSync('git', args, { cwd: casa, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    g(['init', '-q', '-b', 'main']);
    g(['config', 'user.email', 't@t']);
    g(['config', 'user.name', 't']);

    // Il ramo vecchio: lo strumento non sa fare la cosa nuova.
    writeFileSync(resolve(casa, 'scripts', 'attrezzo.mjs'), 'export const versione = "vecchia";\n', 'utf8');
    g(['add', '-A']); g(['commit', '-qm', 'vecchio']);
    g(['branch', 'lavoro-del-22']);

    // Sulla linea principale lo strumento è stato corretto.
    writeFileSync(resolve(casa, 'scripts', 'attrezzo.mjs'), 'export const versione = "nuova";\n', 'utf8');
    g(['add', '-A']); g(['commit', '-qm', 'nuovo']);

    // Il giro comincia qui, sulla versione aggiornata: è l'unico momento buono.
    const pin = pinTools(casa, { dest: dove });
    assert.equal(pin.ok, true, pin.why);

    // …e adesso si mette al lavoro sul ramo di due giorni fa.
    g(['checkout', '-q', 'lavoro-del-22']);

    const nelProgetto = readFileSync(resolve(casa, 'scripts', 'attrezzo.mjs'), 'utf8');
    const negliStrumenti = readFileSync(resolve(pin.dir, 'scripts', 'attrezzo.mjs'), 'utf8');

    assert.match(nelProgetto, /vecchia/, 'il progetto è sul ramo vecchio, come deve essere');
    assert.match(negliStrumenti, /nuova/,
      'gli strumenti del giro devono restare quelli aggiornati: è tutta la differenza');
  } finally {
    togliCartella(dove);
    togliCartella(casa, { tentativi: 10 });
    if (typeof altrove === 'string') togliCartella(altrove);
  }
});
