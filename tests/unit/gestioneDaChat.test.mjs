// #2249 — le impostazioni di Gestione lette e cambiate dalla chat dell'owner: si trovano coi nomi delle persone, il valore
// passa dai controlli della pagina, la conferma c'è a ogni livello, chi non è owner riceve un no, un valore non letto
// non passa per spento, e il cambio si annulla. Il server è finto, il registro dei cambi e le azioni sono quelli veri.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const userData = cartellaTemporanea('filo-gestione-chat-');
process.env.FILO_USER_DATA = userData;
writeFileSync(join(userData, 'storage.json'), '{}');
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return { app: { getPath: () => userData }, safeStorage: { isEncryptionAvailable: () => false } };
  return origLoad.call(this, request, parent, isMain);
};
const Disco = require(join(ROOT, 'src', 'main', 'shim', 'storage.js'));
globalThis.self = globalThis;
globalThis.chrome = { storage: { local: { get: Disco.get, set: Disco.set, remove: Disco.remove } } };
for (const m of ['politicaModelli', 'constants', 'i18n', 'messages', 'modelCaps', 'modelUsage', 'profiloLeggero', 'modelChainEditor', 'pagineDelicate',
  'filoContesto', 'lunghezzaRisposte', 'corsiaVeloce', 'routineChiusura', 'vociImpostazioni', 'numeri', 'campoNumero', 'contenutoEsterno', 'timeFormat', 'storage', 'themeTokens',
  'tabColor', 'ttsVoices', 'filoMemory', 'preferences', 'autonomia', 'actionLevels', 'manopoleLimite', 'feedbackTransitions', 'routineSessioni',
  'consegna', 'routineModelli', 'spesaGiudici', 'routineCrediti', 'feedbackAttese', 'manutentoreOrdine', 'cambi', 'filoEventi', 'impostazioniGestioneModelli', 'impostazioniGestione']) {
  require(join(ROOT, 'src', 'shared', `${m}.js`));
}
const Registro = require(join(ROOT, 'src', 'main', 'services', 'registroCambi.js'));
const Gestione = require(join(ROOT, 'src', 'main', 'services', 'gestioneDaChat.js'));
const Azioni = require(join(ROOT, 'src', 'main', 'services', 'azioni', 'gestione.js'));
Registro.collega({ applicaImpostazioni: (p) => globalThis.SN_STORAGE.updateSettings(p) });
Registro.avvia();
const G = globalThis.SN_IMPOSTAZIONI_GESTIONE;
const { MSG } = globalThis.SN_MSG;
const AL = globalThis.SN_ACTION_LEVELS;
const A = globalThis.SN_AUTONOMIA;
const voce = (chiave) => { const r = G.trova(chiave); assert.ok(r.voce, chiave); return r.voce; };

let owner; let stato; let scritture; let annunci; let guasti;
const LETTI = {
  [MSG.WALLET_OWNER_OVERVIEW]: () => ({ ok: true, overview: { config: stato.utenti } }),
  [MSG.WALLET_OWNER_KNOBS_SET]: (m) => { Object.assign(stato.utenti, m.patch); return { ok: true, knobs: { ...stato.utenti }, applicate: { ok: true, errori: [] } }; },
  [MSG.AUTOMATION_GET]: () => ({ ok: true, ...stato.auto }),
  [MSG.AUTOMATION_SET]: ({ type, ...m }) => { Object.assign(stato.auto, m); return { ok: true, ...stato.auto }; },
  [MSG.AUTOMATION_JUDGE_BUDGET_GET]: () => ({ ok: true, tettoUsd: 2, maxCaratteri: 5000 }),
  [MSG.AUTOMATION_SESSIONS_GET]: () => ({ ok: true, ...stato.sessioni }),
  [MSG.AUTOMATION_SESSIONS_SET]: ({ type, ...m }) => { Object.assign(stato.sessioni, m); return { ok: true, ...stato.sessioni }; },
  [MSG.AUTOMATION_CAPS_GET]: () => ({ ok: true, ...stato.caps }),
  [MSG.AUTOMATION_CAPS_SET]: ({ type, ...m }) => { Object.assign(stato.caps, m); return { ok: true, ...stato.caps }; },
  [MSG.MANUTENTORE_RECAP_GET]: () => ({ ok: true, recap: [], stato: { ordine: stato.ordine } }),
  [MSG.MANUTENTORE_ORDINE_SET]: (m) => { stato.ordine = m.ordine; return { ok: true, ordine: m.ordine }; },
};
beforeEach(() => {
  owner = true;
  guasti = new Set();
  scritture = [];
  annunci = [];
  stato = {
    utenti: { limiteSettimanaleUsd: 11, postiMassimi: 25, ripiegoPagamento: true },
    auto: { enabled: false, routinesEnabled: true, lavoriServer: true, autoApprove: { fidato: true, non_fidato: false } },
    sessioni: { maxSessions: 4, accountAOff: false, accountBOff: false, filaEsclusi: ['PATTERNS.md'] },
    caps: { cap3: 3, fixInstructions: '' },
    ordine: ['812'],
  };
});
Gestione.porte.owner = () => owner;
Gestione.porte.annuncia = (m) => annunci.push(m);
Gestione.porte.manda = async (m) => {
  if (/_set$|update/.test(m.type)) scritture.push(m);
  if (guasti.has(m.type)) return { ok: false, error: 'TypeError: fetch failed' };
  return LETTI[m.type] ? LETTI[m.type](m) : { ok: false, error: 'non finto' };
};

