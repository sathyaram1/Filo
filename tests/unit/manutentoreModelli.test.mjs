// `manutentore modelli` (#3180): cambia, annulla e registro chiamano le operazioni del server coi campi loro; un cambio
// senza JSON o un annullo senza perché non partono. Le regole vere (campi, politica, misura) le prova il server.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as M from '../../scripts/manutentore.mjs';
import { righeRegistroModelli, datiCambio, righeUso } from '../../scripts/lib/manutentoreModelli.mjs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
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
  // Documenti che il server non sa leggere: senza la riga, zero usi sembrerebbe una funzione che nessuno usa.
  assert.match(righeUso({ giorni: [], dal: '2026-12-10', nonLetti: 4 }).join('\n'), /parziali, 4 documenti/);
});

test('il registro vuoto lo dice, e una riga senza misura non inventa numeri', () => {
  assert.deepEqual(righeRegistroModelli({ righe: [] }), ['Nessun cambio nel registro.']);
  const [r] = righeRegistroModelli({ righe: [{ campo: 'profiloLeggero.chat', tipo: 'cambio', chi: 'owner', atMs: 0, prima: null, dopo: { model: 'a/b' }, motivo: '', misura: null }] });
  assert.equal(r, '-  profiloLeggero.chat  cambio di owner: niente → {"model":"a/b"}');
  assert.deepEqual(datiCambio('models.x', '[1]'), { errore: 'stdin è un oggetto { valore, motivo } (misura solo per una funzione che cambia famiglia o fascia)' });
  // Le righe scritte quando un giudice si cambiava con una misura restano nel registro: si leggono, senza quei numeri.
  const [vecchia] = righeRegistroModelli({ righe: [{ campo: 'supportModels.judge2', tipo: 'cambio', chi: 'manutentore', atMs: 0, prima: 'b', dopo: 'e', motivo: 'Costa meno.', misura: { tipo: 'giudice', attacchi: 10 } }] });
  assert.equal(vecchia, '-  supportModels.judge2  cambio di manutentore: «b» → «e»  Costa meno.');
});

test('uno slot del server si cambia con valore e motivo, e l’esito dice i prezzi e il conto della settimana (#3435)', async (t) => {
  const s = serverFinto(t, {
    'modelli.cambia': [200, { ok: true, id: 'r1', campo: 'supportModels.judge2', prima: 'b', dopo: 'e', prezzi: { prima: { ingresso: 0.2, uscita: 0.8, cache: null }, dopo: { ingresso: 0.3, uscita: 1.1, cache: 0.03 } }, conto: '14 $ previsti su 20 $' }],
  });
  const json = JSON.stringify({ valore: 'e', motivo: 'Versione dopo.' });
  assert.equal(await M.main(['modelli', 'cambia', 'supportModels.judge2', '-'], Object.assign({ stdin: async () => json }, CHIAVE)), 0);
  assert.deepEqual(s.corpi.map((c) => c.dati), [{ valore: 'e', motivo: 'Versione dopo.', campo: 'supportModels.judge2' }]);
  assert.match(s.out.join('\n'), /«b» → «e»\. Prezzi per milione di token \(ingresso \/ uscita \/ cache\): 0\.2 \/ 0\.8 \/ – \$ → 0\.3 \/ 1\.1 \/ 0\.03 \$\. 14 \$ previsti su 20 \$\. L'avviso/);
  assert.equal(await M.main(['modelli', 'misura', 'supportModels.judge2', 'e'], CHIAVE), 1);
  assert.equal(s.corpi.length, 1, 'la misura non è più un comando');
});

test('le novità: i modelli in uso con la versione dopo, gli usciti, e come si fa la revisione (#3435)', async (t) => {
  const m = (model, uscito) => ({ model, uscito, prezzi: { ingresso: 5, uscita: 25, cache: 0.5 } });
  const s = serverFinto(t, {
    'modelli.novita': [200, { ok: true, giorni: 8, inUso: [{ ...m('anthropic/claude-opus-5.5', '2026-10-01'), campi: ['modelRegistry.opus'], successiva: m('anthropic/claude-opus-5.6', '2026-12-10') }], usciti: [m('anthropic/claude-haiku-5', '2026-12-26')], altri: 0 }],
  });
  assert.equal(await M.main(['modelli', 'novita', '--giorni', '30'], CHIAVE), 0);
  assert.equal(await M.main(['modelli', 'novita'], CHIAVE), 0);
  assert.deepEqual(s.corpi.map((c) => c.dati), [{ giorni: 30 }, {}]);
  const out = s.out.join('\n');
  assert.match(out, /- anthropic\/claude-opus-5\.5 \(uscito il 2026-10-01; 5 \/ 25 \/ 0\.5 \$\): modelRegistry\.opus\n {4}versione successiva: anthropic\/claude-opus-5\.6/);
  assert.match(out, /ultimi 8 giorni[^\n]*\n- anthropic\/claude-haiku-5 /);
  assert.match(out, /budget diviso per le segnalazioni attese/);
});

test('sentinella: la misura dei giudici non torna, né nel codice né nei testi (#3435)', () => {
  const nomi = ['misura-' + 'esito', 'misura' + 'Giudici', 'onMisura' + 'Giudice', 'misure-' + 'giudici', 'modelli\\.' + 'misura', 'modelli ' + 'misura([^t]|$)', 'righe' + 'Misure'];
  const r = spawnSync('git', ['grep', '-nIE', nomi.join('|'), '--', ':!tests/unit/manutentoreModelli.test.mjs'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 1, r.stdout || r.stderr);
});
