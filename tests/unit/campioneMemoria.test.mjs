// #3048: finish:check interrotto due volte da una ripartenza del contenitore, col guasto che diceva solo «i contatori
// ripartono da zero». Qui: il campione su disco della memoria (picco, ultimo, spec in corso) e il guasto che lo legge.

import '../helpers/senzaSessione.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';
import { figlioDiProva } from '../helpers/figliDiProva.mjs';

const REPO = resolve(import.meta.dirname, '..', '..');
const {
  accanto, aggiornaCampione, FILE_CAMPIONE, FILE_IN_CORSO, memoriaAlbero, passoDelCampione,
} = await import('../../scripts/lib/campione-memoria.mjs');
const { apriCorsa, corsaInterrotta, fileCorsa, guastoDellaCorsa, testoPerIlWorker } = await import('../../scripts/lib/corsa-controlli.mjs');
const { letturaMemoria } = await import('../../scripts/lib/memoria-contenitore.mjs');
const { default: SpecVerdi } = await import('../../scripts/lib/reporter-spec-verdi.mjs');

const fatti = [];
test.after(() => { for (const d of fatti) { try { togliCartella(d); } catch (_) {} } });
const repo = () => {
  const d = cartellaTemporanea('filo-campione-');
  fatti.push(d);
  execFileSync('git', ['init', '-q', d]);
  return d;
};

// Le cifre del contenitore delle routine: tetto dei comandi 13,4 GB su 16.
const TETTO = 13675;
const lettura = (usataMb, { avvioS = 1765249000, piccoMb = usataMb + 200 } = {}) => ({
  usataMb, tettoMb: TETTO, disponibileMb: TETTO - usataMb, totaleMb: 16087, piccoMb, avvioS, uccisioniComandi: 0, uccisioniSistema: 0,
});
// Dopo la ripartenza: contenitore nato dopo la corsa, contatori a zero, picco del kernel azzerato.
const DOPO = { usataMb: 80, tettoMb: TETTO, disponibileMb: 13600, totaleMb: 16087, piccoMb: 0, avvioS: 1765252000, uccisioniComandi: 0, uccisioniSistema: 0 };

const PID = 2 ** 22 + 31;
const SPEC = 'tests/segreti-uscite';

/** Una corsa finta con lo spec in corso scritto dal reporter vero e tre letture del campionatore. */
function corsaCampionata(root, usate, { fasePoi = null } = {}) {
  // Prima dell'ora vera: il reporter scrive gli spec in corso con l'orologio della macchina.
  let adesso = '2020-01-01T00:00:00.000Z';
  const c = apriCorsa(root, { sha: 'abcdef1234567890', proc: { pid: PID, on: () => {} }, memoria: () => lettura(5000), ora: () => adesso });
  c.fase('Spec delle aree toccate (91) — lotto 3/4, 23 spec');
  const prima = process.env.FILO_SPEC_IN_CORSO_FILE;
  process.env.FILO_SPEC_IN_CORSO_FILE = accanto(c.file, FILE_IN_CORSO);
  try {
    const r = new SpecVerdi();
    r.onBegin({}, { allTests: () => [] });
    r.onTestBegin({ location: { file: join(r.radice, `${SPEC}.spec.mjs`) } });
  } finally {
    if (prima === undefined) delete process.env.FILO_SPEC_IN_CORSO_FILE; else process.env.FILO_SPEC_IN_CORSO_FILE = prima;
  }
  if (fasePoi) { adesso = '2099-01-01T00:00:00.000Z'; c.fase(fasePoi); }
  usate.forEach((mb, i) => {
    assert.equal(passoDelCampione(c.file, { pid: PID, memoria: () => lettura(mb), albero: () => mb - 300, ora: () => `2026-12-09T03:2${i}:05.000Z`, ogniMs: 5000 }), true);
  });
  return c;
}