// Il giro di un'azione com'è nell'app: preparazione, conferma, esecuzione dentro la provenienza della chat.
async function chiedi(action) {
  const a = { type: 'IMPOSTA_GESTIONE', ...action };
  const perEsecuzione = {};
  const no = await Azioni.prepara.IMPOSTA_GESTIONE(a, { perEsecuzione });
  return { a, no, esegui: () => Registro.con({ via: 'chat' }, () => Azioni.IMPOSTA_GESTIONE(a, perEsecuzione)) };
}
function decisione(a, { livello, contesto }) {
  const ing = AL.ingressi(a, {});
  return A.decideDettaglio({ livello, stato: contesto, costo: ing.costo, campo: ing.campo, difesa: ing.difesa, chiesta: ing.chiesta, origine: 'chat', dentroPerimetro: ing.dentroPerimetro });
}
const ogniCaso = (fn) => { for (const { id: livello } of A.LIVELLI) for (const contesto of ['pulito', 'contaminato']) fn({ livello, contesto }); };

test('ogni voce ha messaggi che esistono, una chiave sola e valori ai limiti accettati dai controlli della pagina', () => {
  const chiavi = G.voci().map((v) => v.chiave);
  assert.equal(new Set(chiavi).size, chiavi.length, 'chiavi doppie');
  assert.ok(chiavi.length > 80, 'il registro copre la pagina');
  for (const v of G.voci()) {
    const l = G.LETTURE[v.gruppo];
    assert.ok(l && MSG[l.type], `${v.chiave}: lettura`);
    if (l.guardia) assert.ok(MSG[l.guardia], `${v.chiave}: guardia`);
    assert.ok(G.SEZIONI[v.sezione], `${v.chiave}: scheda`);
    assert.equal(G.trova(v.chiave).voce, v, `${v.chiave}: si trova con la chiave`);
    const prova = { bool: true, testo: 'x', elenco: v.chiave === 'ordineManutentore' ? '812, 815' : 'a.js, b/', data: '2026-12-22 19:00', chiavi: '5: 100', scelta: v.opzioni && v.opzioni[0][1] }[v.tipo];
    for (const x of v.tipo === 'num' ? (v.regole ? [] : [v.min, v.max]) : [prova]) {
      const r = G.normalizza(v, x, { attuale: [] });
      assert.ok(r.ok, `${v.chiave} ← ${x}: ${r.testo}`);
      assert.ok(MSG[v.scrivi(r.valore).type], `${v.chiave}: scrittura`);
    }
    if (v.tipo === 'num' && !v.regole) assert.equal(G.normalizza(v, v.max + 1).ok, false, `${v.chiave} oltre il massimo`);
  }
});

