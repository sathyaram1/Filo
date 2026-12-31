// Filo ritira dalla chat una segnalazione dell'utente (#1742): la trova, dice prima se si può, chiede l'OK solo quando
// serve, e racconta al modello com'è andata. L'accesso Google è finto, il resto è il codice vero.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const percorsoAuth = require.resolve('../../src/main/auth/google-auth.js');
let owner = false;
require.cache[percorsoAuth] = { id: percorsoAuth, filename: percorsoAuth, loaded: true, exports: { isSignedIn: () => false, isAdmin: () => owner } };
const Azioni = require('../../src/main/services/azioni/segnalazioni.js');
const { perScegliere, titoloDi, esito } = require('../../src/main/services/segnalazioniPerModello.js');
require('../../src/shared/actionLevels.js');
const Livelli = globalThis.SN_ACTION_LEVELS;

const FILO = { isShell: true };
const imbusta = (nomi) => `<<${nomi.join('|')}>>`;
let voci; let chiesti; let ritirate; let risponde;
beforeEach(() => {
  owner = false;
  chiesti = []; ritirate = [];
  risponde = async () => ({ ok: true });
  voci = [
    { id: 'a', testo: 'Il tasto Salva', titolo: 'Salva fermo', stato: 'inviata', num: '#4321', feedbackId: 'doc-a', mittente: 'io', creataIl: '2026-12-01T10:00:00Z' },
    { id: 'b', testo: 'Scritta ora', stato: 'in_partenza', creataIl: '2026-12-03T10:00:00Z' },
    { id: 'c', testo: 'Dell’altro computer', stato: 'inviata', num: '#12', mittente: 'altro', creataIl: '2026-12-02T10:00:00Z' },
    { id: 'd', testo: 'Vecchia', stato: 'risolta', num: '#7', creataIl: '2026-11-01T10:00:00Z' },
    { id: 'e', testo: 'Ripensata', stato: 'ritirata', num: '#8', creataIl: '2026-11-02T10:00:00Z' },
  ];
  globalThis.SN_SEGNALAZIONI_MIE = { elenco: async () => voci, ritirata: async (id) => { ritirate.push(id); } };
  globalThis.SN_FEEDBACK_OUTBOX = { annulla: async () => ({ tolta: false, tentata: false }) };
  globalThis.SN_FEEDBACK_INGRESSO = { mittente: async () => 'io', ritira: async (id) => { chiesti.push(id); return risponde(); } };
});

const prepara = async (campi, sender = FILO) => {
  const action = { type: 'RITIRA_FEEDBACK', ...campi };
  return { action, r: await Azioni.prepara.RITIRA_FEEDBACK(action, { sender }) };
};

test('senza id si elencano, le ritirabili prima e più recenti in testa, e non si ritira niente', async () => {
  const { r } = await prepara({});
  assert.equal(r.executed, true);
  assert.deepEqual(r.output.segnalazioni.map((s) => [s.id, s.siRitira]), [['b', true], ['#4321', true], ['#12', false], ['#8', false], ['#7', false]]);
  assert.ok(!JSON.stringify(r.output).includes('"io"'), 'il segno di chi manda non va al modello');
  assert.deepEqual(chiesti, []);
});

