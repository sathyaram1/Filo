// Il gancio che ricorda Read a chi guarda un file dalla shell (#3054): un Edit su un file visto solo con sed, grep o cat
// Claude Code lo rifiuta, e il rifiuto costa un turno. Qui il gancio gira come lo lancia Claude Code.
import '../helpers/senzaSessione.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { avviso, fileVisti, MAX_FILE_NEL_MESSAGGIO, segmenti } from '../../scripts/lib/letture-shell.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const cartelle = [];
after(() => { for (const d of cartelle.splice(0)) togliCartella(d); });
const temporanea = (p) => { const d = realpathSync(cartellaTemporanea(p)); cartelle.push(d); return d; };
const avanti = (p) => p.split('\\').join('/');

// Un progetto finto, con uno spazio nel nome come la macchina dell'owner, e una cartella temporanea sua per i registri.
function scena() {
  const progetto = join(temporanea('letture shell '), 'repo uno');
  mkdirSync(join(progetto, 'src', 'shared'), { recursive: true });
  mkdirSync(join(progetto, 'node_modules', 'x'), { recursive: true });
  for (const f of ['src/a.js', 'src/shared/patchNotes.js', 'src/b c.js', 'node_modules/x/i.js', 'prove.log']) writeFileSync(join(progetto, f), 'riga\n'.repeat(50));
  return { progetto, tmp: temporanea('letture-shell-registri-') };
}
function lancia({ tmp }, input) {
  const env = { ...process.env, CLAUDE_PROJECT_DIR: ROOT, TMPDIR: tmp, TEMP: tmp, TMP: tmp };
  const r = spawnSync('bash', [join(ROOT, '.claude', 'hooks', 'letture-shell.sh')], { cwd: ROOT, env, input: JSON.stringify(input), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.additionalContext : '';
}
const bash = (command, extra = {}) => ({ session_id: 's1', hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command }, cwd: ROOT, tool_response: { stdout: '' }, ...extra });
const read = (file, extra = {}) => ({ session_id: 's1', hook_event_name: 'PostToolUse', tool_name: 'Read', tool_input: { file_path: file, offset: 1, limit: 5 }, cwd: ROOT, tool_response: {}, ...extra });

test('un file visto con sed dalla shell: il gancio dice di leggerlo con Read, con l\'intervallo che sed mostrava', () => {
  const s = scena();
  const testo = lancia(s, bash(`cd "${s.progetto}" && sed -n '120,180p' src/a.js`));
  assert.match(testo, /Edit e Write non conta come lettura/);
  assert.ok(testo.includes(`${avanti(s.progetto)}/src/a.js (Read: offset 120, limit 61)`), testo);
});

test('una volta per file: lo stesso file rivisto dalla shell non ripete l\'avviso, un altro sì', () => {
  const s = scena();
  assert.ok(lancia(s, bash(`cd "${s.progetto}" && grep -n riga src/a.js`)));
  assert.equal(lancia(s, bash(`cd "${s.progetto}" && cat src/a.js | head -3`)), '');
  assert.match(lancia(s, bash(`cd "${s.progetto}" && head -40 src/shared/patchNotes.js`)), /patchNotes\.js \(Read: offset 1, limit 40\)/);
});

test('un file già letto con Read, o scritto, non ha niente da ricordare', () => {
  const s = scena();
  assert.equal(lancia(s, read(join(s.progetto, 'src', 'a.js'))), '');
  assert.equal(lancia(s, { ...read(join(s.progetto, 'src', 'b c.js')), tool_name: 'Write' }), '');
  assert.equal(lancia(s, bash(`cd "${s.progetto}" && sed -n '1,9p' src/a.js && grep -n riga "src/b c.js"`)), '');
});

test('la lettura di un sotto-agente non vale per chi l\'ha lanciato: ogni agente ha il suo registro', () => {
  const s = scena();
  assert.equal(lancia(s, read(join(s.progetto, 'src', 'a.js'), { agent_id: 'lettore-1' })), '');
  assert.match(lancia(s, bash(`cd "${s.progetto}" && sed -n '3,4p' src/a.js`, { agent_id: 'worker-1' })), /src\/a\.js \(Read: offset 3, limit 2\)/);
  assert.equal(lancia(s, bash(`cd "${s.progetto}" && sed -n '3,4p' src/a.js`, { agent_id: 'lettore-1' })), '');
});

test('i comandi che non mostrano un file, o mostrano un registro, tacciono', () => {
  const s = scena();
  for (const c of [
    `cd "${s.progetto}" && node src/a.js`,
    `cd "${s.progetto}" && npx playwright test src/a.js`,
    `cd "${s.progetto}" && tail -20 prove.log`,
    `cd "${s.progetto}" && cat node_modules/x/i.js`,
    `cd "${s.progetto}" && sed -i 's/a/b/' src/a.js`,
    `cd "${s.progetto}" && grep -rn riga src/`,
    `cd "${s.progetto}" && git status`,
  ]) assert.equal(lancia(s, bash(c)), '', c);
});

test('fileVisti: apici, cd, pipe, redirezioni, git show e PowerShell', () => {
  const s = scena();
  const p = avanti(s.progetto);
  const visti = (c, cwd = ROOT) => fileVisti(c, cwd).map((v) => v.file.slice(p.length + 1));
  assert.deepEqual(visti(`cd "${s.progetto}/src" && grep -n 'a;b|c' "b c.js" 2>&1 | head -5`), ['src/b c.js']);
  assert.deepEqual(visti('git show origin/main:src/a.js', s.progetto), ['src/a.js']);
  assert.deepEqual(visti(`git -C "${s.progetto}" diff -- src/a.js`), ['src/a.js']);
  assert.deepEqual(fileVisti('Get-Content src/a.js | Select-Object -First 5', s.progetto, { powershell: true }).map((v) => v.file.slice(p.length + 1)), ['src/a.js']);
  assert.deepEqual(segmenti('Get-Content src\\a.js', { powershell: true }), [['Get-Content', 'src\\a.js']], 'in PowerShell la barra rovescia resta nel percorso');
  assert.deepEqual(segmenti('cd "C:\\Users\\agenti AI\\r" && grep "a\\"b" x'), [['cd', 'C:\\Users\\agenti AI\\r'], ['grep', 'a"b', 'x']], 'fra doppi apici bash tiene la barra rovescia di un percorso di Windows');
  assert.deepEqual(visti('timeout 5 cat src/a.js; FOO=1 nl src/shared/patchNotes.js', s.progetto), ['src/a.js', 'src/shared/patchNotes.js']);
});

test('un gancio che non capisce lo stdin esce 0 in silenzio; senza sessione avvisa lo stesso, senza registro', () => {
  const s = scena();
  const env = { ...process.env, CLAUDE_PROJECT_DIR: ROOT, TMPDIR: s.tmp };
  const rotto = spawnSync('bash', [join(ROOT, '.claude', 'hooks', 'letture-shell.sh')], { cwd: ROOT, env, input: '{"tool_name":"Bash", rotto', encoding: 'utf8' });
  assert.equal(rotto.status, 0);
  assert.equal(rotto.stdout, '');
  const senza = bash(`cd "${s.progetto}" && cat src/a.js`);
  delete senza.session_id;
  assert.match(lancia(s, senza), /src\/a\.js/);
  assert.match(lancia(s, senza), /src\/a\.js/, 'senza registro non sa di aver già avvisato');
});

test('molti file in un comando: l\'avviso li conta tutti, anche quelli che non elenca', () => {
  const visti = Array.from({ length: MAX_FILE_NEL_MESSAGGIO + 3 }, (_, i) => ({ file: `/r/f${i}.js`, intervallo: null }));
  const testo = avviso(visti);
  assert.equal(testo.split('\n').filter((r) => r.startsWith('/r/')).length, MAX_FILE_NEL_MESSAGGIO);
  assert.match(testo, /e altri 3 file/);
});

test('cablaggio: il gancio gira dopo la shell e dopo Read, Edit e Write', () => {
  const s = JSON.parse(readFileSync(join(ROOT, '.claude', 'settings.local.json'), 'utf8'));
  const gruppo = (s.hooks.PostToolUse || []).find((g) => g.hooks.some((h) => h.command.includes('.claude/hooks/letture-shell.sh')));
  assert.ok(gruppo, 'il gancio sta fra i PostToolUse del progetto');
  const nomi = gruppo.matcher.split('|');
  for (const n of ['Bash', 'PowerShell', 'Read', 'Edit', 'Write']) assert.ok(nomi.includes(n), n);
});
