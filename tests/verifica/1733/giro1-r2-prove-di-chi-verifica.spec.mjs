// Verifica #1733, giro 1, rilievo 2: a verifica in corso chi verifica committa le sue prove, e la richiesta di fusione
// non deve dire che è cambiato il codice né ridettare l'avvio. Se è cambiato il codice, sì.
import { test, expect } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const ROOT = resolve(process.cwd());

// Un repo con gli strumenti veri dentro: finish legge lo stato del giro e la punta da lì.
function repo() {
  const casa = cartellaTemporanea('filo-1733-');
  const git = (...a) => execFileSync('git', ['-c', 'user.name=p', '-c', 'user.email=p@p', ...a], { cwd: casa, encoding: 'utf8' }).trim();
  for (const d of ['scripts', 'src/shared']) cpSync(join(ROOT, d), join(casa, d), { recursive: true });
  cpSync(join(ROOT, 'package.json'), join(casa, 'package.json'));
  writeFileSync(join(casa, 'prodotto.js'), '// uno\n');
  git('init', '-q', '-b', 'claude/x');
  git('add', '-A');
  git('commit', '-qm', 'lavoro');
  const avvio = git('rev-parse', 'HEAD');
  const scrivi = (f, testo) => {
    mkdirSync(join(casa, f, '..'), { recursive: true });
    writeFileSync(join(casa, f), testo);
    git('add', '-A');
    git('commit', '-qm', f);
  };
  return { casa, avvio, scrivi, punta: () => git('rev-parse', 'HEAD') };
}

// Il rifiuto come lo compone finish, dentro il repo di prova: le firme possono cambiare, il testo è ciò che conta.
function rifiuto({ casa, avvio, punta }) {
  const codice = `
    const V = await import('./scripts/verify-local.mjs');
    const { testoRifiutoVerifica } = await import('./scripts/lib/rifiuto-verifica.mjs');
    const st = V.withRequest({}, 'claude/x', { request: 'fai x', sha: '${avvio}' });
    const entry = st['claude/x'];
    const c = V.checkVerdict(entry, '${punta()}', false, (a, b) => V.diffDopoLaVerifica(a, b, process.cwd()), null);
    console.log(testoRifiutoVerifica({ entry, head: '${punta()}', reason: c.reason, root: process.cwd() }));
  `;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', codice], { cwd: casa, encoding: 'utf8' });
  expect(r.status, r.stderr).toBe(0);
  return r.stdout;
}

test('r2 le prove committate da chi verifica non fanno dire che il codice è cambiato', () => {
  const r = repo();
  r.scrivi('tests/verifica/locale-x/giro1-r1-salva.spec.mjs', '// prova\n');
  const testo = rifiuto(r);
  expect(testo).not.toMatch(/codice è cambiato/);
  expect(testo).not.toMatch(/verify-local\.mjs start/);
  expect(testo).toMatch(/manca la critica/);
});

test('un commit che tocca il prodotto a verifica in corso manda ancora a rifarla', () => {
  const r = repo();
  r.scrivi('prodotto.js', '// due\n');
  const testo = rifiuto(r);
  expect(testo).toMatch(/codice è cambiato/);
  expect(testo).toMatch(/verify-local\.mjs start/);
});
