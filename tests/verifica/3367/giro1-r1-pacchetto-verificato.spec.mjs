// #3367 giro 1: un pacchetto fuso e poi verificato dall'owner (archiviato con la versione) ha risolto i suoi originali.
// Non è un pacchetto «chiuso senza fusione»: gli originali restano dentro di lui, fuori da liste e conteggi.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
for (const m of ['feedbackTransitions.js', 'feedbackStatus.js', 'domande.js', 'feedbackAttese.js', 'manageReview.js']) require(join(ROOT, 'src', 'shared', m));
const MR = globalThis.SN_MANAGE_REVIEW;

const fb = (id, status, extra = {}) => ({ _id: id, seq: Number(id.replace(/\D/g, '')) || 1, subSeq: 0, name: `T ${id}`, status, createdAt: '2026-11-10T10:00:00Z', ...extra });

test('r1 verificato il pacchetto, i suoi originali risolti non tornano fra i Risolti da verificare uno per uno', () => {
  const dati = [
    // Fuso alla 0.0.1, poi verificato dall'owner: archived con la versione.
    fb('p1', 'archived', { unisce: [{ id: 'o2', num: '#2' }, { id: 'o3', num: '#3' }], resolvedInVersion: '0.0.1' }),
    fb('o2', 'done', { unitoIn: 'p1', resolvedInVersion: '0.0.1', statusReason: 'pacchetto' }),
    fb('o3', 'done', { unitoIn: 'p1', resolvedInVersion: '0.0.1', statusReason: 'pacchetto' }),
  ];
  expect(MR.assorbito(dati[1], dati)).toBe(true);
  expect(MR.manageTabCounts(dati, { releasedVersion: '9.9.9' }).resolved).toBe(0);
});

test('r1 l’originale rimasto archiviato sotto un pacchetto fuso e verificato resta dentro di lui, non torna «chiuso»', () => {
  const dati = [
    fb('p1', 'archived', { unisce: [{ id: 'o2', num: '#2' }], resolvedInVersion: '0.0.1' }),
    fb('o2', 'archived', { unitoIn: 'p1' }),
  ];
  expect(MR.assorbito(dati[1], dati)).toBe(true);
  expect(MR.listArchiveTab(dati).map((f) => f._id)).toEqual(['p1']);
});
