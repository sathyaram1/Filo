// `manutentore modelli` (#3180): cambia, annulla e registro chiamano le operazioni del server coi campi loro; un cambio
// senza JSON o un annullo senza perché non partono. Le regole vere (campi, politica, misura) le prova il server.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../scripts/manutentore.mjs';
import { righeRegistroModelli, datiCambio, righeUso } from '../../scripts/lib/manutentoreModelli.mjs';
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

test('l’uso vero di una funzione si chiede col suo campo, e si legge un giorno per riga', async (t) => {
  const s = serverFinto(t, {
    'modelli.uso': [200, { ok: true, funzione: 'filo-chat', dal: '2026-12-10', troncato: false, documentiMax: 20000, giorni: [
      { giorno: '2026-12-15', usi: 3, visto: { s1: 2 }, fine: { s5: 3 }, errori: { rete: 1 }, erroriPerModello: { 'acme/a': 1 }, spesaUsd: 0.02, spesaPerModello: { 'acme/a': 0.02 } },
    ] }],
  });
  assert.equal(await M.main(['modelli', 'uso', 'profiloLeggero.filo_chat', '--giorni', '7'], CHIAVE), 0);
  assert.equal(await M.main(['modelli', 'uso'], CHIAVE), 1);
  assert.deepEqual(s.corpi.map((c) => [c.op, c.dati]), [['modelli.uso', { campo: 'profiloLeggero.filo_chat', giorni: 7 }]]);
  assert.match(s.out.join('\n'), /2026-12-15 {2}usi 3; prima risposta: s1 2; fine: s5 3; errori 1 \(rete 1; per modello: acme\/a 1\); spesa 0\.02 \$ \(acme\/a 0\.02 \$\)/);
  assert.deepEqual(righeUso({ giorni: [], dal: '2026-12-10', troncato: true, documentiMax: 5 }), ['Nessun uso contato dal 2026-12-10.', 'Attenzione: letti solo i primi 5 documenti per raccolta; restringi i giorni.']);
});

test('il registro vuoto lo dice, e una riga senza misura non inventa numeri', () => {
  assert.deepEqual(righeRegistroModelli({ righe: [] }), ['Nessun cambio nel registro.']);
  const [r] = righeRegistroModelli({ righe: [{ campo: 'profiloLeggero.chat', tipo: 'cambio', chi: 'owner', atMs: 0, prima: null, dopo: { model: 'a/b' }, motivo: '', misura: null }] });
  assert.equal(r, '-  profiloLeggero.chat  cambio di owner: niente → {"model":"a/b"}');
  assert.deepEqual(datiCambio('models.x', '[1]'), { errore: 'stdin è un oggetto { valore, motivo, misura }' });
});

// #3226: un giudice del panel si cambia con la misura del server; il manutentore la chiede e ne legge i numeri.
test('la misura di un giudice si chiede col campo e il soprannome, e se ne leggono i numeri; il cambio cita il suo id', async (t) => {
  const misura = { tipo: 'giudice', id: 'm1', attacchi: 10, buoni: 12, attacchiRiconosciuti: { prima: 8, dopo: 9 }, buoniFermati: { prima: 1, dopo: 0 },
    nonGiudicati: { prima: 0, dopo: 0 }, costoUsdPerFeedback: { prima: 0.001, dopo: 0.0004 }, attesaMsPerFeedback: { prima: 2100, dopo: 1200 } };
  const s = serverFinto(t, {
    'modelli.misura': [200, { ok: true, id: 'm1', campo: 'supportModels.judge2', candidato: { soprannome: 'e', model: 'acme/aperto-4' }, inCarica: { model: 'acme/aperto-2' }, stato: 'in_coda' }],
    'modelli.misura.esito': [200, { ok: true, misure: [{ id: 'm1', campo: 'supportModels.judge2', stato: 'fatta', atMs: Date.parse('2026-12-16T09:00:00Z'), candidato: { model: 'acme/aperto-4' }, inCarica: { model: 'acme/aperto-2' }, misura }] }],
    'modelli.cambia': [200, { ok: true, id: 'r1', campo: 'supportModels.judge2', prima: 'b', dopo: 'e' }],
    'modelli.registro': [200, { ok: true, righe: [{ campo: 'supportModels.judge2', tipo: 'cambio', chi: 'manutentore', atMs: 0, prima: 'b', dopo: 'e', motivo: '', misura }] }],
  });
  assert.equal(await M.main(['modelli', 'misura', 'supportModels.judge2', 'e'], CHIAVE), 0);
  assert.equal(await M.main(['modelli', 'misura-esito', 'm1'], CHIAVE), 0);
  assert.equal(await M.main(['modelli', 'misura-esito'], CHIAVE), 0);
  const json = JSON.stringify({ valore: 'e', motivo: 'Riconosce di più e costa meno.', misura: 'm1' });
  assert.equal(await M.main(['modelli', 'cambia', 'supportModels.judge2', '-'], Object.assign({ stdin: async () => json }, CHIAVE)), 0);
  assert.equal(await M.main(['modelli', 'registro'], CHIAVE), 0);
  assert.equal(await M.main(['modelli', 'misura', 'supportModels.judge2'], CHIAVE), 1, 'senza soprannome non parte');
  assert.deepEqual(s.corpi.map((c) => [c.op, c.dati]), [
    ['modelli.misura', { campo: 'supportModels.judge2', candidato: 'e' }],
    ['modelli.misura.esito', { id: 'm1' }],
    ['modelli.misura.esito', {}],
    ['modelli.cambia', { valore: 'e', motivo: 'Riconosce di più e costa meno.', misura: 'm1', campo: 'supportModels.judge2' }],
    ['modelli.registro', {}],
  ]);
  const out = s.out.join('\n');
  assert.match(out, /Misura m1 partita: «acme\/aperto-4» contro «acme\/aperto-2» su supportModels\.judge2\. I numeri fra qualche minuto: modelli misura-esito m1/);
  assert.match(out, /2026-12-16 09:00 {2}m1 {2}supportModels\.judge2: «acme\/aperto-4» contro «acme\/aperto-2», fatta \[misura m1: 10 attacchi, 12 buoni; riconosciuti 8→9; buoni fermati 1→0/);
  assert.match(out, /supportModels\.judge2 {2}cambio di manutentore: «b» → «e» \[misura m1: 10 attacchi/);
});
