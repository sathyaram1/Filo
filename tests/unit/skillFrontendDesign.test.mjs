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

test('il riquadro di Filo sta in testa, prima del testo di Anthropic, e dice chi vince', () => {
  const { corpo } = skill();
  const fine = corpo.indexOf('\n# Frontend Design\n');
  assert.ok(fine > 0, 'manca il testo di Anthropic, o il riquadro di Filo non gli sta davanti');
  const righe = corpo.slice(0, fine).trim().split('\n');
  assert.ok(righe.every((r) => r.startsWith('>')), 'davanti al testo di Anthropic ci va solo il riquadro di Filo');
  const riquadro = righe.map((r) => r.replace(/^>\s*/, '')).join(' ');
  assert.match(riquadro, /^\*\*Aggiunta di Filo/);
  assert.match(riquadro, /Filo ha modificato questo file/, 'la licenza chiede di dichiarare le modifiche');
  assert.match(riquadro, /il brief sono `filo_filosofia\.txt`, `filo_design\.txt` e `PATTERNS\.md`, e vincono su tutto/);
  assert.match(riquadro, /colori caldi e la fisicità sono una scelta/);
  assert.match(riquadro, /pagine e i componenti dell'app, non per siti/);
  assert.match(riquadro, /al commit `[0-9a-f]{40}`/, 'da quale commit viene la copia');
});

test('la licenza Apache 2.0 sta accanto alla skill, intera', () => {
  const licenza = leggi('.claude', 'skills', 'frontend-design', 'LICENSE.txt');
  assert.match(licenza, /Apache License\s+Version 2\.0/);
  assert.match(licenza, /END OF TERMS AND CONDITIONS/);
});

test('CLAUDE.md rimanda alla skill dove dice di leggere PATTERNS.md', () => {
  const sezione = leggi('CLAUDE.md').split(/\n(?=## )/).find((s) => s.startsWith('## Letture obbligatorie')) ?? '';
  assert.ok(sezione.includes('**`PATTERNS.md`**'), 'la sezione delle letture ha cambiato nome o posto');
  assert.ok(sezione.includes('`.claude/skills/frontend-design/SKILL.md`'));
});
