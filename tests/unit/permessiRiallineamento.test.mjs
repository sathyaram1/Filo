// In cloud le routine girano in modalità auto e il classificatore dei permessi ferma rebase e merge (#1454): il repo
// ammette fetch, rebase e merge da .claude/settings.json (l'unico file di impostazioni che il cloud legge), mai il push,
// e i ruoli scrivono quei comandi nudi, perché un comando composto, con cd o -C, nessuna regola lo copre.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { regoleGit } from '../../scripts/lib/orchestratore-cieco.mjs';

const RADICE = resolve(import.meta.dirname, '..', '..');
const FILE = join(RADICE, '.claude', 'settings.json');
const RUOLI = join(RADICE, 'routines', 'roles');
const REGOLE = ['Bash(git fetch:*)', 'Bash(git rebase:*)', 'Bash(git merge:*)'];

const allowDi = (percorso) => ((JSON.parse(readFileSync(percorso, 'utf8')).permissions || {}).allow || []);

test('.claude/settings.json ammette fetch, rebase e merge, nessuna regola tocca il push e il file è versionato (#1454)', () => {
  const allow = allowDi(FILE);
  for (const r of REGOLE) assert.ok(allow.includes(r), `manca ${r}`);
  for (const r of allow) {
    assert.match(r, /^Bash\(git (fetch|rebase|merge):\*\)$/, `${r}: in questo file stanno solo le tre regole del riallineamento`);
  }
  for (const r of [...allow, ...allowDi(join(RADICE, '.claude', 'settings.local.json'))]) {
    assert.doesNotMatch(r, /push|--force|reset|clean/, `${r}: il push forzato resta al gancio di salvataggio`);
  }
  // Un file ignorato non arriva nel clone del cloud: check-ignore esce 1 quando il file NON è ignorato.
  let stato = 0;
  try { execFileSync('git', ['check-ignore', '-q', '.claude/settings.json'], { cwd: RADICE, stdio: 'pipe' }); } catch (e) { stato = e.status; }
  assert.equal(stato, 1, '.gitignore esclude il file');
  const tracciati = execFileSync('git', ['ls-files', '.claude/settings.json'], { cwd: RADICE, encoding: 'utf8' }).trim();
  assert.equal(tracciati, '.claude/settings.json', 'il file non è tracciato da git');
});

