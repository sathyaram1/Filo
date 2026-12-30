// #2249 — le impostazioni di Gestione lette e cambiate dalla chat dell'owner: si trovano coi nomi delle persone, il valore
// passa dai controlli della pagina, la conferma c'è a ogni livello, chi non è owner riceve un no, un valore non letto
// non passa per spento, e il cambio si annulla. Il server è finto, il registro dei cambi e le azioni sono quelli veri.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { caricaModuli, service } from '../helpers/gestioneDaChat.mjs';

caricaModuli();
const Registro = service('registroCambi.js');
const Gestione = service('gestioneDaChat.js');
const Azioni = service('azioni/gestione.js');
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
  [MSG.AUTOMATION_JUDGE_BUDGET_GET]: () => ({ ok: true, tettoUsd: 2, maxCaratteri: 5000, settimanaUsd: 20 }),
  [MSG.AUTOMATION_JUDGE_BUDGET_SET]: ({ type, ...m }) => ({ ok: true, tettoUsd: 2, maxCaratteri: 5000, settimanaUsd: 20, ...m }),
  [MSG.COSTI_MODELLI_GET]: () => ({
    ok: true, righe: [{ nome: 'giudice 1', settimana: { chiamate: 9, chiave: 4.1 } }, { nome: 'riassunto', settimana: { chiamate: 2, chiave: 0.3 } }],
    conto: { settimana: { spesa: 4.4 }, proiezione: 12 },
  }),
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
    const prova = { bool: true, testo: 'x', elenco: { ordineManutentore: '812, 815', versioniRitirate: 'ritira 0.3.12' }[v.chiave] || 'a.js, b/', data: '2026-12-22 19:00', chiavi: '5: 100', scelta: v.opzioni && v.opzioni[0][1], modelli: 'autore/modello' }[v.tipo];
    for (const x of v.tipo === 'num' ? (v.regole ? [] : [v.min, v.max]) : [prova]) {
      const r = G.normalizza(v, x, { attuale: [], risposta: {} });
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

test('la soglia del conto Google si trova, prende euro e centesimi, e si toglie (#2824)', async () => {
  for (const detto of ['soglia Google', 'la soglia del conto Google', 'Soglia Google, €/giorno', 'googleSogliaGiorno']) assert.equal(G.trova(detto).voce?.chiave, 'googleSogliaGiorno', detto);
  assert.equal(G.trova('allarme di spesa').voce?.chiave, 'costiTettoGiorno', 'quella in dollari resta la sua');
  const v = voce('googleSogliaGiorno');
  for (const x of [2.5, '2,5', '2.5', '2,5 €', '€ 2,50', '2,5 euro', '2,5 EUR']) assert.equal(G.normalizza(v, x).valore, 2.5, String(x));
  for (const x of ['2,555', '0', -1, '2,5 $', 'poco']) assert.equal(G.normalizza(v, x).ok, false, String(x));
  stato.caps.googleSogliaGiorno = null;
  const { a, esegui } = await chiedi({ chiave: 'soglia google', valore: '2,5 euro' });
  assert.match(AL.describe(a), /Soglia Google, €\/giorno → 2,5 €[\s\S]*Adesso: nessuna soglia, nessun allarme/);
  assert.equal((await esegui()).output.dopo, '2,5 €');
  await (await chiedi({ chiave: 'soglia google', valore: 'togli' })).esegui();
  assert.deepEqual(scritture, [{ type: MSG.AUTOMATION_CAPS_SET, googleSogliaGiorno: 2.5 }, { type: MSG.AUTOMATION_CAPS_SET, googleSogliaGiorno: false }]);
});

test('il budget dei giudici si cambia a parole, e la spesa della settimana si legge posto per posto (#3435)', async () => {
  const { a, esegui } = await chiedi({ chiave: 'budget dei giudici', valore: '30 dollari' });
  assert.match(AL.describe(a), /Budget dei modelli del server[^\n]* → 30 \$[\s\S]*Adesso: 20 \$/);
  assert.equal((await esegui()).output.dopo, '30 $');
  assert.deepEqual(scritture, [{ type: MSG.AUTOMATION_JUDGE_BUDGET_SET, settimanaUsd: 30 }]);
  const leggi = async () => (await Azioni.LEGGI_GESTIONE({ cerca: 'spesa giudici settimana' })).output.righe.join('\n');
  assert.match(await leggi(), /Speso questa settimana: 4,40 \$, previsto a domenica: 12,00 \$\. giudice 1: 4,10 \$; riassunto: 0,30 \$/);
  guasti.add(MSG.COSTI_MODELLI_GET);
  assert.match(await leggi(), /La spesa non si è letta/);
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

test('il tasto «annulla» che toglie un controllo chiede la parola, come la chat: senza, non scrive niente', async () => {
  stato.auto.enabled = true;
  await (await chiedi({ chiave: 'enabled', valore: false })).esegui();
  const chiuso = (await Registro.lista()).at(-1);
  scritture = [];
  const r = await Registro.annulla(chiuso.id, { via: 'interfaccia' });
  assert.equal(r.motivo, 'conferma');
  assert.match(r.conferma.text, /un controllo in meno[\s\S]*Modalità automatica/);
  assert.deepEqual([scritture, stato.auto.enabled], [[], false]);
  assert.equal((await Registro.annulla(chiuso.id, { via: 'interfaccia', confermato: true })).ok, true);
  assert.equal(stato.auto.enabled, true);
  // Richiudere, invece, è rimettere un controllo: un clic basta.
  const riaperto = (await Registro.lista()).at(-1);
  assert.equal((await Registro.annulla(riaperto.id, { via: 'interfaccia' })).ok, true);
  assert.equal(stato.auto.enabled, false);
});

test('un numero che prima non c\'era non si annulla, e il perché non parla di segreti', async () => {
  delete stato.caps.cap3;
  LETTI[MSG.AUTOMATION_CAPS_GET] = () => ({ ok: true, cap3: null, ...stato.caps });
  await (await chiedi({ chiave: 'cap3', valore: 4 })).esegui();
  const id = (await Registro.lista()).at(-1).id;
  const [v] = await Registro.leggi([id]);
  assert.equal(v.annullabile, false);
  assert.match(v.perche, /non c'era/);
  assert.doesNotMatch(v.perche, /segreto/);
  assert.equal((await Registro.tutti()).find((x) => x.id === id).perche, v.perche);
  assert.match((await Registro.annulla(id, { via: 'chat' })).motivo, /non c'era/);
});

test('due ritocchi vicini della stessa voce sono un cambio solo, coi valori detti giusti', () => {
  const K = globalThis.SN_CAMBI;
  const e = (prima, dopo, ts) => ({ id: ts, ts, tipo: 'gestione', via: 'interfaccia', cambi: [{ chiave: 'gestione:x', nome: 'X', prima, dopo, testoPrima: `${prima} $`, testoDopo: `${dopo} $` }] });
  const f = K.fondi(e(1, 2, '2026-12-22T10:00:00.000Z'), e(2, 3, '2026-12-22T10:00:10.000Z'));
  assert.match(K.frase(f), /1 \$.* → .*3 \$/);
  assert.equal(K.annullabile({ cambi: [{ chiave: 'gestione:x', senzaRitorno: true }] }), false);
});