describe('il guasto dopo una ripartenza legge il campione su disco', () => {
  test('memoria vicina al tetto: il guasto lo dice in chiaro, col picco, l\'ultimo valore e lo spec di prima', () => {
    const root = repo();
    corsaCampionata(root, [6000, 12600, 12100]);
    const s = corsaInterrotta(root, { viva: () => false });
    assert.ok(s && s.campione, 'la corsa morta porta il suo campione');
    const g = guastoDellaCorsa(s, DOPO);
    assert.match(g, /^guasto: strumento finish-check: finish:check interrotto senza finire/);
    assert.match(g, /il contenitore è ripartito alle [\d:]+ UTC, dopo la partenza: i contatori della memoria ripartono da zero, e com'era prima lo dice il campione su disco/);
    assert.doesNotMatch(g, /non dicono se prima è stata la memoria/);
    assert.match(g, /campione su disco \(3 letture, uno ogni 5 s\): la memoria era VICINA AL TETTO \(oltre il 90%\) durante tests\/segreti-uscite: la causa probabile è la memoria della prova/);
    assert.match(g, /picco 12,3 GB su 13,4 GB alle 03:21:05 UTC durante tests\/segreti-uscite/);
    assert.match(g, /ultimo campione alle 03:22:05 UTC: 11,8 GB su 13,4 GB durante tests\/segreti-uscite/);
    assert.match(g, /finish:check e i suoi processi al massimo 12,0 GB alle 03:21:05 UTC/);
    assert.match(g, /picco del kernel per i comandi 12,5 GB, cache compresa/);
    assert.doesNotMatch(g, /["`$]/, 'la riga sta fra le virgolette di --guasto');
    assert.match(testoPerIlWorker(s, DOPO), /VICINA AL TETTO \(oltre il 90%\) durante tests\/segreti-uscite/);
  });

  test('memoria lontana dal tetto: il guasto dice che la memoria non spiega l\'interruzione', () => {
    const root = repo();
    corsaCampionata(root, [3000, 4200, 3900]);
    const g = guastoDellaCorsa(corsaInterrotta(root, { viva: () => false }), DOPO);
    assert.match(g, /la memoria è rimasta sotto il 90% del tetto fino all'ultimo campione: non spiega l'interruzione/);
    assert.doesNotMatch(g, /VICINA/);
    assert.match(g, /picco 4,1 GB su 13,4 GB alle 03:21:05 UTC durante tests\/segreti-uscite/);
  });

  test('senza campione il guasto resta quello di prima, senza inventare', () => {
    const root = repo();
    const c = corsaCampionata(root, [12600]);
    unlinkSync(accanto(c.file, FILE_CAMPIONE));
    const g = guastoDellaCorsa(corsaInterrotta(root, { viva: () => false }), DOPO);
    assert.match(g, /i contatori della memoria ripartono da zero e non dicono se prima è stata la memoria/);
    assert.doesNotMatch(g, /campione su disco|VICINA/);
  });

  test('il campione di un\'altra corsa non vale per questa', () => {
    const root = repo();
    const c = corsaCampionata(root, [12600]);
    const f = accanto(c.file, FILE_CAMPIONE);
    writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), inizio: '2026-12-08T01:00:00.000Z' }));
    assert.equal(corsaInterrotta(root, { viva: () => false }).campione, null);
  });

  test('gli spec scritti prima della fase di adesso non sono suoi: il campione dice la fase', () => {
    const root = repo();
    corsaCampionata(root, [12600], { fasePoi: 'prove importanti' });
    const g = guastoDellaCorsa(corsaInterrotta(root, { viva: () => false }), DOPO);
    assert.match(g, /VICINA AL TETTO \(oltre il 90%\) in fase prove importanti/);
    assert.doesNotMatch(g, /segreti-uscite/);
  });
});

