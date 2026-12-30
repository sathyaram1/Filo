// #3267 — una riga di memoria cancellata per sempre non torna al modello dalle copie dei turni passati: giro di strumenti,
// esiti, storia della scheda, ragionamento, cose successe, fotografia del CONTESTO. Il resto del turno resta.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
for (const f of ['capabilities', 'constants', 'contenutoEsterno', 'chatArchive', 'filoEventi', 'filoApp', 'filoContesto', 'filoTrattoVivo',
  'cambi', 'actionLevels', 'actionTools', 'esitoAzione', 'sistema', 'filoState', 'filoAccaduti', 'urlNav']) require(`../../src/shared/${f}.js`);
globalThis.SN_CONST = { ...globalThis.SN_CONST, STORAGE_KEYS: { ...globalThis.SN_CONST.STORAGE_KEYS, FILO_CHATS: 'filo_chats' } };
globalThis.chrome = { storage: { local: { async get(k) { return { [k]: undefined }; }, async set() {}, async remove() {} } } };
globalThis.SN_DELICATE = { filtro: async () => () => false };
let memoria = {};
globalThis.SN_FILO_MEMORY = { getMemory: async () => memoria };

const { creaFilo } = require('../../src/main/services/ilFilo.js');
require('../../src/main/services/filoChats.js');
const Contesto = require('../../src/main/services/contestoFilo.js');

const Chats = globalThis.SN_FILO_CHATS;
const TV = globalThis.SN_TRATTO_VIVO;
const EV = globalThis.SN_FILO_EVENTI;
const CA = globalThis.SN_CHAT_ARCHIVE;
const TETTI = { giorni: 3, token: 100000 };
const MIN = 60000;
const RIGA = 'È vegetariano';
const ORA = Date.now();
const iso = (t) => new Date(t).toISOString();
const json = (x) => JSON.stringify(x);
const osserva = (azioni) => azioni.map((a) => `${a.type} ${a._confirmed ? 'CONFERMATA' : ''} ${json(a._output || a._righe || a.testo || '')}`).join('\n');

const cartelle = [];
after(() => { for (const c of cartelle) togliCartella(c); });
function azzera() {
  const cartella = cartellaTemporanea('memoria-turni-');
  cartelle.push(cartella);
  globalThis.SN_IL_FILO = creaFilo({ cartella });
  Contesto.dimentica(null);
  Contesto.azzeraAncore();
  memoria = { PROFILO: `Si chiama Marta\n${RIGA}`, PREFERENZE: '' };
}

const sezioni = () => TV.sezioniUtente({ sistema: 'linux', capacita: '', profilo: memoria.PROFILO, preferenze: '', stile: '', files: '(nessuno)', statoSezioni: [] });

async function chiedi(chat, testo, t, storia = []) {
  await Chats.append(chat, { role: 'user', text: testo, ts: iso(t) });
  const componi = () => Contesto.componi({ chatId: chat, userMessage: testo, storia, tetti: TETTI, osserva, incognito: false, ora: t + 1000 });
  let c = await componi();
  const f = Contesto.fotografa({ incognito: false, sezioni: sezioni(), ancora: c.ancora, durata: '1h', ora: t + 1000 });
  if (f.epoca !== c.epoca) c = await componi();
  const domanda = c.domanda({ stato: f.cambiate, epoca: f.epoca });
  return json([f.testo, c.messaggi, domanda]);
}

const LETTURA = () => ({ type: 'LEGGI_MEMORIA', _callId: 'l1', _executed: true, _output: { memoria: `CHI È:\nSi chiama Marta\n${RIGA}` } });
const giroDi = (a) => [
  { role: 'assistant', content: '', tool_calls: [{ id: a._callId, type: 'function', function: { name: a.type, arguments: '{}' } }] },
  { role: 'tool', tool_call_id: a._callId, content: `esito di ${a.type}: ${json(a._output || a._righe)}` },
];
async function rispondi(chat, t, { azioni = [], pensato = [], esiti = undefined } = {}) {
  const c = await Chats.append(chat, { role: 'filo', text: 'Ecco.', ts: iso(t), ...(esiti ? { esiti } : {}) });
  const { ts } = c.messages.at(-1);
  Contesto.ricordaEsiti(chat, ts, { azioni, reasoningDetails: pensato });
  Contesto.ricordaGiro(chat, ts, { messaggi: azioni.flatMap(giroDi), testo: 'Ecco.', reasoningDetails: pensato, azioni });
}
const cancella = async () => {
  memoria = { PROFILO: 'Si chiama Marta', PREFERENZE: '' };
  await Chats.dimenticaMemoria([RIGA]);
};

