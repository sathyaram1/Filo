// #3043 (SPEC-FILA § 4): `npm run manutentore -- fila migrazione` col server finto. La prova a secco stampa i conteggi e
// non scrive; applica e ritorno vanno a lotti finché il server dice finito; un rifiuto si dice col motivo e ferma.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comandoFila, righeMigrazione, rigaConti } from '../../scripts/lib/fila-migrazione.mjs';

function finto(risposte) {
  const chiamate = [];
  const out = [];
  const err = [];
  return {
    chiamate, out, err,
    chiama: async (op, d) => { chiamate.push({ op, d }); const r = risposte[d.fase]; return typeof r === 'function' ? r(chiamate.length) : r; },
    io: { log: (r) => out.push(r), errore: (r) => err.push(r) },
  };
}

test('prova a secco: i conteggi in una riga e la fila che nascerebbe, una chiamata sola', async () => {
  const s = finto({ secco: { ok: true, secco: true, conti: { tre: 4, fila: 31, fermi: 22, daGiudicare: 1590, illeggibili: 0 }, fila: ['812', '815'] } });
  assert.equal(await comandoFila(['migrazione', 'secco'], s.chiama, s.io), 0);
  assert.deepEqual(s.chiamate, [{ op: 'fila.migrazione', d: { fase: 'secco' } }]);
  assert.deepEqual(s.out, [
    'Prova a secco, niente scritto. A 3: 4; in fila: 31; a 1 fermi: 22; a 1 da giudicare: 1590; illeggibili (restano come sono): 0.',
    'La fila nascerebbe così: #812, #815.',
  ]);
});

test('applica va a lotti finché il server dice finita; senza il sì dell\'owner si ferma col motivo', async () => {
  const s = finto({ applica: (n) => (n < 3 ? { ok: true, fatti: 250, restano: 600 - 250 * n } : { ok: true, fatti: 100, restano: 0, finita: true, conti: { tre: 1, fila: 2, fermi: 3, daGiudicare: 4 } }) });
  assert.equal(await comandoFila(['migrazione', 'applica'], s.chiama, s.io), 0);
  assert.equal(s.chiamate.length, 3);
  assert.match(s.out.join('\n'), /Lotto: 250 migrati, 350 da fare\.[^]*Migrazione finita\. A 3: 1; in fila: 2; a 1 fermi: 3; a 1 da giudicare: 4; illeggibili \(restano come sono\): -\./);
  const no = finto({ applica: { ok: false, reason: 'non_approvata', detail: 'la migrazione parte solo dopo il sì dell’owner' } });
  assert.equal(await comandoFila(['migrazione', 'applica'], no.chiama, no.io), 4);
  assert.equal(no.chiamate.length, 1);
  assert.match(no.err.join('\n'), /RIFIUTATO dal server: non_approvata: la migrazione parte solo dopo il sì/);
  // Un lotto che non scrive niente non gira per sempre.
  const fermo = finto({ applica: { ok: true, fatti: 0, restano: 12 } });
  assert.equal(await comandoFila(['migrazione', 'applica'], fermo.chiama, fermo.io), 5);
  assert.equal(fermo.chiamate.length, 1);
});

test('ritorno a lotti, stato coi numeri e un trattino per quello che non si sa; una fase ignota non chiama il server', async () => {
  const s = finto({ ritorno: (n) => ({ ok: true, fatti: 500, restano: n < 2 ? 500 : 0, finito: n >= 2 }) });
  assert.equal(await comandoFila(['migrazione', 'ritorno'], s.chiama, s.io), 0);
  assert.equal(s.chiamate.length, 2);
  assert.match(s.out.at(-1), /fila spenta, priorità di prima/);
  assert.deepEqual(righeMigrazione('stato', { ok: true, approvata: '2026-12-16T09:00:00.000Z', ritorni: 0, passaggio: { daLeggere: 1200, giriAperti: 2, turniPrenotati: 0 } }), [
    'Migrazione: approvata 2026-12-16T09:00:00.000Z, iniziata -, finita -, fila accesa -; ritorni 0.',
    'Passaggio di lettura: 1200 da leggere, 2 giri aperti (compiti nati e non chiusi), 0 turni prenotati; lo stato di ognuno: giro.',
  ]);
  assert.equal(rigaConti(null), 'Conteggi: -.');
  const x = finto({});
  assert.equal(await comandoFila(['migrazione', 'cancella'], x.chiama, x.io), 1);
  assert.equal(await comandoFila(['ordine'], x.chiama, x.io), 1);
  assert.equal(x.chiamate.length, 0);
});

test('fila accesa: l\'ora se il server la sa, «sì» se non è registrata, «no» da spenta, mai un trattino (#3394)', () => {
  const testa = (accesa) => righeMigrazione('stato', { ok: true, ritorni: 0, accesa })[0];
  assert.match(testa('2026-12-17T18:40:00.000Z'), /fila accesa 2026-12-17T18:40:00\.000Z;/);
  assert.match(testa(true), /fila accesa sì;/);
  assert.match(testa(false), /fila accesa no;/);
});

test('accendi già fatto dice da quando è accesa, e che adesso è spenta se l\'owner l\'ha spenta dopo (#3394)', () => {
  const ms = Date.parse('2026-12-17T18:40:00.000Z');
  assert.deepEqual(righeMigrazione('accendi', { ok: true, gia: true, accesaMs: ms, accesa: '2026-12-18T09:00:00.000Z' }), ['La fila era già accesa (dal 2026-12-18T09:00:00.000Z).']);
  assert.match(righeMigrazione('accendi', { ok: true, gia: true, accesaMs: ms, accesa: false })[0], /2026-12-17T18:40:00\.000Z.*adesso è spenta/);
});

test('la riga di comando del manutentore conosce `fila migrazione` e rifiuta prima del server una fase ignota', async () => {
  const M = await import('../../scripts/manutentore.mjs');
  assert.ok(M.SOTTOCOMANDI.includes('fila'));
  assert.equal(M.controlliLocali('fila', ['fila', 'migrazione', 'secco']), '');
  assert.equal(M.controlliLocali('fila', ['fila', 'migrazione']), '');
  assert.match(M.controlliLocali('fila', ['fila', 'migrazione', 'tutto']), /fila migrazione \[stato \| secco/);
});
