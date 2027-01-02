// #2249 — ogni impostazione di Gestione offerta alla chat legge e scrive il campo suo, e la pagina non ne ha che la chat
// non conosca. La tabella dice a mano dove sta ogni valore nella risposta vera e com'è il messaggio della pagina: copiarla
// dal codice la renderebbe sempre verde.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { caricaModuli, service, ROOT } from '../helpers/gestioneDaChat.mjs';

caricaModuli();
const Gestione = service('gestioneDaChat.js');
const Azioni = service('azioni/gestione.js');
service('registroCambi.js').avvia();
const G = globalThis.SN_IMPOSTAZIONI_GESTIONE;
const { MSG } = globalThis.SN_MSG;
const voce = (k) => { const v = G.voci().find((x) => x.chiave === k); assert.ok(v, k); return v; };
const chiaviDi = (vv) => vv.map((v) => v.chiave);

// ── La tabella ───────────────────────────────────────────────────────────────
// `dove`: il percorso del valore nella risposta; `grezzo`: il valore come sta lì, se non è quello della voce; `manda`:
// il messaggio che scrive il valore `x`, con `r` la risposta letta subito prima.
const RIGIRATI = { accountA: 'accountAOff', accountB: 'accountBOff', riservati: 'riservatiOff' };
const semplice = (type) => (k) => ({ dove: [k], manda: (x) => ({ type, [k]: x }) });
const coda = (k) => k.slice(k.indexOf('.') + 1);
const mappa = (campo, k) => ({ dove: ['config', campo, k], manda: (x, r) => ({ type: 'DEFAULTS_UPDATE', config: { [campo]: { ...r.config[campo], [k]: x } } }) });
const TABELLA = {
  utenti: (k) => ({ dove: ['overview', 'config', k], manda: (x) => ({ type: 'WALLET_OWNER_KNOBS_SET', patch: { [k]: x } }) }),
  routine: semplice('AUTOMATION_SET'),
  ingresso: (k) => (k === 'enabled' ? semplice('AUTOMATION_SET')(k) : { dove: ['autoApprove', coda(k)], manda: (x) => ({ type: 'AUTOMATION_SET', autoApprove: { [coda(k)]: x } }) }),
  sessioni: (k) => (RIGIRATI[k]
    ? { dove: [RIGIRATI[k]], grezzo: (x) => !x, manda: (x) => ({ type: 'AUTOMATION_SESSIONS_SET', [RIGIRATI[k]]: !x }) }
    : semplice('AUTOMATION_SESSIONS_SET')(k)),
  manutentore: () => ({ dove: ['stato', 'ordine'], manda: (x) => ({ type: 'MANUTENTORE_ORDINE_SET', ordine: x }) }),
  bilanci: semplice('AUTOMATION_CAPS_SET'),
  classi: (k) => {
    const [, classe, campo] = k.split('.');
    return { dove: ['classi', classe, campo], manda: (x) => ({ type: 'AUTOMATION_CLASSI_SET', classe, campo, valore: x }) };
  },
  fasi: (k) => {
    const [, ruolo, campo] = k.split('.');
    return { dove: ['roleModels', ruolo, campo], manda: (x) => ({ type: 'AUTOMATION_ROLE_MODELS_SET', ruolo, campo, valore: x }) };
  },
  giudici: semplice('AUTOMATION_JUDGE_BUDGET_SET'),
  tempoGiudici: () => ({ dove: ['models', 'judgeTimeoutMs'], grezzo: (s) => s * 1000, manda: (s) => ({ type: 'SUPPORT_MODELS_UPDATE', judgeTimeoutMs: s * 1000 }) }),
  crediti: (k) => ({ dove: ['numeri', k], manda: (x) => ({ type: 'ROUTINE_CREDITI_SET', [k]: x }) }),
  redteam: () => ({ dove: ['openToAll'], manda: (x) => ({ type: 'REDTEAM_OPEN_SET', openToAll: x }) }),
  tentativi: (k) => ({ dove: [coda(k)], manda: (x) => ({ type: 'REDTEAM_LIMITI', [coda(k)]: x }) }),
  bacheca: () => ({ dove: ['openToAll'], manda: (x) => ({ type: 'IN_PAUSA_SET', nome: 'bacheca', openToAll: x }) }),
  mazzi: () => ({ dove: ['openToAll'], manda: (x) => ({ type: 'IN_PAUSA_SET', nome: 'mazzi', openToAll: x }) }),
  versioni: () => ({ dove: ['ritirate'], manda: () => ({ type: 'VERSIONI_RITIRATE_SET', versione: '0.3.12', ritirata: true }) }),
  supporto: (k) => ({ dove: ['models', coda(k)], manda: (x) => ({ type: 'SUPPORT_MODELS_UPDATE', models: { [coda(k)]: x } }) }),
  chiusura: (k) => ({
    dove: ['slots', globalThis.SN_ROUTINE_CHIUSURA.SLOT.indexOf(coda(k)), 'testo'],
    manda: (x) => ({ type: 'ROUTINE_CHIUSURA_SET', slot: coda(k), testo: x }),
  }),
  predefiniti: (k) => {
    const [gruppo] = k.split('.');
    if (gruppo === 'modello') return mappa('models', coda(k));
    if (gruppo === 'leggera') return mappa('profiloLeggero', coda(k));
    if (gruppo === 'contesto') return mappa('contestoFilo', coda(k));
    if (gruppo === 'lunghezza') return mappa('lunghezzaRisposte', coda(k));
    if (gruppo === 'corsia') return { dove: ['config', 'corsiaVeloce', 'soglia'], grezzo: (p) => p / 100, manda: (p) => ({ type: 'DEFAULTS_UPDATE', config: { corsiaVeloce: { soglia: p / 100 } } }) };
    if (gruppo === 'providerSort') return { dove: ['config', 'providerSort'], manda: (x) => ({ type: 'DEFAULTS_UPDATE', config: { providerSort: x } }) };
    if (gruppo === 'delicate') return mappa('sitiDelicati', coda(k));
    assert.equal(k, 'fornitoriEsclusi');
    return {
      dove: ['config', 'excludedProviders'],
      manda: (x) => ({ type: 'DEFAULTS_UPDATE', config: { excludedProviders: x, excludedProviderReasons: x.map((name) => (name === 'dopo.it' ? { name, kind: 'privacy', note: 'tiene i testi' } : { name, kind: '', note: '' })) } }),
    };
  },
};