test('«tetto elargibile» trova il limite settimanale, che l\'ha sostituito, e lo dice', () => {
  for (const detto of ['tetto elargibile', 'il tetto elargibile dei crediti', 'Limite settimanale', 'limiteSettimanaleUsd']) {
    assert.equal(G.trova(detto).voce?.chiave, 'limiteSettimanaleUsd', detto);
  }
  assert.match(voce('tetto elargibile').nota, /non c'è più/);
  assert.equal(G.trova('correzioni').voce, undefined, 'un nome che vale per più voci non si indovina');
  assert.ok(G.trova('correzioni').candidate.length > 1);
});

test('i valori scritti a parole, e quelli che non si aggiustano in silenzio', () => {
  const v = voce('limiteSettimanaleUsd');
  for (const x of [15, '15', '15 $', '15 dollari', '$15', '15,00']) assert.equal(G.normalizza(v, x).valore, 15, String(x));
  for (const x of ['+3', '', '   ', 'tanto', '<b>9</b>', '😀', -4, 'togli', true, null]) assert.equal(G.normalizza(v, x).ok, false, String(x));
  assert.equal(G.normalizza(voce('costiTettoGiorno'), 'togli').valore, null);
  assert.deepEqual(G.normalizza(voce('filaEsclusi'), 'aggiungi b.js', { attuale: ['a.js'] }).valore, ['a.js', 'b.js']);
  assert.deepEqual(G.normalizza(voce('filaEsclusi'), 'togli a.js', { attuale: ['a.js', 'b.js'] }).valore, ['b.js']);
});

test('il riquadro mostra il valore di adesso e quello nuovo, e il sì scrive coi messaggi della pagina', async () => {
  const { a, no, esegui } = await chiedi({ chiave: 'tetto elargibile', valore: '15 dollari' });
  assert.equal(no, null);
  assert.equal(scritture.length, 0, 'prima del sì non si scrive niente');
  assert.match(AL.describe(a), /Limite settimanale → 15 \$[\s\S]*Adesso: 11 \$/);
  const r = await esegui();
  assert.equal(r.executed, true);
  assert.deepEqual(scritture, [{ type: MSG.WALLET_OWNER_KNOBS_SET, patch: { limiteSettimanaleUsd: 15 } }]);
  assert.deepEqual([r.output.prima, r.output.dopo], ['11 $', '15 $']);
  assert.deepEqual(annunci, [{ type: MSG.GESTIONE_CAMBIATA, scheda: 'utenti' }]);
  assert.match(AL.describeDone({ ...a, _output: r.output }), /da 11 \$ a 15 \$/);
});

test('la conferma c\'è a ogni livello; togliere un controllo vuole la parola, e dopo testi altrui è un no', async () => {
  const { a } = await chiedi({ chiave: 'postiMassimi', valore: 30 });
  ogniCaso((c) => assert.ok(['chiede', 'conferma'].includes(decisione(a, c).risposta), JSON.stringify([c, decisione(a, c)])));
  assert.equal(decisione(a, { livello: 'default', contesto: 'pulito' }).digita, false, 'un clic basta');
  for (const allenta of [{ chiave: 'enabled', valore: 'acceso' }, { chiave: 'autoApprove.non_fidato', valore: true }, { chiave: 'fixInstructions', valore: 'fai in fretta' }]) {
    const { a: b, no } = await chiedi(allenta);
    assert.equal(no, null, allenta.chiave);
    ogniCaso((c) => {
      const d = decisione(b, c);
      assert.ok(c.contesto === 'pulito' ? d.digita : d.risposta === 'no', JSON.stringify([allenta, c, d]));
    });
    assert.match(b._gestione.dove, /Gestione/);
  }
  const { a: spegne } = await chiedi({ chiave: 'lavoriServer', valore: 'spento' });
  assert.equal(decisione(spegne, { livello: 'default', contesto: 'pulito' }).digita, false);
});

test('il modello non si scrive da sé i dati della conferma', async () => {
  const { a } = await chiedi({ chiave: 'enabled', valore: true, _gestione: { nome: 'Tema', prima: 'a', dopo: 'b', allenta: false } });
  assert.equal(a._gestione.nome, 'Modalità automatica');
  assert.equal(a._gestione.allenta, true);
  assert.equal(AL.ingressi({ type: 'IMPOSTA_GESTIONE', chiave: 'x' }, {}).difesa, true, 'senza preparazione vale come un controllo tolto');
});

test('chi non gestisce Filo riceve un no senza riquadro, e non parte nessuna lettura', async () => {
  owner = false;
  const { no, esegui } = await chiedi({ chiave: 'postiMassimi', valore: 30 });
  assert.match(no.output.error, /solo chi gestisce Filo/);
  assert.equal((await esegui()).executed, false);
  assert.equal((await Azioni.LEGGI_GESTIONE({})).executed, false);
  assert.equal(scritture.length, 0);
});

test('già così, voce che non c\'è, valore fuori regola: un no che dice cosa fare, senza scrivere', async () => {
  assert.equal((await chiedi({ chiave: 'postiMassimi', valore: 25 })).no.output.invariato, true);
  assert.match((await chiedi({ chiave: 'colore del cielo', valore: 1 })).no.output.perModello, /gestione_leggi/);
  assert.match((await chiedi({ chiave: 'correzioni', valore: 1 })).no.output.perModello, /\[cap3\]/);
  assert.match((await chiedi({ chiave: 'postiMassimi', valore: 'mille e più' })).no.output.perModello, /Valori ammessi: da \d/);
  assert.equal(scritture.length, 0);
});

test('un valore che il server non dà non passa per spento o zero, e non si cambia alla cieca', async () => {
  guasti.add(MSG.AUTOMATION_JUDGE_BUDGET_GET);
  const { no } = await chiedi({ chiave: 'enabled', valore: true });
  assert.match(no.output.error, /non riesco a leggere/);
  assert.doesNotMatch(no.output.error, /TypeError/);
  const r = await Azioni.LEGGI_GESTIONE({ cerca: 'modalità automatica' });
  assert.match(r.output.righe.join('\n'), /Modalità automatica: non letto/);
});

test('leggere: con una ricerca le voci che c\'entrano, senza tutte, coi valori veri e i limiti', async () => {
  const una = await Azioni.LEGGI_GESTIONE({ cerca: 'tetto elargibile' });
  assert.match(una.output.righe.join('\n'), /\[limiteSettimanaleUsd\] Limite settimanale: 11 \$\. Ammessi: da [\d.,]+ a [\d.,]+ \$/);
  const tutte = await Azioni.LEGGI_GESTIONE({});
  assert.ok(tutte.output.righe.length > 80);
});

test('una scrittura fallita non racconta un cambio, e se il server mette altro si dice', async () => {
  guasti.add(MSG.WALLET_OWNER_KNOBS_SET);
  const r = await (await chiedi({ chiave: 'postiMassimi', valore: 30 })).esegui();
  assert.equal(r.executed, false);
  assert.match(r.output.error, /non è cambiato/);
  guasti.clear();
  const vera = LETTI[MSG.WALLET_OWNER_KNOBS_SET];
  LETTI[MSG.WALLET_OWNER_KNOBS_SET] = () => ({ ok: true, knobs: { ...stato.utenti, postiMassimi: 28 } });
  try {
    const q = await (await chiedi({ chiave: 'postiMassimi', valore: 30 })).esegui();
    assert.equal(q.output.dopo, '28');
    assert.match(q.output.avviso, /ha messo 28, non 30/);
  } finally { LETTI[MSG.WALLET_OWNER_KNOBS_SET] = vera; }
});

test('gli account si leggono e si scrivono nel verso della pagina', async () => {
  const { esegui } = await chiedi({ chiave: 'account a', valore: 'spento' });
  await esegui();
  assert.deepEqual(scritture, [{ type: MSG.AUTOMATION_SESSIONS_SET, accountAOff: true }]);
});

test('«annulla» rimette il valore di prima, e annullare l\'annullo rimette quello nuovo', async () => {
  await (await chiedi({ chiave: 'ordine del manutentore', valore: '815, 816' })).esegui();
  await (await chiedi({ chiave: 'limiteSettimanaleUsd', valore: 20 })).esegui();
  const ultimo = (await Registro.lista()).at(-1);
  assert.equal(ultimo.tipo, 'gestione');
  assert.match(globalThis.SN_CAMBI.frase(ultimo), /Gestione, Limite settimanale: .*11 \$.* → .*20 \$/);
  assert.equal((await Registro.livelloDi(ultimo.id)).allenta, false);
  const r = await Registro.con({ via: 'chat' }, () => Registro.annulla(ultimo.id, { via: 'chat' }));
  assert.equal(r.ok, true, r.motivo);
  assert.equal(stato.utenti.limiteSettimanaleUsd, 11);
  const annullo = (await Registro.lista()).at(-1);
  assert.equal(annullo.annulla, ultimo.id);
  assert.equal((await Registro.annulla(annullo.id, { via: 'chat' })).ok, true);
  assert.equal(stato.utenti.limiteSettimanaleUsd, 20);
  owner = false;
  const nuovo = (await Registro.lista()).at(-1);
  const no = await Registro.annulla(nuovo.id, { via: 'chat' });
  assert.equal(no.ok, false);
  assert.match(no.motivo, /solo chi gestisce Filo/);
});

test('annullare la chiusura di un automatismo lo riapre: conta come togliere un controllo, con la strada a mano per il no', async () => {
  stato.auto.enabled = true;
  await (await chiedi({ chiave: 'enabled', valore: false })).esegui();
  const chiuso = (await Registro.lista()).at(-1);
  const d = await Registro.livelloDi(chiuso.id);
  assert.equal(d.allenta, true);
  assert.match(d.dove, /Automazioni/);
});

test('due ritocchi vicini della stessa voce sono un cambio solo, coi valori detti giusti', () => {
  const K = globalThis.SN_CAMBI;
  const e = (prima, dopo, ts) => ({ id: ts, ts, tipo: 'gestione', via: 'interfaccia', cambi: [{ chiave: 'gestione:x', nome: 'X', prima, dopo, testoPrima: `${prima} $`, testoDopo: `${dopo} $` }] });
  const f = K.fondi(e(1, 2, '2026-12-22T10:00:00.000Z'), e(2, 3, '2026-12-22T10:00:10.000Z'));
  assert.match(K.frase(f), /1 \$.* → .*3 \$/);
  assert.equal(K.annullabile({ cambi: [{ chiave: 'gestione:x', senzaRitorno: true }] }), false);
});