test('la memoria riletta in un turno passato perde la riga cancellata, in ogni scheda, e tiene il resto', async () => {
  azzera();
  const t0 = ORA - 60 * MIN;
  await chiedi('aa11', 'cosa sai di me?', t0);
  await rispondi('aa11', t0 + MIN, { azioni: [LETTURA()] });
  assert.ok((await chiedi('aa11', 'e poi?', t0 + 2 * MIN)).includes(RIGA), 'prima della cancellazione il modello la vede');
  await rispondi('aa11', t0 + 3 * MIN);
  await cancella();
  for (const [chat, storia] of [['bb22', []], ['aa11', [
    { role: 'user', text: 'cosa sai di me?' }, { role: 'filo', text: 'Ecco.', actions: [LETTURA()] },
    { role: 'user', text: 'e poi?' }, { role: 'filo', text: 'Ecco.', actions: [] },
  ]]]) {
    const visto = await chiedi(chat, `ancora ${chat}`, t0 + (chat === 'bb22' ? 4 : 6) * MIN, storia);
    assert.ok(!visto.includes(RIGA), `la riga torna nella chat ${chat}`);
    assert.ok(visto.includes(CA.RICORDO_CANCELLATO) && visto.includes('LEGGI_MEMORIA'), 'il turno racconta ancora la rilettura');
    await rispondi(chat, t0 + (chat === 'bb22' ? 5 : 7) * MIN);
  }
});

test('il sì arriva mentre Filo sta ancora rispondendo: il giro salvato dopo la cancellazione non la riporta', async () => {
  azzera();
  const t0 = ORA - 60 * MIN;
  await chiedi('aa11', 'dimentica per sempre che sono vegetariano', t0);
  await cancella();
  await rispondi('aa11', t0 + MIN, { azioni: [{ type: 'DIMENTICA', testo: 'vegetariano', per_sempre: true, _callId: 'd1', _righe: [RIGA], _confirm: { text: `• ${RIGA}` } }] });
  assert.ok(!(await chiedi('aa11', 'fatto?', t0 + 2 * MIN)).includes(RIGA));
});

test('un ragionamento che nomina la riga esce intero, uno che non la nomina resta', async () => {
  azzera();
  const t0 = ORA - 60 * MIN;
  await chiedi('aa11', 'una ricetta', t0);
  await rispondi('aa11', t0 + MIN, { pensato: [{ type: 'reasoning.text', text: `L'utente è vegetariano, dalla memoria: niente carne.` }] });
  await chiedi('aa11', 'e un dolce', t0 + 2 * MIN);
  await rispondi('aa11', t0 + 3 * MIN, { pensato: [{ type: 'reasoning.text', text: 'Un dolce semplice.' }] });
  assert.ok((await chiedi('aa11', 'grazie', t0 + 4 * MIN)).includes('niente carne'));
  await rispondi('aa11', t0 + 5 * MIN);
  await cancella();
  const visto = await chiedi('aa11', 'altro', t0 + 6 * MIN);
  assert.ok(!visto.includes('niente carne'), 'il ragionamento con la riga torna al modello');
  assert.ok(visto.includes('Un dolce semplice.'), 'è sparito anche un ragionamento che non c\'entra');
});

test('tolta e poi cancellata dal quaderno: né le cose successe né la fotografia da ferma la riportano', async () => {
  azzera();
  const t0 = ORA - 60 * MIN;
  await chiedi('aa11', 'ciao', t0);
  await rispondi('aa11', t0 + MIN);
  await globalThis.SN_IL_FILO.transazione((t) => t.scrivi([t.evento(EV.TIPI.AZIONE, {
    nome: 'DIMENTICA', parametri: { modulo: 'PROFILO', riga: RIGA }, esito: { eseguita: true, fatto: `Dimenticato: «${RIGA}»` },
  }, { autore: 'utente', ts: iso(t0 + 2 * MIN) })]));
  assert.ok((await chiedi('aa11', 'e ora?', t0 + 3 * MIN)).includes(RIGA));
  await rispondi('aa11', t0 + 4 * MIN);
  await cancella();
  const m = { chat: 'aa11', ts: iso(t0 + 3 * MIN), role: 'user' };
  assert.ok(Contesto.preamboloPerCompattare(m).testo.includes('DIMENTICA'), 'la cosa successa resta');
  assert.ok(!Contesto.preamboloPerCompattare(m).testo.includes(RIGA), 'chi compatta da fermo la rilegge');
  for (const k of ['testo', 'perCompattare']) assert.ok(!Contesto.ultimaFotografia(false)[k].includes(RIGA), `la fotografia tenuta la riporta (${k})`);
  assert.ok(!(await chiedi('aa11', 'altro', t0 + 5 * MIN)).includes(RIGA));
});

