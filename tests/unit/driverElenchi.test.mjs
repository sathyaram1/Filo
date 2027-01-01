// Nel rebase (e nella fusione) un conflitto fra due aggiunte nello stesso punto di un elenco condiviso si risolve da sé
// (#3036); la stessa riga cambiata dai due lati resta ai marcatori, per chi riallinea.

import '../helpers/senzaSessione.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { COMANDO, NOME, SCRIPT, ensureDriverElenchi } from '../../scripts/lib/driver-elenchi.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
createRequire(import.meta.url)(join(REPO, 'src/shared/elenchiFusione.js'));
const E = globalThis.SN_ELENCHI_FUSIONE;
const MSG = 'src/shared/messages.js';
const fatte = [];
after(() => { for (const d of fatte) togliCartella(d); });

const messaggi = (righe) => `(function (global) {\n  const MSG = {\n${righe.map((r) => `    ${r},\n`).join('')}  };\n  global.SN_MSG = MSG;\n})(globalThis);\n`;

function git(cwd, args, { ok = true } = {}) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (ok && r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr || r.stdout}`);
  return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}
function scrivi(dir, rel, testo) {
  mkdirSync(dirname(join(dir, rel)), { recursive: true });
  writeFileSync(join(dir, rel), testo, 'utf8');
}
const committa = (dir, msg) => { git(dir, ['add', '-A']); git(dir, ['commit', '-qm', msg]); };
const leggi = (dir) => readFileSync(join(dir, MSG), 'utf8');
const inConflitto = (dir) => git(dir, ['diff', '--name-only', '--diff-filter=U']).out.split('\n').filter(Boolean).sort();

function scena({ driver = true } = {}) {
  const casa = cartellaTemporanea('driver-elenchi-');
  fatte.push(casa);
  const origin = join(casa, 'origin.git');
  const work = join(casa, 'work');
  const altro = join(casa, 'altro');
  mkdirSync(origin);
  mkdirSync(work);
  git(origin, ['init', '--bare', '-q', '--initial-branch=main']);
  git(work, ['init', '-q', '--initial-branch=main']);
  git(work, ['config', 'user.email', 'prova@filo.invalid']);
  git(work, ['config', 'user.name', 'prova']);
  git(work, ['remote', 'add', 'origin', origin]);
  copyFileSync(join(REPO, '.gitattributes'), join(work, '.gitattributes'));
  for (const f of [SCRIPT, 'scripts/lib/driver-elenchi.mjs', 'scripts/lib/driver-novita.mjs', 'src/shared/elenchiFusione.js', 'src/shared/novitaFusione.js']) {
    scrivi(work, f, readFileSync(join(REPO, f), 'utf8'));
  }
  scrivi(work, MSG, messaggi(["A: 'a'", "Z: 'z'"]));
  committa(work, 'inizio');
  git(work, ['push', '-q', 'origin', 'main']);
  if (driver) assert.deepEqual(ensureDriverElenchi(work), { ok: true, cambiato: true });
  git(origin, ['clone', '-q', origin, altro]);
  git(altro, ['config', 'user.email', 'altro@filo.invalid']);
  git(altro, ['config', 'user.name', 'altro']);
  const suMain = (righe) => { git(altro, ['pull', '-q', '--ff-only']); scrivi(altro, MSG, messaggi(righe)); committa(altro, 'fusione di un altro ramo'); git(altro, ['push', '-q', 'origin', 'main']); };
  return { work, suMain };
}

test('il caso della segnalazione: due rami aggiungono un messaggio nello stesso punto, il rebase tiene tutti e due', () => {
  const s = scena();
  git(s.work, ['checkout', '-qb', 'worker/secondo']);
  scrivi(s.work, MSG, messaggi(["A: 'a'", "DEL_RAMO: 'del_ramo'", "Z: 'z'"]));
  committa(s.work, 'il lavoro del secondo');
  s.suMain(["A: 'a'", "DI_MAIN: 'di_main'", "Z: 'z'"]);
  git(s.work, ['fetch', '-q', 'origin', 'main']);
  const r = git(s.work, ['rebase', 'origin/main'], { ok: false });
  assert.equal(r.status, 0, r.out);
  assert.equal(leggi(s.work), messaggi(["A: 'a'", "DI_MAIN: 'di_main'", "DEL_RAMO: 'del_ramo'", "Z: 'z'"]));
  assert.equal(git(s.work, ['status', '--porcelain']).out, '');
});

test('lo stesso nella fusione di main dentro il ramo: le righe del ramo prima, quelle di main dopo', () => {
  const s = scena();
  git(s.work, ['checkout', '-qb', 'worker/secondo']);
  scrivi(s.work, MSG, messaggi(["A: 'a'", "DEL_RAMO: 'del_ramo'", "Z: 'z'"]));
  committa(s.work, 'il lavoro del secondo');
  s.suMain(["A: 'a'", "DI_MAIN: 'di_main'", "Z: 'z'"]);
  git(s.work, ['fetch', '-q', 'origin', 'main']);
  const r = git(s.work, ['merge', '--no-edit', 'origin/main'], { ok: false });
  assert.equal(r.status, 0, r.out);
  assert.equal(leggi(s.work), messaggi(["A: 'a'", "DEL_RAMO: 'del_ramo'", "DI_MAIN: 'di_main'", "Z: 'z'"]));
});

test('la stessa riga cambiata dai due lati: il rebase si ferma coi marcatori, come oggi', () => {
  const s = scena();
  git(s.work, ['checkout', '-qb', 'worker/secondo']);
  scrivi(s.work, MSG, messaggi(["A: 'del_ramo'", "Z: 'z'"]));
  committa(s.work, 'il lavoro del secondo');
  s.suMain(["A: 'di_main'", "Z: 'z'"]);
  git(s.work, ['fetch', '-q', 'origin', 'main']);
  const r = git(s.work, ['rebase', 'origin/main'], { ok: false });
  assert.notEqual(r.status, 0);
  assert.deepEqual(inConflitto(s.work), [MSG]);
  const testo = leggi(s.work);
  assert.match(testo, /^<{7} /m);
  assert.match(testo, /'del_ramo'/);
  assert.match(testo, /'di_main'/);
  git(s.work, ['rebase', '--abort']);
});

test('la stessa chiave aggiunta dai due lati: resta un conflitto', () => {
  const s = scena();
  git(s.work, ['checkout', '-qb', 'worker/secondo']);
  scrivi(s.work, MSG, messaggi(["A: 'a'", "NUOVO: 'uno'", "Z: 'z'"]));
  committa(s.work, 'il lavoro del secondo');
  s.suMain(["A: 'a'", "NUOVO: 'due'", "Z: 'z'"]);
  git(s.work, ['fetch', '-q', 'origin', 'main']);
  assert.notEqual(git(s.work, ['rebase', 'origin/main'], { ok: false }).status, 0);
  assert.deepEqual(inConflitto(s.work), [MSG]);
  git(s.work, ['rebase', '--abort']);
});

test('una fusione pulita resta quella di git', () => {
  const s = scena();
  git(s.work, ['checkout', '-qb', 'worker/secondo']);
  scrivi(s.work, MSG, messaggi(["A: 'a'", "Z: 'z'", "DEL_RAMO: 'del_ramo'"]));
  committa(s.work, 'il lavoro del secondo');
  s.suMain(["PRIMA: 'prima'", "A: 'a'", "Z: 'z'"]);
  git(s.work, ['fetch', '-q', 'origin', 'main']);
  assert.equal(git(s.work, ['rebase', 'origin/main'], { ok: false }).status, 0);
  assert.equal(leggi(s.work), messaggi(["PRIMA: 'prima'", "A: 'a'", "Z: 'z'", "DEL_RAMO: 'del_ramo'"]));
});

test('senza il driver nella config il conflitto resta: è il driver che lo risolve', () => {
  const s = scena({ driver: false });
  git(s.work, ['checkout', '-qb', 'worker/secondo']);
  scrivi(s.work, MSG, messaggi(["A: 'a'", "DEL_RAMO: 'del_ramo'", "Z: 'z'"]));
  committa(s.work, 'il lavoro del secondo');
  s.suMain(["A: 'a'", "DI_MAIN: 'di_main'", "Z: 'z'"]);
  git(s.work, ['fetch', '-q', 'origin', 'main']);
  assert.notEqual(git(s.work, ['rebase', 'origin/main'], { ok: false }).status, 0);
  git(s.work, ['rebase', '--abort']);
});

test('la config: idempotente, e il comando è quello del modulo', () => {
  const s = scena();
  assert.deepEqual(ensureDriverElenchi(s.work), { ok: true, cambiato: false });
  assert.equal(git(s.work, ['config', '--get', `merge.${NOME}.driver`]).out.trim(), COMANDO);
});

test('il repo dichiara il driver sugli elenchi della regola tranne le parti dei messaggi, e lo imposta solo il passo unico della copia', () => {
  const attributi = readFileSync(join(REPO, '.gitattributes'), 'utf8');
  const dichiarati = [...attributi.matchAll(new RegExp(`^(\\S+) merge=${NOME}$`, 'gm'))].map((m) => m[1]);
  assert.deepEqual(dichiarati.sort(), E.FILE.filter((f) => !f.startsWith('src/shared/messages/')).sort());
  assert.match(readFileSync(join(REPO, 'scripts/lib/prepara-copia.mjs'), 'utf8'), /ensureDriverElenchi\(root\)/);
  const visti = [];
  const giro = (dir) => {
    for (const e of readdirSync(join(REPO, dir), { withFileTypes: true })) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) { if (e.name !== 'node_modules') giro(p); continue; }
      if (!/\.(mjs|js|cjs|sh)$/.test(e.name) || ['scripts/lib/prepara-copia.mjs', 'scripts/lib/driver-elenchi.mjs'].includes(p)) continue;
      if (/\bensureDriverElenchi\b/.test(readFileSync(join(REPO, p), 'utf8'))) visti.push(p);
    }
  };
  for (const d of ['scripts', '.claude/hooks', 'routines']) giro(d);
  assert.deepEqual(visti, []);
});
