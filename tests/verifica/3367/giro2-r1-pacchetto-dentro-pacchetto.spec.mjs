// #3367 giro 2: un pacchetto ancora da fare unito a sua volta in un pacchetto aperto è archiviato senza versione, ma non è
// «chiuso senza fusione»: il suo lavoro continua nel pacchetto sopra, e i suoi originali restano assorbiti.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
for (const m of ['feedbackTransitions.js', 'feedbackStatus.js', 'domande.js', 'feedbackAttese.js', 'manageReview.js', 'feedbackPublicView.js']) require(join(ROOT, 'src', 'shared', m));
const MR = globalThis.SN_MANAGE_REVIEW;
const V = globalThis.SN_FEEDBACK_PUBLIC_VIEW;

const fb = (id, status, extra = {}) => ({ _id: id, seq: Number(id.replace(/\D/g, '')) || 1, subSeq: 0, name: `T ${id}`, status, createdAt: '2026-11-10T10:00:00Z', ...extra });

const dati = () => [
  // P2 aperto unisce P1 (un pacchetto ancora da fare) e #9; P1 aveva unito #2 e #3.
  fb('p20', 'todo', { unisce: [{ id: 'p10', num: '#10' }, { id: 'o9', num: '#9' }] }),
  fb('p10', 'archived', { unitoIn: 'p20', unisce: [{ id: 'o2', num: '#2' }, { id: 'o3', num: '#3' }] }),
  fb('o9', 'archived', { unitoIn: 'p20' }),
  fb('o2', 'archived', { unitoIn: 'p10' }),
  fb('o3', 'archived', { unitoIn: 'p10' }),
];

test('r1 gli originali di un pacchetto unito in un pacchetto aperto restano assorbiti: fuori dagli Archiviati e senza scheda «chiusa»', () => {
  const d = dati();
  expect(MR.assorbito(d[3], d)).toBe(true);
  expect(MR.listArchiveTab(d).map((f) => f._id)).toEqual([]);
  expect(V.cardFor(d[3], d)).toBeNull();
  expect(V.cardFor(d[4], d)).toBeNull();
});