describe('il campione', () => {
  test('tiene il picco più alto e l\'ultima lettura; una corsa nuova riparte da zero', () => {
    const base = { pid: 1, inizio: 'a', fase: 'f' };
    let c = null;
    for (const [i, mb] of [4000, 9000, 7000].entries()) c = aggiornaCampione(c, { ...base, ora: `t${i}`, memoria: lettura(mb), alberoMb: [100, 50, 300][i] });
    assert.equal(c.campioni, 3);
    assert.equal(c.picco.usataMb, 9000);
    assert.equal(c.picco.ora, 't1');
    assert.equal(c.ultimo.usataMb, 7000);
    assert.equal(c.piccoAlbero.alberoMb, 300);
    assert.equal(c.piccoComandiMb, 9200);
    const nuova = aggiornaCampione(c, { ...base, inizio: 'b', ora: 't9', memoria: lettura(1000) });
    assert.equal(nuova.campioni, 1);
    assert.equal(nuova.picco.usataMb, 1000);
  });

  test('una lettura senza numeri non diventa picco e si scrive come null, non NaN', () => {
    const c = aggiornaCampione(null, { pid: 1, inizio: 'a', ora: 't', memoria: {} });
    assert.equal(c.picco, null);
    assert.equal(c.ultimo.usataMb, null);
    assert.doesNotThrow(() => JSON.parse(JSON.stringify(c)));
  });

  test('una corsa che finisce mentre il campionatore legge la memoria non lascia un campione orfano (#3527)', () => {
    const root = repo();
    let esci = null;
    const c = apriCorsa(root, { proc: { pid: PID, on: (_e, f) => { esci = f; } }, memoria: () => lettura(5000) });
    const f = accanto(c.file, FILE_CAMPIONE);
    const passo = (memoria) => passoDelCampione(c.file, { pid: PID, memoria, albero: () => 100 });
    assert.equal(passo(() => lettura(5000)), true);
    assert.equal(existsSync(f), true);
    assert.equal(passo(() => { esci(); return lettura(5000); }), false, 'il campionatore sa che la corsa è finita');
    assert.equal(existsSync(f), false, 'il campione tolto dall\'uscita non rinasce');
  });

  test('se nel frattempo è partita un\'altra corsa, il campionatore di prima si ferma e toglie solo il suo (#3527)', () => {
    const root = repo();
    let esci = null;
    const c = apriCorsa(root, { proc: { pid: PID, on: (_e, f) => { esci = f; } }, memoria: () => lettura(5000), ora: () => '2026-12-09T03:20:00.000Z' });
    const f = accanto(c.file, FILE_CAMPIONE);
    const nuova = () => {
      esci();
      apriCorsa(root, { proc: { pid: PID + 1, on: () => {} }, memoria: () => lettura(5000), ora: () => '2026-12-09T04:00:00.000Z' });
      return lettura(5000);
    };
    assert.equal(passoDelCampione(c.file, { pid: PID, memoria: nuova, albero: () => 100 }), false);
    assert.equal(existsSync(f), false);
    assert.equal(passoDelCampione(c.file, { pid: PID + 1, memoria: () => lettura(5000), albero: () => 100 }), true);
    assert.equal(JSON.parse(readFileSync(f, 'utf8')).pid, PID + 1);
  });

  // Chi ha già aperto il segno ne finisce di leggere uno intero: a metà, il campionatore crederebbe finita la corsa.
  test('un cambio di fase non tronca il segno sotto chi lo legge', { skip: process.platform === 'win32' }, () => {
    const c = apriCorsa(repo(), { proc: { pid: PID, on: () => {} }, memoria: () => lettura(5000) });
    const fd = openSync(c.file, 'r');
    try {
      c.fase('prove importanti');
      assert.equal(JSON.parse(readFileSync(fd, 'utf8')).fase, 'avvio');
    } finally { closeSync(fd); }
    assert.equal(JSON.parse(readFileSync(c.file, 'utf8')).fase, 'prove importanti');
  });

  test('la memoria di finish:check somma sé e tutti i discendenti, nessun altro', () => {
    const stat = (pid, ppid) => `${pid} (node a) S ${ppid} 1 1 0`;
    const f = {
      '/proc/10/stat': stat(10, 1), '/proc/10/smaps_rollup': 'Rss: 900 kB\nPss: 102400 kB\nPss_Anon: 1 kB\n',
      '/proc/11/stat': stat(11, 10), '/proc/11/smaps_rollup': 'Pss: 204800 kB\n',
      '/proc/12/stat': stat(12, 11), '/proc/12/status': 'Name: x\nVmRSS:\t  307200 kB\n',
      '/proc/20/stat': stat(20, 1), '/proc/20/smaps_rollup': 'Pss: 999999 kB\n',
    };
    const leggi = (p) => (p in f ? f[p] : null);
    assert.equal(memoriaAlbero(10, { leggi, elenca: () => ['10', '11', '12', '20'] }), 600);
    assert.ok(Number.isNaN(memoriaAlbero(10, { leggi, elenca: () => null })), 'senza /proc: non letta');
  });

  test('il reporter scrive gli spec in corso e li toglie quando finiscono', () => {
    const root = repo();
    const file = join(root, 'in-corso.json');
    const prima = process.env.FILO_SPEC_IN_CORSO_FILE;
    process.env.FILO_SPEC_IN_CORSO_FILE = file;
    try {
      const r = new SpecVerdi();
      r.onBegin({}, { allTests: () => [] });
      const t = (n) => ({ id: n, location: { file: join(r.radice, `tests/${n}.spec.mjs`) } });
      r.onTestBegin(t('a'));
      r.onTestBegin(t('b'));
      assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).spec, ['tests/a', 'tests/b']);
      r.onTestEnd(t('a'), { status: 'passed' });
      assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).spec, ['tests/b']);
      r.onEnd();
      assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).spec, []);
    } finally {
      if (prima === undefined) delete process.env.FILO_SPEC_IN_CORSO_FILE; else process.env.FILO_SPEC_IN_CORSO_FILE = prima;
    }
  });

  test('il reporter e il campionatore cercano gli spec in corso nello stesso posto, anche in un worktree', () => {
    const root = repo();
    const g = (...a) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
    g('commit', '-q', '--allow-empty', '-m', 'primo');
    const altro = join(cartellaTemporanea('filo-campione-wt-'), 'wt');
    fatti.push(dirname(altro));
    g('worktree', 'add', '-q', altro, '-b', 'claude/altro');
    for (const r of [root, altro]) {
      const verdi = resolve(r, execFileSync('git', ['rev-parse', '--git-path', 'filo-spec-verdi.json'], { cwd: r, encoding: 'utf8' }).trim());
      assert.equal(accanto(verdi, FILE_IN_CORSO), accanto(fileCorsa(r), FILE_IN_CORSO));
    }
    const finish = readFileSync(join(REPO, 'scripts', 'finish-local.mjs'), 'utf8');
    assert.match(finish, /FILO_SPEC_IN_CORSO_FILE: accanto\(memoria\.file, FILE_IN_CORSO\)/);
    assert.match(finish, /corsa\.fase\('prove importanti'\)/);
  });
});

