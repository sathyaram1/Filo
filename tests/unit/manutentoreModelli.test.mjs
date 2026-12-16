// `manutentore modelli` (#3180): cambia, annulla e registro chiamano le operazioni del server coi campi loro; un cambio
// senza JSON o un annullo senza perché non partono. Le regole vere (campi, politica, misura) le prova il server.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../scripts/manutentore.mjs';
import { righeRegistroModelli, datiCambio, idContatore, righeUso } from '../../scripts/lib/manutentoreModelli.mjs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const CHIAVE = { env: { FILO_MANUTENTORE_KEY: 'chiave-di-prova' }, root: cartellaTemporanea('manutentore-modelli') };
const MISURA = { casi: 13, qualita: { prima: 62, dopo: 85 }, attesaMs: { prima: 2100, dopo: 1400 }, costoMilleUsiUsd: { prima: 0.3, dopo: 0.12 } };

function serverFinto(t, risposte) {
  const corpi = [];
  const prima = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const b = JSON.parse(init.body);
    corpi.push(b);
    const [status, body] = risposte[b.op] || [400, { ok: false, reason: 'malformed', detail: `op ${b.op}` }];
    return { status, ok: status < 300, text: async () => JSON.stringify(body) };
  };
  const out = []; const err = [];
  const [l, e] = [console.log, console.error];
  console.log = (...a) => out.push(a.join(' ')); console.error = (...a) => err.push(a.join(' '));
  t.after(() => { globalThis.fetch = prima; console.log = l; console.error = e; });
  return { corpi, out, err };
}

test('cambia, annulla e registro arrivano al server coi campi loro', async (t) => {
  const riga = { id: 'r1', campo: 'models.filo_chat_corsia', tipo: 'cambio', chi: 'manutentore', atMs: Date.parse('2026-12-14T09:00:00Z'), prima: 'a', dopo: 'b', motivo: 'Agisce di più.', misura: MISURA };
  const s = serverFinto(t, {
    'modelli.cambia': [200, { ok: true, id: 'r1', campo: 'models.filo_chat_corsia', prima: 'a', dopo: 'b' }],
    'modelli.annulla': [200, { ok: true, id: 'r2', campo: 'models.filo_chat_corsia', prima: 'b', dopo: 'a' }],
    'modelli.registro': [200, { ok: true, righe: [riga] }],
  });
  const json = JSON.stringify({ valore: 'b', motivo: 'Agisce di più.', misura: MISURA });
  assert.equal(await M.main(['modelli', 'cambia', 'models.filo_chat_corsia', '-'], Object.assign({ stdin: async () => json }, CHIAVE)), 0);
  assert.equal(await M.main(['modelli', 'annulla', 'models.filo_chat_corsia', 'Attesa', 'salita'], CHIAVE), 0);
  assert.equal(await M.main(['modelli'], CHIAVE), 0);
  assert.equal(await M.main(['modelli', 'registro', 'models.filo_chat_corsia'], CHIAVE), 0);
  assert.deepEqual(s.corpi.map((c) => [c.op, c.dati]), [
    ['modelli.cambia', { valore: 'b', motivo: 'Agisce di più.', misura: MISURA, campo: 'models.filo_chat_corsia' }],
    ['modelli.annulla', { campo: 'models.filo_chat_corsia', motivo: 'Attesa salita' }],
    ['modelli.registro', {}],
    ['modelli.registro', { campo: 'models.filo_chat_corsia' }],
  ]);
  const out = s.out.join('\n');
  assert.match(out, /models\.filo_chat_corsia: «a» → «b»\. L'avviso all'owner è nel recap/);
  assert.match(out, /models\.filo_chat_corsia è tornato a «a» \(era «b»\)/);
  assert.match(out, /2026-12-14 09:00 {2}models\.filo_chat_corsia {2}cambio di manutentore: «a» → «b» \[13 casi; qualità 62→85%; attesa 2100→1400 ms; costo 0\.3→0\.12 \$\/1000\] {2}Agisce di più\./);
});

test('un cambio senza JSON da stdin o un annullo senza perché non partono', async (t) => {
  const s = serverFinto(t, {});
  assert.equal(await M.main(['modelli', 'cambia', 'models.x', '-'], Object.assign({ stdin: async () => 'non json' }, CHIAVE)), 1);
  assert.equal(await M.main(['modelli', 'cambia'], Object.assign({ stdin: async () => '{}' }, CHIAVE)), 1);
  assert.equal(await M.main(['modelli', 'annulla', 'models.x'], CHIAVE), 1);
  assert.equal(await M.main(['modelli', 'boh'], CHIAVE), 1);
  assert.equal(s.corpi.length, 0);
  assert.match(s.err.join('\n'), /stdin non è JSON/);
});

test('l’uso vero di una funzione si chiede col nome dei contatori, e si legge un giorno per riga', async (t) => {
  const s = serverFinto(t, {
    'modelli.uso': [200, { ok: true, funzione: 'filo-chat', dal: '2026-12-10', troncato: false, documentiMax: 20000, giorni: [
      { giorno: '2026-12-15', usi: 3, visto: { s1: 2 }, fine: { s5: 3 }, errori: { rete: 1 }, erroriPerModello: { 'acme/a': 1 }, spesaUsd: 0.02, spesaPerModello: { 'acme/a': 0.02 } },
    ] }],
  });
  assert.equal(idContatore('models.filo_chat'), globalThis.SN_MODEL_USAGE.list().find((e) => e.ref === 'filo_chat').id);
  assert.equal(idContatore('models.filo-chta'), '');
  assert.equal(await M.main(['modelli', 'uso', 'profiloLeggero.filo_chat', '--giorni', '7'], CHIAVE), 0);
  assert.equal(await M.main(['modelli', 'uso', 'models.non-esiste'], CHIAVE), 1);
  assert.deepEqual(s.corpi.map((c) => [c.op, c.dati]), [['modelli.uso', { funzione: idContatore('models.filo_chat'), giorni: 7 }]]);
  assert.match(s.out.join('\n'), /2026-12-15 {2}usi 3; prima risposta: s1 2; fine: s5 3; errori 1 \(rete 1; per modello: acme\/a 1\); spesa 0\.02 \$ \(acme\/a 0\.02 \$\)/);
  assert.deepEqual(righeUso({ giorni: [], dal: '2026-12-10', troncato: true, documentiMax: 5 }), ['Nessun uso contato dal 2026-12-10.', 'Attenzione: letti solo i primi 5 documenti per raccolta; restringi i giorni.']);
});

test('il registro vuoto lo dice, e una riga senza misura non inventa numeri', () => {
  assert.deepEqual(righeRegistroModelli({ righe: [] }), ['Nessun cambio nel registro.']);
  const [r] = righeRegistroModelli({ righe: [{ campo: 'profiloLeggero.chat', tipo: 'cambio', chi: 'owner', atMs: 0, prima: null, dopo: { model: 'a/b' }, motivo: '', misura: null }] });
  assert.equal(r, '-  profiloLeggero.chat  cambio di owner: niente → {"model":"a/b"}');
  assert.deepEqual(datiCambio('models.x', '[1]'), { errore: 'stdin è un oggetto { valore, motivo, misura }' });
});
