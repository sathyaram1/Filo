// #3139 giro 1, r3: un feedback fidato aperto dal manutentore prima della pubblicazione (senza il segno nuovo) si può
// segnare fidato dall'owner in Gestione, come uno aperto dopo.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
require(join(ROOT, 'src', 'shared', 'feedbackStatus.js'));
require(join(ROOT, 'src', 'shared', 'domande.js'));
require(join(ROOT, 'src', 'shared', 'manageReview.js'));
const MR = globalThis.SN_MANAGE_REVIEW;

test('r3 fidato aperto dal manutentore prima del segno: «Segna fidato» c’è e lo fa fidato dall’owner', () => {
  const vecchio = {
    _id: 'x', fiducia: 'fidato', statusPublic: 'open', status: 'todo',
    clientId: 'routine:manutentore', mittenteClasse: 'routine', mittenteRuolo: 'manutentore', fiduciaDa: { by: 'server', at: 1 },
  };
  const c = MR.fiduciaCheck(vecchio);
  expect(c.ok, JSON.stringify(c)).toBe(true);
  expect(c.adotta).toBe(true);
  // Quello scritto dall'owner resta «già fidato».
  expect(MR.fiduciaCheck({ _id: 'y', fiducia: 'fidato', statusPublic: 'open', status: 'todo', clientId: 'owner:x', mittenteClasse: 'owner', fiduciaDa: { by: 'nascita', at: 1 } }).ok).toBe(false);
});