// Due valori diversi per voce: tutte le altre del gruppo tengono il primo, quella in prova prende il secondo.
function coppia(v) {
  switch (v.tipo) {
    case 'num': { const [a, b] = v.regole ? [3, 7] : [v.min, v.max]; return [a, b]; }
    case 'bool': return [false, true];
    case 'scelta': return [v.opzioni.at(-1)[0], v.opzioni.at(-2)[0]];
    case 'elenco': return { ordineManutentore: [['811'], ['812', '815']], versioniRitirate: [['0.3.11'], ['0.3.12', '0.3.11']] }[v.chiave] || [['prima.it'], ['prima.it', 'dopo.it']];
    case 'data': return [Date.UTC(2026, 11, 1, 18), Date.UTC(2026, 11, 2, 8)];
    case 'chiavi': return [[{ rinnovoGiorno: 1, importoUsd: 10 }], [{ rinnovoGiorno: 5, importoUsd: 100 }]];
    default: return ['primo/modello', 'secondo/modello'];
  }
}
function metti(o, dove, x) {
  let q = o;
  dove.slice(0, -1).forEach((k, i) => { q[k] = q[k] ?? (typeof dove[i + 1] === 'number' ? [] : {}); q = q[k]; });
  q[dove.at(-1)] = x;
}
const cella = (v) => TABELLA[v.gruppo](v.chiave);
function rispostaDi(gruppo, inProva) {
  const r = { ok: true };
  if (gruppo === 'chiusura') r.slots = globalThis.SN_ROUTINE_CHIUSURA.SLOT.map((slot) => ({ slot }));
  if (gruppo === 'predefiniti') r.config = { modelRegistry: {}, sitiDelicatiDiSerie: {}, excludedProviderReasons: [{ name: 'dopo.it', kind: 'privacy', note: 'tiene i testi' }] };
  for (const v of G.voci().filter((x) => x.gruppo === gruppo)) {
    const { dove, grezzo = (x) => x } = cella(v);
    metti(r, dove, grezzo(coppia(v)[v === inProva ? 1 : 0]));
  }
  return r;
}

