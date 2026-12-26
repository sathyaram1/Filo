// Giro 2 di #2825, rilievo 1: i percorsi dell'Aiuto li legge chiunque, e la data che ci scrive il comando del trasloco
// è al giorno come quella del server (SECURITY.md § 8), non all'ora.
import { test, expect } from '@playwright/test';
import { RACCOLTE, scritturaDi } from '../../../scripts/db-date.mjs';

const RADICE = 'projects/p/databases/(default)/documents';
const scritta = (nome, createTime) => {
  const raccolta = RACCOLTE.find((r) => r.dentro.test(nome));
  return scritturaDi({ name: `${RADICE}/${nome}`, createTime }, raccolta).update.fields.createdAt.timestampValue;
};

test('r1 due percorsi dello stesso giorno, nati a ore diverse, hanno la stessa data', () => {
  const mattina = scritta('paths/esempio.it/entries/a', '2026-10-02T09:41:12.345Z');
  const sera = scritta('paths/altro.it/entries/b', '2026-10-02T21:07:58.001Z');
  expect(mattina).toBe('2026-10-02T00:00:00.000Z');
  expect(sera).toBe(mattina);
});