test('col numero, anche senza cancelletto, o con l’id: la trova, e l’OK la chiama per nome', async () => {
  for (const id of ['#4321', '4321', ' #4321 ', 'a', 'doc-a']) {
    const { action, r } = await prepara({ id, _titolo: 'finto', _num: '1' });
    assert.equal(r, null, `${id} va avanti all'OK`);
    assert.deepEqual([action.id, action._titolo, action._num], ['a', 'Salva fermo', '4321']);
    assert.equal(Livelli.costoFor(action), 2);
    assert.match(Livelli.describe(action), /#4321 «Salva fermo»/);
    assert.match(Livelli.describeDone(action), /Ritirata la segnalazione #4321 «Salva fermo»/);
  }
  const { action } = await prepara({ id: '#4321' });
  const fatto = await Azioni.RITIRA_FEEDBACK(action);
  assert.deepEqual(fatto, { executed: true, kept: false, output: { ritirata: true } });
  assert.deepEqual([chiesti, ritirate], [['doc-a'], ['a']]);
});

test('il diario dice «ritirata» solo dopo un ritiro riuscito, in diretta e nella chat riaperta', async () => {
  for (const f of ['shared/messages.js', 'shared/esitoAzione.js', 'shared/righeAttivita.js', 'shared/chatArchive.js', 'pages/dashboard/dashboard-attivita.js', 'pages/dashboard/filo-attesa.js']) {
    await import(`../../src/${f}`);
  }
  const D = globalThis.SN_DASH_ATTIVITA;
  const come = (a) => {
    const riga = D.activityRowFor(a);
    const salvato = globalThis.SN_CHAT_ARCHIVE.toStoredMessage({ role: 'filo', text: 'x', actions: [a] });
    return [riga.text, globalThis.SN_ESITO.piatto([].concat(globalThis.SN_FILO_ATTESA.titoloNodo([{ tipo: riga.tipo || a.type, testo: riga.text, parti: riga.parti, esito: 'ok' }]))),
      D.summarizeActivity([{ type: riga.tipo || a.type }], false), D.summarizeActivity(salvato.actions, false)];
  };
  const { action, r } = await prepara({});
  assert.deepEqual(come({ ...action, _executed: r.executed, _output: r.output }),
    ['Guardate le tue segnalazioni', 'Guardate le tue segnalazioni', 'Ha guardato le tue segnalazioni', 'Ha guardato le tue segnalazioni']);
  const scelta = (await prepara({ id: '#4321' })).action;
  const fatto = await Azioni.RITIRA_FEEDBACK(scelta);
  assert.deepEqual(come({ ...scelta, _executed: fatto.executed, _output: fatto.output }),
    ['Segnalazione ritirata · Salva fermo', 'Ritirata una segnalazione · Salva fermo', 'Ha ritirato una segnalazione', 'Ha ritirato una segnalazione']);
});

test('guardare l’elenco non chiede conferma', () => {
  assert.equal(Livelli.costoFor({ type: 'RITIRA_FEEDBACK' }), 0);
});

test('un id che non c’è rimanda l’elenco e non ritira', async () => {
  const { r } = await prepara({ id: '#999' });
  assert.equal(r.executed, false);
  assert.equal(r.output.trovata, false);
  assert.equal(r.output.segnalazioni.length, 5);
});

test('quella che non si può ritirare lo dice subito, senza chiedere un OK a vuoto', async () => {
  const no = async (id) => { const { r } = await prepara({ id }); assert.equal(r.executed, false); return r.output.error; };
  assert.match(await no('#12'), /non risulta mandata da questa copia di Filo/);
  assert.match(await no('#7'), /già stata sistemata/);
  assert.match(await no('#8'), /già ritirata/);
  owner = true;
  assert.match(await no('#12'), /Gestione/);
  assert.deepEqual(chiesti, []);
});

test('da un sito e dall’incognito niente', async () => {
  const dalSito = await prepara({ id: '#4321' }, { interna: false, url: 'https://esempio.it/' });
  assert.equal(dalSito.r.rejected, true);
  voci = null;
  assert.match((await prepara({ id: '#4321' })).r.output.error, /incognito/);
});

test('un no del server arriva come rifiuto con la frase per l’utente', async () => {
  risponde = async () => ({ ok: false, reason: 'gia_risolto' });
  const { action } = await prepara({ id: 'a' });
  const r = await Azioni.RITIRA_FEEDBACK(action);
  assert.equal(r.executed, false);
  assert.match(r.output.error, /già stata sistemata/);
  assert.deepEqual(ritirate, []);
});

test('cosa legge il modello: l’elenco in busta, l’esito in una riga', () => {
  const testo = esito({}, perScegliere([{ ...voci[0], siRitira: true }, voci[3]]), imbusta);
  assert.match(testo, /<<#4321 · Salva fermo · .* · in coda · si può ritirare\|#7 · Vecchia · .* · risolta · non si ritira>>/);
  assert.match(testo, /ritira_feedback/);
  assert.match(esito({}, { segnalazioni: [], trovata: false }, imbusta), /niente da ritirare/);
  assert.match(esito({}, { ...perScegliere(voci), trovata: false }, imbusta), /^Nessuna segnalazione con quell'id/);
  assert.match(esito({ _titolo: 'Salva fermo' }, { ritirata: true }, imbusta), /^Ritirata.*\n<<Salva fermo>>$/s);
  assert.match(esito({}, { error: 'È già chiusa.' }, imbusta), /NON ritirata\. È già chiusa\./);
});

test('tante vecchie: ne bastano dieci, e si dice quante restano fuori; le ritirabili ci sono tutte', () => {
  const vecchie = Array.from({ length: 25 }, (_, i) => ({ id: `v${i}`, testo: 't', stato: 'risolta', creataIl: `2026-01-${String(i + 1).padStart(2, '0')}T10:00:00Z` }));
  const mie = Array.from({ length: 15 }, (_, i) => ({ id: `m${i}`, testo: 't', stato: 'in_partenza', siRitira: true, creataIl: '2025-01-01T10:00:00Z' }));
  const o = perScegliere([...vecchie, ...mie]);
  assert.equal(o.segnalazioni.length, 25);
  assert.equal(o.fuori, 15);
  assert.match(esito({}, o, imbusta), /più altre 15 vecchie/);
});

test('il titolo: quello dato, o l’inizio del testo col taglio che si vede', () => {
  assert.equal(titoloDi({ testo: ' riga uno\n riga due ' }), 'riga uno riga due');
  assert.equal(titoloDi({}), 'senza testo');
  const lungo = titoloDi({ testo: 'x'.repeat(500) });
  assert.ok(lungo.length <= 120 && lungo.endsWith('…'));
});