// I comandi di un ruolo: le righe dei blocchi di codice e gli inserti fra apici inversi, anche spezzati da un ritorno a
// riga. Un comando ha almeno tre parole: `git pull` o `git -C` nominati da soli sono forme vietate, non comandi.
function comandiDi(testo) {
  const trovati = [];
  const fuori = testo.replace(/```[^\n]*\n([\s\S]*?)```/g, (_, corpo) => { trovati.push(...corpo.split('\n')); return ' '; });
  trovati.push(...[...fuori.matchAll(/`([^`]+)`/g)].map((m) => m[1]));
  return trovati.map((c) => c.replace(/\s+/g, ' ').trim()).filter((c) => c.split(' ').length >= 3);
}
const RIALLINEA = /\bgit\s+(fetch|rebase|pull)\b/;
const NUDI = ['git fetch origin main', 'git rebase origin/main', 'git rebase --continue', 'git rebase --abort'];

test('nei ruoli ogni fetch o rebase è un comando nudo coperto da una regola: niente &&, cd, -C né git pull', () => {
  const file = readdirSync(RUOLI).filter((n) => n.endsWith('.md')).sort();
  const visti = new Set();
  for (const f of file) {
    for (const c of comandiDi(readFileSync(join(RUOLI, f), 'utf8')).filter((c) => RIALLINEA.test(c))) {
      assert.ok(NUDI.includes(c), `${f}: «${c}» non è uno dei comandi nudi che le regole coprono`);
      visti.add(c);
    }
  }
  for (const c of ['git fetch origin main', 'git rebase origin/main', 'git rebase --continue']) assert.ok(visti.has(c), `nessun ruolo scrive «${c}»`);
  const tutto = file.map((f) => readFileSync(join(RUOLI, f), 'utf8')).join('\n').replace(/\s+/g, ' ');
  assert.doesNotMatch(tutto, /git fetch origin main && git rebase/, 'il comando composto di prima non torna');
  assert.doesNotMatch(tutto, /git pull --rebase/, 'il pull con rebase nessuna regola lo copre');
});

// #1647, D-359: un `git -C` che scrive è coperto da una regola del preflight o lo fa uno strumento (lib/porta-commit.mjs).
// Una regola nuova allargherebbe i permessi. Chi legge soltanto non viene fermato.
const CHE_LEGGONO = ['rev-parse', 'show', 'stash list', 'log', 'diff', 'status', 'ls-files'];
const CLONE = '/root/filo-security';
const allowDelPreflight = [...allowDi(FILE), ...regoleGit(CLONE)];
const copre = (regola, c) => { const p = regola.replace(/^Bash\((.*):\*\)$/, '$1'); return c === p || c.startsWith(`${p} `); };
const ammesso = (c) => allowDelPreflight.some((r) => copre(r, c))
  || CHE_LEGGONO.some((v) => c.replace(/^git -C ("[^"]*"|\S+) /, '').startsWith(v));

test('#1647: ogni `git -C` scritto in un ruolo o in un messaggio degli strumenti è coperto da una regola o legge soltanto', () => {
  const ruoli = readdirSync(RUOLI).filter((n) => n.endsWith('.md')).map((n) => [n, readFileSync(join(RUOLI, n), 'utf8')]);
  const script = readdirSync(join(RADICE, 'scripts'), { recursive: true }).map((n) => String(n).split('\\').join('/'))
    .filter((n) => n.endsWith('.mjs') && n !== 'lib/orchestratore-cieco.mjs') // dove le regole si scrivono
    .map((n) => [n, readFileSync(join(RADICE, 'scripts', n), 'utf8').split('\n').filter((r) => !/^\s*(\/\/|\*|\/\*)/.test(r)).join('\n')]);
  const trovati = [...ruoli, ...script].flatMap(([nome, t]) => [...t.replace(/\\`/g, '`').matchAll(/git -C (?:"[^"\n]*"|\S+) [^`\n)]+/g)]
    .map((m) => [nome, m[0].replace(/^git -C ("[^"]*"|\S+)/, `git -C "${CLONE}"`)]));
  assert.ok(trovati.some(([n, c]) => n === '_lavoro-server.md' && c.includes(' merge origin/main')), 'il merge nel clone è fra quelli guardati');
  assert.ok(trovati.some(([n]) => n.endsWith('.mjs')), 'anche i messaggi degli strumenti');
  assert.deepEqual(trovati.filter(([, c]) => !ammesso(c)), []);
  for (const v of ['checkout -b x origin/main', 'cherry-pick abc', 'commit -m x', 'push origin x', 'reset --hard']) assert.ok(!ammesso(`git -C "${CLONE}" ${v}`), v);
});

test('#1647: nessun ruolo e nessun messaggio fa scrivere un cherry-pick a mano: lo fa porta-commit, e porta-ramo nel clone', () => {
  for (const f of readdirSync(RUOLI).filter((n) => n.endsWith('.md'))) {
    for (const c of comandiDi(readFileSync(join(RUOLI, f), 'utf8'))) assert.doesNotMatch(c, /\bgit\b.*\bcherry-pick\b/, `${f}: «${c}»`);
  }
  for (const f of ['routine-channel.mjs', 'lib/branch-integrity.mjs']) {
    assert.doesNotMatch(readFileSync(join(RADICE, 'scripts', f), 'utf8'), /git (-C [^`]*)?cherry-pick/, f);
  }
  const server = readFileSync(join(RUOLI, '_lavoro-server.md'), 'utf8');
  assert.ok(server.includes('node "<CANALE>" porta-ramo "<CLONE>" <ripartenza.ramo>'));
  assert.ok(server.includes('node "<CANALE>" punta-nuova "<CLONE>"'));
  // Il divieto di rifare un comando negato resta, e l'eccezione dell'owner sta scritta accanto (#1736).
  const contratto = readFileSync(join(RUOLI, '_contratto-worker.md'), 'utf8').replace(/\s+/g, ' ');
  assert.match(contratto, /nega non si riprova in un'altra forma:.*L'eccezione è scritta qui, e l'ha scelta l'owner \(D-359\):.*`porta-commit`.*`porta-ramo` e `punta-nuova`/);
  assert.deepEqual(regoleGit(CLONE).filter((r) => !/ (fetch|rebase|merge):/.test(r)), [], 'nessun permesso in più nelle impostazioni utente');
});
