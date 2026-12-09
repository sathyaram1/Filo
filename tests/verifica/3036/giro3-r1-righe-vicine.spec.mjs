// Verifica #3036 giro 3: sugli elenchi condivisi resta un conflitto solo quando due lavori cambiano la stessa riga
// (SPEC-FILA § 5.1). Righe diverse e vicine, o un'aggiunta accanto a una riga ritoccata dall'altro, si uniscono.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
createRequire(import.meta.url)(join(REPO, 'src/shared/elenchiFusione.js'));
const E = globalThis.SN_ELENCHI_FUSIONE;

const voce = (id, desc, invoke) => ['    {', `      id: '${id}', title: '${id}', category: 'navigation',`, `      desc: '${desc}',`, `      invoke: '${invoke}',`, '    },'];
const capacita = (...voci) => ['  const CAPABILITIES = [', ...voci.flat(), '  ];', ''].join('\n');

test('r1 due lavori ritoccano campi diversi della stessa capacità (descrizione e modo d’uso): si uniscono', () => {
  const base = capacita(voce('zoom', 'Ingrandisce', 'Ctrl +'), voce('altro', 'Altro', 'Clic'));
  const main = capacita(voce('zoom', 'Ingrandisce la pagina intera', 'Ctrl +'), voce('altro', 'Altro', 'Clic'));
  const ramo = capacita(voce('zoom', 'Ingrandisce', 'Ctrl + oppure la rotella'), voce('altro', 'Altro', 'Clic'));
  const u = E.uniscaElenco({ file: 'src/shared/capabilities.js', base, main, ramo });
  expect(u.ok, u.motivo).toBe(true);
  expect(u.src).toBe(capacita(voce('zoom', 'Ingrandisce la pagina intera', 'Ctrl + oppure la rotella'), voce('altro', 'Altro', 'Clic')));
});

test('r1 un lavoro ritocca un’impostazione, l’altro ne aggiunge una subito sotto: si tengono tutte e due', () => {
  const righe = (...r) => ['  const DEFAULTS = {', ...r, '    ultima: 1,', '  };', ''].join('\n');
  const base = righe('    tabPreview: { enabled: true },');
  const main = righe('    tabPreview: { enabled: true, ritardoMs: 200 },');
  const ramo = righe('    tabPreview: { enabled: true },', "    ctrlTab: { modo: 'recenti' },");
  const u = E.uniscaElenco({ file: 'src/shared/constants.js', base, main, ramo });
  expect(u.ok, u.motivo).toBe(true);
  expect(u.src).toBe(righe('    tabPreview: { enabled: true, ritardoMs: 200 },', "    ctrlTab: { modo: 'recenti' },"));
});

test('r1 nel rebase, un ramo che aggiunge un messaggio e poi lo ritocca (due salvataggi) non si ferma se main ne ha aggiunto un altro lì', () => {
  const casa = cartellaTemporanea('verifica-3036-');
  try {
    const git = (args) => spawnSync('git', args, { cwd: casa, encoding: 'utf8' });
    const scrivi = (rel, t) => { mkdirSync(dirname(join(casa, rel)), { recursive: true }); writeFileSync(join(casa, rel), t, 'utf8'); };
    const MSG = 'src/shared/messages.js';
    const messaggi = (...r) => `(function (global) {\n  const MSG = {\n${r.map((x) => `    ${x},\n`).join('')}  };\n  global.SN_MSG = MSG;\n})(globalThis);\n`;
    git(['init', '-q', '--initial-branch=main']);
    git(['config', 'user.email', 'prova@filo.invalid']);
    git(['config', 'user.name', 'prova']);
    for (const f of ['.gitattributes', 'scripts/elenchi-driver.mjs', 'scripts/lib/driver-elenchi.mjs', 'scripts/lib/driver-novita.mjs', 'src/shared/elenchiFusione.js', 'src/shared/novitaFusione.js']) {
      scrivi(f, readFileSync(join(REPO, f), 'utf8'));
    }
    scrivi(MSG, messaggi("A: 'a'", "Z: 'z'"));
    git(['add', '-A']); git(['commit', '-qm', 'inizio']);
    const { NOME, COMANDO } = { NOME: 'elenchi', COMANDO: null };
    void COMANDO;
    const preparata = spawnSync(process.execPath, ['--input-type=module', '-e', `import('${join(REPO, 'scripts/lib/driver-elenchi.mjs').replace(/\\/g, '/')}').then((m) => m.ensureDriverElenchi(process.cwd()))`], { cwd: casa, encoding: 'utf8' });
    expect(preparata.status, preparata.stderr).toBe(0);
    expect(git(['config', '--get', `merge.${NOME}.driver`]).stdout).toContain('elenchi-driver');
    git(['checkout', '-qb', 'ramo']);
    scrivi(MSG, messaggi("A: 'a'", "DEL_RAMO: 'del_ramo'", "Z: 'z'"));
    git(['commit', '-qam', 'salvataggio 1: il messaggio']);
    scrivi(MSG, messaggi("A: 'a'", "DEL_RAMO: 'del_ramo_v2'", "Z: 'z'"));
    git(['commit', '-qam', 'salvataggio 2: il messaggio ritoccato']);
    git(['checkout', '-q', 'main']);
    scrivi(MSG, messaggi("A: 'a'", "DI_MAIN: 'di_main'", "Z: 'z'"));
    git(['commit', '-qam', 'un altro lavoro fuso']);
    git(['checkout', '-q', 'ramo']);
    const r = git(['rebase', 'main']);
    const dopo = readFileSync(join(casa, MSG), 'utf8');
    if (r.status !== 0) git(['rebase', '--abort']);
    expect(r.status, `${r.stdout}${r.stderr}\n${dopo}`).toBe(0);
    expect(dopo).toBe(messaggi("A: 'a'", "DI_MAIN: 'di_main'", "DEL_RAMO: 'del_ramo_v2'", "Z: 'z'"));
  } finally {
    togliCartella(casa);
  }
});