describe('il campionatore vero', { skip: !Number.isFinite(letturaMemoria().usataMb) && 'la memoria dei comandi qui non si legge' }, () => {
  const attendi = async (cond) => {
    const fine = Date.now() + TETTO_ATTESA_MS;
    while (Date.now() < fine) {
      const v = cond();
      if (v) return v;
      await new Promise((ok) => setTimeout(ok, 50));
    }
    return cond();
  };
  const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
  const lancia = (root, dopo) => {
    const modulo = pathToFileURL(join(REPO, 'scripts', 'lib', 'corsa-controlli.mjs')).href;
    return figlioDiProva(['--input-type=module', '-e',
      `import { spawnSync } from 'node:child_process'; const { apriCorsa } = await import(${JSON.stringify(modulo)}); const c = apriCorsa(${JSON.stringify(root)}, { sha: 'abcdef1234567890', ogniMs: 100 }); c.fase('lotto 1/1'); ${dopo}`,
      'finish-local',
    ], { stdio: 'ignore' });
  };
  const campione = (root) => { try { return JSON.parse(readFileSync(accanto(fileCorsa(root), FILE_CAMPIONE), 'utf8')); } catch (_) { return null; } };

  test('scrive mentre la corsa è ferma in una prova sincrona; ucciso il padre il campione resta e il campionatore muore', { skip: process.platform === 'win32' }, async () => {
    const root = repo();
    // spawnSync come i lotti veri: il processo della corsa non fa girare niente finché la prova non finisce.
    const c = lancia(root, "spawnSync('sleep', ['60']);");
    const visto = await attendi(() => { const k = campione(root); return k && k.campioni >= 4 && k.campionatore ? k : null; });
    assert.ok(visto, 'il campione cresce durante la prova sincrona');
    assert.ok(Number.isFinite(visto.ultimo.usataMb) && Number.isFinite(visto.piccoAlbero.alberoMb), JSON.stringify(visto));
    assert.equal(visto.ultimo.fase, 'lotto 1/1');
    const morto = new Promise((ok) => c.once('exit', ok));
    c.kill('SIGKILL');
    await morto;
    assert.ok(await attendi(() => !vivo(visto.campionatore)), 'il campionatore muore con la corsa');
    const s = corsaInterrotta(root);
    assert.ok(s && s.campione && s.campione.campioni >= 4);
    assert.match(guastoDellaCorsa(s, letturaMemoria()), /Prima, campione su disco \(\d+ letture, uno ogni 1 s\): .*ultimo campione alle [\d:]+ UTC: \d+,\d GB/);
  });

  test('a fine corsa il campione si toglie col segno, e il campionatore se ne va', async () => {
    const root = repo();
    const via = join(root, 'via');
    const c = lancia(root, `const { existsSync } = await import('node:fs'); setInterval(() => { if (existsSync(${JSON.stringify(via)})) process.exit(0); }, 20);`);
    const uscita = new Promise((ok) => c.once('exit', (codice) => ok(codice)));
    const visto = await attendi(() => { const k = campione(root); return k && k.campioni >= 2 && k.campionatore ? k : null; });
    assert.ok(visto, 'il campionatore scrive');
    writeFileSync(via, '');
    assert.equal(await uscita, 0);
    assert.equal(existsSync(fileCorsa(root)), false);
    // Morto il campionatore nessuno scrive più: il giudizio non dipende da quanto ci mette la macchina.
    assert.ok(await attendi(() => !vivo(visto.campionatore)), 'il campionatore se ne va');
    assert.equal(existsSync(accanto(fileCorsa(root), FILE_CAMPIONE)), false, 'nessun campione resta dopo un\'uscita normale');
  });
});