test('un sì dato dopo il turno (una lezione scritta) non riporta la riga dalla domanda in cui era entrato', async () => {
  azzera();
  const t0 = ORA - 60 * MIN;
  const lezione = { type: 'SALVA_LEZIONE', testo: RIGA, _callId: 's1', _confirm: { text: RIGA } };
  await chiedi('aa11', 'ricordalo', t0);
  await rispondi('aa11', t0 + MIN, { azioni: [lezione] });
  const storia = [{ role: 'user', text: 'ricordalo' }, { role: 'filo', text: 'Ecco.', actions: [{ ...lezione, _confirmed: true, _executed: true }] }];
  assert.match(await chiedi('aa11', 'ok', t0 + 2 * MIN, storia), /Dopo la tua risposta[^"]*SALVA_LEZIONE CONFERMATA/);
  await rispondi('aa11', t0 + 3 * MIN);
  await cancella();
  const visto = await chiedi('aa11', 'altro', t0 + 4 * MIN, [...storia, { role: 'user', text: 'ok' }, { role: 'filo', text: 'Ecco.', actions: [] }]);
  assert.ok(!visto.includes(RIGA));
  assert.match(visto, /SALVA_LEZIONE CONFERMATA/);
});

// #1783.1 — la domanda del popup ripete la riga dentro una frase: cancellata dopo, non torna dal racconto dell'OK fallito.
test('un sì finito male su una lezione non riporta la riga cancellata dopo', async () => {
  azzera();
  const t0 = ORA - 60 * MIN;
  const lezione = { type: 'SALVA_LEZIONE', testo: RIGA, _callId: 's1', _confirm: { text: RIGA } };
  await chiedi('aa11', 'ricordalo', t0);
  await rispondi('aa11', t0 + MIN, { azioni: [lezione] });
  const { _confirm, ...senza } = lezione;
  const fallita = { ...senza, _rispostaDopo: true, _executed: false, _rigaChiesta: `Ricordare «${RIGA}» per sempre?` };
  const storia = [{ role: 'user', text: 'ricordalo' }, { role: 'filo', text: 'Ecco.', actions: [fallita] }];
  assert.match(await chiedi('aa11', 'ok', t0 + 2 * MIN, storia), /ha dato l'OK[^"]*NON riuscita: Ricordare «È vegetariano»/);
  await rispondi('aa11', t0 + 3 * MIN);
  await cancella();
  const visto = await chiedi('aa11', 'altro', t0 + 4 * MIN, [...storia, { role: 'user', text: 'ok' }, { role: 'filo', text: 'Ecco.', actions: [] }]);
  assert.ok(!visto.includes(RIGA), 'la riga cancellata è tornata al modello');
  assert.match(visto, /ha dato l'OK[^"]*NON riuscita: /);
});

test('fatta ricordare di nuovo, la riga è memoria viva e non si toglie più', async () => {
  azzera();
  const t0 = ORA - 60 * MIN;
  await cancella();
  memoria = { PROFILO: `Si chiama Marta\n- ${RIGA}`, PREFERENZE: '' };
  await chiedi('aa11', 'cosa sai di me?', t0);
  await rispondi('aa11', t0 + MIN, { azioni: [LETTURA()] });
  assert.ok((await chiedi('aa11', 'e poi?', t0 + 2 * MIN)).includes(`esito di LEGGI_MEMORIA`), 'il giro del turno resta com\'era');
});

test('la riga d\'archivio accorciata e quella di un\'azione che non è di memoria', () => {
  const lunga = 'Segue una dieta vegetariana senza lattosio da quando ha compiuto trent\'anni';
  const voce = { type: 'SALVA_LEZIONE', esito: 'fatta', riga: `Memorizzato · ${lunga.slice(0, 60)}…`, parti: ['x'] };
  assert.deepEqual(CA.senzaRicordi(voce, [lunga]), { type: 'SALVA_LEZIONE', esito: 'fatta', riga: CA.RICORDO_CANCELLATO });
  const altra = { type: 'SALVA_LEZIONE', esito: 'fatta', riga: 'Memorizzato · Ama il tè' };
  assert.equal(CA.senzaRicordi(altra, [lunga]), altra);
  const pagina = { type: 'LEGGI_PAGINA', _output: { testo: RIGA } };
  assert.equal(CA.senzaRicordi(pagina, [RIGA]), pagina);
});
