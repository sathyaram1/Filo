// La skill di design di Anthropic resta subordinata a Filo (#2126): chi la riallinea alla fonte non deve perdere
// il riquadro in testa, la descrizione che la fa partire, né la licenza.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const RADICE = resolve(import.meta.dirname, '..', '..');
const leggi = (...p) => readFileSync(join(RADICE, ...p), 'utf8');
const skill = () => {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(leggi('.claude', 'skills', 'frontend-design', 'SKILL.md'));
  assert.ok(m, 'SKILL.md non comincia col frontmatter: Claude Code non la riconosce');
  return { testa: m[1], corpo: m[2].trimStart() };
};

test('la skill frontend-design parte per le pagine e i componenti di Filo', () => {
  const { testa } = skill();
  assert.match(testa, /^name: frontend-design$/m);
  const descrizione = /^description: (.+)$/m.exec(testa)?.[1] ?? '';
  assert.match(descrizione, /crei o ridisegni una pagina o un componente .*Filo/);
  // In uno scalare YAML senza virgolette «: » e « #» rompono il frontmatter, e la skill sparisce in silenzio.
  assert.doesNotMatch(descrizione, /: | #/);
});

test('la licenza Apache 2.0 sta accanto alla skill, intera, e la skill dichiara le modifiche come chiede', () => {
  assert.match(skill().corpo, /Filo ha modificato questo file/);
  const licenza =leggi('.claude', 'skills', 'frontend-design', 'LICENSE.txt');
  assert.match(licenza, /Apache License\s+Version 2\.0/);
  assert.match(licenza, /END OF TERMS AND CONDITIONS/);
});

test('CLAUDE.md rimanda alla skill dove dice di leggere PATTERNS.md', () => {
  const sezione = leggi('CLAUDE.md').split(/\n(?=## )/).find((s) => s.startsWith('## Letture obbligatorie')) ?? '';
  assert.ok(sezione.includes('**`PATTERNS.md`**'), 'la sezione delle letture ha cambiato nome o posto');
  assert.ok(sezione.includes('`.claude/skills/frontend-design/SKILL.md`'));
});
