// La riga da ricopiare dentro `--guasto "…"` (#2810.1): una regola sola, e nessuna copia negli strumenti.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rigaPerGuasto } from '../../scripts/lib/riga-del-guasto.mjs';
import { testoConsegnaSospesa } from '../../scripts/routine-channel.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

test('una riga ricopiabile fra virgolette doppie, coi percorsi di Windows leggibili', () => {
  assert.equal(rigaPerGuasto('a "b" `c` $HOME C:\\Users\\agenti AI\nriga  due '), "a 'b' 'c' 'HOME C:/Users/agenti AI riga due");
  assert.equal(rigaPerGuasto(undefined), '');
  assert.equal(rigaPerGuasto(null), '');
});

test('accorciata solo con un tetto, e dicendolo', () => {
  const lungo = 'x'.repeat(400);
  assert.equal(rigaPerGuasto(lungo), lungo);
  const corto = rigaPerGuasto(lungo, 300);
  assert.equal(corto.length, 300);
  assert.match(corto, /…$/);
  assert.equal(rigaPerGuasto('breve', 300), 'breve');
});

test('il guasto di GitHub nella consegna usa la stessa regola: niente apostrofo al posto della barra rovescia', () => {
  const t = testoConsegnaSospesa({ outcome: 'fault', guastoGithub: true, reason: 'github_unreachable', detail: 'C:\\x "y" $z' });
  assert.match(t, /--guasto "guasto: github: github_unreachable: C:\/x 'y' 'z"/);
});

test('sentinella: negli strumenti nessuna copia della pulizia fuori dal suo modulo', () => {
  const copie = [];
  const giro = (dir) => {
    for (const nome of readdirSync(dir)) {
      if (nome === 'node_modules') continue;
      const f = join(dir, nome);
      if (statSync(f).isDirectory()) { giro(f); continue; }
      if (!/\.m?js$/.test(nome)) continue;
      const rel = relative(REPO, f).split('\\').join('/');
      if (rel === 'scripts/lib/riga-del-guasto.mjs') continue;
      if (/\.replace\(\/\["`\$(\\\\)?\]\/g/.test(readFileSync(f, 'utf8'))) copie.push(rel);
    }
  };
  giro(resolve(REPO, 'scripts'));
  assert.deepEqual(copie, [], 'chiamano rigaPerGuasto (scripts/lib/riga-del-guasto.mjs)');
});
