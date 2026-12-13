// Una scheda dei feedback ha un nome solo (#3114.1): quello di SN_MANAGE_REVIEW.NOMI_SCHEDE. Il tasto della scheda e i testi
// che la nominano lo prendono da lì; il nome vecchio «In coda» non torna in un testo per l'owner.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
for (const m of ['feedbackTransitions.js', 'feedbackStatus.js', 'feedbackAttese.js', 'manageReview.js']) require(join(ROOT, 'src', 'shared', m));
const MR = globalThis.SN_MANAGE_REVIEW;

test('il tasto di ogni scheda dei feedback porta il nome di NOMI_SCHEDE', () => {
  const html = readFileSync(join(ROOT, 'src', 'pages', 'manage', 'manage.html'), 'utf8');
  for (const [tab, nome] of Object.entries(MR.NOMI_SCHEDE)) {
    const m = new RegExp(`<button[^>]*class="mg-tab[^"]*"[^>]*data-tab="${tab}"[^>]*>([^<]*)</button>`).exec(html);
    assert.ok(m, `manage.html: il tasto della scheda ${tab} non c'è`);
    assert.equal(m[1].trim(), nome, `manage.html: la scheda ${tab} si chiama «${m[1].trim()}», NOMI_SCHEDE dice «${nome}»`);
  }
});

test('l’approvazione porta il nome della scheda in cui va la pratica', () => {
  const a = MR.ownerActionFor({ _id: 'x', status: 'aligned', fiducia: 'fidato', pipeline: {} }, 'accept');
  assert.equal(a.label, `→ ${MR.NOMI_SCHEDE.queue}`);
});

test('nessun testo di Gestione chiama una scheda «In coda», il suo nome vecchio', () => {
  const file = [
    ...readdirSync(join(ROOT, 'src', 'pages', 'manage')).filter((f) => f.endsWith('.js')).map((f) => join('src', 'pages', 'manage', f)),
    join('src', 'shared', 'manageReview.js'), join('src', 'shared', 'mergeApprovals.js'), join('src', 'shared', 'filaPosti.js'),
    join('site', 'approvazioni', 'filo', 'mergeApprovals.js'),
  ];
  const stringa = /(['"`])(?:(?!\1)[^\\]|\\.)*?\bIn coda\b(?:(?!\1)[^\\]|\\.)*?\1/;
  const trovati = [];
  for (const f of file) {
    readFileSync(join(ROOT, f), 'utf8').split('\n').forEach((riga, i) => {
      const t = riga.trim();
      if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
      if (stringa.test(riga.replace(/\s\/\/ .*$/, ''))) trovati.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(trovati, [], `«In coda» in un testo: la scheda si chiama ${MR.NOMI_SCHEDE.queue}`);
});