test('ogni voce legge il suo campo, non quello accanto, e manda il messaggio della pagina', () => {
  const gruppi = new Set(G.voci().map((v) => v.gruppo));
  assert.deepEqual([...gruppi].filter((g) => !TABELLA[g]), [], 'un gruppo nuovo vuole la sua riga nella tabella');
  for (const v of G.voci()) {
    const [altro, suo] = coppia(v);
    assert.notDeepEqual(altro, suo, `${v.chiave}: la prova non distinguerebbe niente`);
    const r = rispostaDi(v.gruppo, v);
    assert.deepEqual(G.valoreIn(v, r), suo, `${v.chiave}: valore letto`);
    for (const x of G.voci().filter((y) => y.gruppo === v.gruppo && y !== v)) assert.deepEqual(G.valoreIn(x, r), coppia(x)[0], `${v.chiave} non deve cambiare ${x.chiave}`);
    assert.notEqual(G.dillo(v, suo), '—', v.chiave);
    assert.equal(G.valoreIn(v, { ok: true }), undefined, `${v.chiave}: una risposta senza il campo è «non letto»`);
    assert.equal(G.valoreIn(v, { ...r, letto: false }), undefined, `${v.chiave}: una copia di ripiego è «non letto»`);
    // Si scrive partendo dallo stato di prima: le altre voci di una mappa intera ci restano.
    const prima = rispostaDi(v.gruppo, null);
    assert.deepEqual(v.scrivi(suo, prima, altro), cella(v).manda(suo, prima), `${v.chiave}: messaggio scritto`);
  }
});

// ── La pagina e la chat ──────────────────────────────────────────────────────
const HTML = readFileSync(join(ROOT, 'src/pages/manage/manage.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
const senzaTag = (h) => h.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const pannelli = [...HTML.matchAll(/id="panel-([a-z]+)"/g)].map((m, i, tutti) => ({ id: m[1], html: HTML.slice(m.index, tutti[i + 1]?.index) }));
const pannello = (id) => pannelli.find((p) => p.id === id).html;

// Controllo della pagina → voce della chat. `dentro`: l'etichetta vale dentro il riquadro di un account o di un tema, e
// la voce la dice per intero («Riserva» → «Riserva dell'account A»).
const CONTROLLI = {
  stats: {
    mgRtOpenToggle: 'aperto.redteam', 'mgRtTetto-perUserDay': 'redteam.perUserDay', 'mgRtTetto-globalDay': 'redteam.globalDay',
    'mgIpToggle-bacheca': 'aperto.bacheca', 'mgIpToggle-mazzi': 'aperto.mazzi', mgVrNumero: 'versioniRitirate',
  },
  crediti: {
    mgCrRiservaA: 'riservaA', mgCrRinnovoA: 'rinnovoA', mgCrTettoB: 'tettoB', mgCrRinnovoB: 'rinnovoB', mgCrTaratura: 'usdPer100', mgCrProvaFino: 'provaFino',
  },
  automation: {
    mgRoutinesToggle: 'routinesEnabled', mgAutoToggle: 'enabled', mgAutoApproveFidato: 'autoApprove.fidato', mgAutoApproveNonFidato: 'autoApprove.non_fidato',
    mgLavoriServer: 'lavoriServer', mgManutentoreAcceso: 'manutentoreAcceso', mgCostiTetto: 'costiTettoGiorno', mgGoogleSoglia: 'googleSogliaGiorno', mgFilaAccesa: 'filaAccesa',
    mgFilaTetto: 'filaTetto', mgFilaSoglia: 'filaSogliaIncagliatoOre', mgFilaEsclusi: 'filaEsclusi', mgRiservati: 'riservati', mgRiservatiTetto: 'riservatiTetto',
    mgMaxSessions: 'maxSessions', mgPriorityAccount: 'priorityAccount', mgAccountA: 'accountA', mgAccountB: 'accountB', mgCap3: 'cap3', mgCap2: 'cap2',
    mgCap1: 'cap1', mgTettoVerifiche: 'tettoVerifiche', mgFixInstructions: 'fixInstructions', mgJudgeTimeout: 'judgeTimeoutSecondi', mgJudgeBudget: 'tettoUsd', mgJudgeChars: 'maxCaratteri', mgModelBudget: 'settimanaUsd',
    mgChiusuraTesto: 'domandaFine.tutti', mgOrdineNumeri: 'ordineManutentore',
  },
  utenti: {},
  partenze: {},
  predefiniti: {
    providerSort: 'providerSort', contestoGiorni: 'contesto.giorni', contestoToken: 'contesto.token', contestoSoglia: 'contesto.soglia', contestoEsito: 'contesto.esito',
    contestoBudget: 'contesto.budget', contestoMemoria: 'contesto.memoria', contestoIndice: 'contesto.indice', contestoCache: 'contesto.cache',
    lunghezzaConversazioni: 'lunghezza.conversazioni', lunghezzaTesti: 'lunghezza.testi', lunghezzaBrevi: 'lunghezza.brevi', corsiaSoglia: 'corsia.soglia',
  },
};
const SEGRETO = 'un segreto: non passa da una conversazione';
const OGGETTO = 'crea un oggetto (un codice, un compito, una chiave), non è un\'impostazione con un valore';
const CONTROLLI_FUORI = {
  mgParola: SEGRETO, mgChiaveNome: OGGETTO, mgChiavePotere: OGGETTO, mgChiaveDescr: OGGETTO, mgSmKeyOpenrouter: SEGRETO, mgChiusuraSlotNuovo: 'il nome di un compito ricorrente: la sua domanda si scrive col compito',
  ownerInviteCount: OGGETTO, apiKey: SEGRETO, apiKeyTavily: SEGRETO, apiKeySafebrowse: SEGRETO,
  pzCerca: 'cerca fra le partenze, che la chat cambia con impostazioni(per_tutti): tests/unit/partenzeChat.test.mjs',
};
// Le schede dove i campi filtrano, cercano, rispondono o creano, e non tengono un valore di Filo.
const SCHEDE_FUORI = ['list', 'domande', 'fbstats', 'compiti', 'ricorrenti', 'log', 'contatori', 'app'];

function controlliDi(html) {
  const out = new Map();
  for (const m of html.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
    const attr = (a) => (new RegExp(`\\b${a}="([^"]*)"`).exec(m[2]) || [])[1];
    const id = attr('id') || attr('name');
    const c = out.get(id) || { id, etichetta: '', scelte: [] };
    if (attr('type') === 'radio') c.scelte.push([attr('value') || '', senzaTag(html.slice(m.index + m[0].length).split(/<\/label>|<span class="mg-auto-choice-stima/)[0])]);
    const lab = attr('id') && new RegExp(`<label[^>]*for="${id}"[^>]*>([\\s\\S]*?)</label>`).exec(html);
    if (lab) c.etichetta = senzaTag(lab[1]);
    out.set(id, c);
  }
  return [...out.values()];
}

test('sentinella: ogni controllo di Gestione ha la sua voce per la chat, o dice perché non ce l\'ha', () => {
  const schede = pannelli.map((p) => p.id);
  assert.deepEqual(schede.filter((id) => !CONTROLLI[id] && !SCHEDE_FUORI.includes(id)), [], 'una scheda nuova: ha impostazioni?');
  for (const id of [...Object.keys(CONTROLLI), ...SCHEDE_FUORI]) assert.ok(schede.includes(id), `la scheda ${id} non c'è più`);
  const visti = new Set();
  for (const [scheda, def] of Object.entries(CONTROLLI)) {
    for (const c of controlliDi(pannello(scheda))) {
      visti.add(c.id);
      if (CONTROLLI_FUORI[c.id]) continue;
      assert.ok(def[c.id], `Gestione, ${scheda}: #${c.id} non ha una voce in src/shared/impostazioniGestione.js, la chat non saprebbe né leggerla né cambiarla`);
      const v = voce(def[c.id]);
      assert.equal(v.sezione, scheda, c.id);
      const nomi = [v.nome, ...(v.alias || [])].map((n) => n.toLowerCase());
      const e = c.etichetta.toLowerCase();
      const dentro = scheda === 'crediti' && v.nome.toLowerCase().startsWith(e);
      if (e) assert.ok(nomi.includes(e) || dentro, `#${c.id}: in pagina si chiama «${c.etichetta}», per la chat ${nomi.join(' / ')}`);
      if (c.scelte.length) assert.deepEqual(v.opzioni.map(([x, n]) => [x, n]), c.scelte, `#${c.id}: le scelte della chat sono quelle della pagina`);
    }
    for (const id of Object.keys(def)) assert.ok(visti.has(id), `${scheda}: #${id} non è più nella pagina`);
  }
  for (const id of Object.keys(CONTROLLI_FUORI)) assert.ok(visti.has(id), `#${id} non è più nella pagina`);
});

test('sentinella: i modelli dei giudici e i valori di partenza dei crediti sono quelli scritti in pagina', () => {
  const slot = [...pannello('automation').matchAll(/data-slot="([^"]+)">\s*<label[^>]*>([\s\S]*?)<\/label>/g)].map((m) => [m[1], senzaTag(m[2])]);
  assert.ok(slot.length > 5);
  for (const [id, nome] of slot) assert.equal(voce(`giudice.${id}`).nome, `Modello di «${nome}»`);
  assert.equal(G.voci().filter((v) => v.gruppo === 'supporto').length, slot.length);
  for (const [k, id] of [['rinnovoA', 'mgCrRinnovoA'], ['rinnovoB', 'mgCrRinnovoB']]) {
    const title = new RegExp(`for="${id}"\\s+title="([^"]+)"`).exec(HTML)[1];
    assert.ok(title.includes(G.dillo(voce(k), null)), `${k}: «${G.dillo(voce(k), null)}» non è quello che dice la pagina: ${title}`);
  }
});

// I canali con cui le pagine di Gestione scrivono. Quelli che la chat non manda dicono perché.
const CANALI_FUORI = {
  PAROLA_OWNER_SALVA: SEGRETO, PAROLA_OWNER_TOGLI: SEGRETO, ROUTINE_CHIAVE_IMPOSTA: SEGRETO, ROUTINE_CHIAVE_CREA: OGGETTO, ROUTINE_CHIAVE_REVOCA: OGGETTO, WALLET_OWNER_INVITES: OGGETTO,
  WALLET_OWNER_LIMITE_PERSONALE: 'il limite di una persona sola, scelta nell\'elenco', WALLET_OWNER_APPLICA_MANOPOLE: 'riprova quello che il salvataggio non è riuscito ad applicare',
  ROUTINE_CREDITI_RESET: 'segna un azzeramento appena fatto su claude.ai, non un valore', MODELLI_CAMBI_ANNULLA: 'l\'annullo del registro della pagina: la chat ha il suo',
  AUTOMATION_PAUSE_TOGLI: 'toglie una pausa in corso, che nasce e scade da sola: non un valore',
  UPDATE_SETTINGS: 'le misure del «Prova», una preferenza di questo computer',
  PARTENZE_CAMBIA: 'la chat ha la sua azione, PARTENZA_PER_TUTTI, che passa dalla stessa scrittura',
  PARTENZE_ANNULLA: 'l\'annullo del registro della pagina: in chat si dice il valore di prima',
  GESTIONE_APP: 'la chat ha la sua azione, APP_GESTIONE, che passa dallo stesso gestore', GESTIONE_APP_APRI: 'arriva alla pagina, non parte da lei',
  MANUTENTORE_INDICAZIONI_SCARTA: 'butta un\'indicazione del manutentore', MANUTENTORE_TACCUINO_RIMETTI: 'rimette una pagina del taccuino',
};
// Il lavoro sui feedback, sulle domande e sui compiti: cambia un oggetto dell'elenco, non un'impostazione.
const DEL_LAVORO = /^(FEEDBACK|FIDUCIA|DOMAND[AE]|MERGE_APPROVALS?|AMBITO|DISCUTIAMONE|COMPITO|RICORRENTE)_/;
const LEGGE = /_(GET|ELENCO|STATO|STATUS|LIST|OVERVIEW|DETAIL|SERVED_BY|ANONIMI|INSTALLAZIONI|SOMME|TEMPI|REGISTRO|CAMBIATA|CHANGED|SIGNIN|CLASSIFY)$|^(AI_REQUEST|GET_UPDATE_RECAP|OPEN_URL|TAB_IN_VISTA|TEST_DEFAULT_MODEL|FILO_STIMA_SOGLIA|STIMA_COSTO_MODELLI|HOST_VELOCITA|WALLET_STATE|MSG)$/;
test('sentinella: ogni canale con cui Gestione scrive lo manda anche la chat, o dice perché no', () => {
  const src = readdirSync(join(ROOT, 'src/pages/manage')).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(ROOT, 'src/pages/manage', f), 'utf8')).join('\n');
  const perValore = new Map(Object.entries(MSG).map(([k, v]) => [v, k]));
  const usati = new Set([...src.matchAll(/\bMSG\.([A-Z_]+)/g)].map((m) => m[1]));
  for (const [, v] of src.matchAll(/'([a-z_]+)'/g)) if (perValore.has(v) && /_/.test(v)) usati.add(perValore.get(v));
  const dallaChat = new Set(G.voci().map((v) => v.scrivi(coppia(v)[1], rispostaDi(v.gruppo, null), coppia(v)[0]).type));
  for (const m of usati) assert.ok(dallaChat.has(m) || CANALI_FUORI[m] || DEL_LAVORO.test(m) || LEGGE.test(m), `Gestione scrive con ${m} e la chat no`);
  for (const m of [...dallaChat, ...Object.keys(CANALI_FUORI)]) assert.ok(usati.has(m), `${m}: Gestione non lo usa più`);
});

test('cosa si cambia solo in Gestione è scritto uguale nella risposta della chat e in ciò che Filo dice di saper fare', () => {
  assert.equal(globalThis.SN_CAPABILITIES.get('gestione-da-chat').doesNot, `Agli altri risponde di no. ${G.FUORI}`);
});

// ── Trovare per nome ─────────────────────────────────────────────────────────
test('un nome che non c\'è non diventa quello accanto: la lettera di un account conta', () => {
  for (const [detto, chiave] of [['account A', 'accountA'], ['prima A', 'priorityAccount'], ['rinnovo account A', 'rinnovoA'], ['rinnovo dell\'account B', 'rinnovoB'], ['riserva account a', 'riservaA'], ['tetto dell\'account B', 'tettoB']]) {
    assert.equal(G.trova(detto).voce?.chiave, chiave, detto);
  }
  for (const detto of ['tetto account A', 'tetto dell\'account a', 'il tetto dell\'account A']) assert.equal(G.trova(detto).voce, undefined, detto);
});

test('singolare e plurale trovano la stessa voce, come nelle Preferenze', () => {
  assert.equal(G.trova('posto massimo').voce?.chiave, 'postiMassimi');
  assert.ok(chiaviDi(G.cerca('posto massimo').voci).includes('postiMassimi'));
  const giudice = chiaviDi(G.cerca('giudice').voci);
  for (const k of ['tettoUsd', 'maxCaratteri', 'judgeTimeoutSecondi', 'giudice.judge1']) assert.ok(giudice.includes(k), k);
  assert.equal(G.cerca('zzqx').trovate, false);
});

test('una funzione si trova col nome delle persone, e il modello normale non si confonde con quello leggero', () => {
  assert.equal(G.trova('modello predefinito della chat').voce?.chiave, 'modello.filo_chat');
  assert.equal(G.trova('modello leggero della chat').voce?.chiave, 'leggera.filo_chat');
  assert.equal(G.trova('modello del giudice 2').voce?.chiave, 'giudice.judge2');
  assert.equal(G.trova(`modello ${globalThis.SN_MODEL_CHAIN.etichetta('explain')}`).voce?.chiave, 'modello.explain');
});

// ── I valori dei Modelli predefiniti ─────────────────────────────────────────
const REGISTRO = {
  rapido: { provider: 'openrouter', model: 'meta-llama/llama-4', label: 'Llama rapido', capabilities: { input_modalities: ['text'], output_modalities: ['text'] } },
  voce: { provider: 'openrouter', model: 'canopylabs/orpheus-3b', label: 'Voce', modalities: ['text', 'audio'] },
};
const conRegistro = { ok: true, config: { modelRegistry: REGISTRO, models: { filo_chat: 'rapido' } } };

test('una catena di modelli: soprannomi, etichette e id; un nome inventato è un no', () => {
  const v = voce('modello.filo_chat');
  const n = (x) => G.normalizza(v, x, { risposta: conRegistro });
  assert.equal(n('Rapido, deepseek/deepseek-v3').valore, 'rapido, deepseek/deepseek-v3');
  assert.equal(n('llama rapido poi rapido').valore, 'rapido');
  assert.equal(n('togli').valore, '');
  const no = n('inventato');
  assert.equal(no.ok, false);
  assert.match(no.testo, /inventato/);
  assert.equal(G.normalizza(voce('giudice.judge1'), 'inventato', { risposta: { ok: true, models: { sharedNicknames: [{ nick: 'grande', label: 'Grande' }] } } }).ok, false);
  assert.equal(G.normalizza(voce('giudice.judge1'), 'grande', { risposta: { ok: true, models: { sharedNicknames: [{ nick: 'grande', label: 'Grande' }] } } }).valore, 'grande');
});

test('la modalità leggera, la soglia della corsia e gli elenchi si dicono come nella pagina', () => {
  const L = globalThis.SN_PROFILO_LEGGERO;
  const leggera = (x) => G.normalizza(voce('leggera.filo_chat'), x, { risposta: conRegistro }).valore;
  assert.equal(leggera('spenta'), L.SPENTA);
  assert.equal(leggera('come il normale'), '');
  assert.equal(leggera(L.nomeDi(L.HAIKU)), L.HAIKU);
  assert.equal(leggera('rapido'), L.slug('meta-llama/llama-4'));
  assert.deepEqual(leggera('meno ragionamento'), L.daScelta('meno'));
  for (const x of ['95', '95%', '0,95', 95]) assert.equal(G.normalizza(voce('corsia.soglia'), x).valore, 95, String(x));
  assert.equal(G.normalizza(voce('corsia.soglia'), '12').ok, false);
  const esclusi = voce('fornitoriEsclusi');
  assert.deepEqual(G.normalizza(esclusi, 'togli DeepInfra', { attuale: ['deepinfra', 'Azure'] }).valore, ['Azure']);
  assert.equal(G.allenta(esclusi, ['Azure'], ['deepinfra', 'Azure']), true, 'togliere un fornitore escluso è un controllo in meno');
  assert.equal(G.allenta(esclusi, ['Azure', 'x'], ['Azure']), false);
  const posta = voce('delicate.posta');
  const diSerie = globalThis.SN_PAGINE_DELICATE.elenco(null).posta;
  assert.deepEqual(G.normalizza(posta, 'predefinito', { attuale: [] }).valore, diSerie);
  assert.deepEqual(G.normalizza(posta, 'togli', { attuale: diSerie }).valore, []);
  // Tornata uguale al codice, la categoria non si salva: un sito aggiunto con un rilascio deve arrivare.
  assert.deepEqual(posta.scrivi(diSerie, { config: { sitiDelicati: { posta: ['x.it'] }, sitiDelicatiDiSerie: { posta: diSerie } } }), { type: 'DEFAULTS_UPDATE', config: { sitiDelicati: {} } });
});

test('cambiare il modello di una funzione rilegge la griglia prima di scrivere: un cambio arrivato intanto resta', async () => {
  let config = { modelRegistry: REGISTRO, models: { filo_chat: 'rapido', explain: 'rapido' } };
  const scritte = [];
  Gestione.porte.owner = () => true;
  Gestione.porte.annuncia = () => {};
  Gestione.porte.stimaModello = async (x) => `stima ${x.action} da ${x.adesso} a ${x.nuovo}`;
  Gestione.porte.manda = async (m) => {
    if (m.type === MSG.DEFAULTS_UPDATE) { scritte.push(m.config); config = { ...config, ...m.config }; }
    return { ok: true, config };
  };
  const a = { type: 'IMPOSTA_GESTIONE', chiave: 'modello predefinito della chat', valore: 'deepseek/deepseek-v3' };
  const per = {};
  assert.equal(await Azioni.prepara.IMPOSTA_GESTIONE(a, { perEsecuzione: per }), null);
  assert.match(a._gestione.nota, /stima filo_chat da rapido a deepseek\/deepseek-v3/);
  config = { ...config, models: { ...config.models, explain: 'altro/modello' } };
  const r = await Azioni.IMPOSTA_GESTIONE(a, per);
  assert.equal(r.executed, true);
  assert.deepEqual(scritte, [{ models: { filo_chat: 'deepseek/deepseek-v3', explain: 'altro/modello' } }]);
  const letto = (await Azioni.LEGGI_GESTIONE({ cerca: 'modello predefinito della chat' })).output.righe.join('\n');
  assert.match(letto, /\[modello\.filo_chat\][^\n]*: deepseek\/deepseek-v3\./);
  assert.match(letto, /Soprannomi nei Modelli predefiniti: rapido, voce\./);
  assert.match(letto, /manage\.html#predefiniti/);
});
