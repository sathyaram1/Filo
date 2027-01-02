// Unit test per src/shared/capabilities.js — il manifesto delle capacità di
// Filo (F1). Verifica due cose:
//   1. integrità strutturale del manifesto e della sua API;
//   2. anti-stale: incrocia alcune voci col CODICE REALE (scorciatoie,
//      icone del menu, pagine filo://) così che, se una capacità sparisce o
//      cambia invocazione senza aggiornare il manifesto, il test diventi rosso.
// Pura logica → niente Electron, gira in millisecondi.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { nomiDiVoce, scritteDellInterfaccia, esisteNellInterfaccia } from '../helpers/vociDelManifesto.mjs';
import { fileDeiLivelli } from '../helpers/sorgenteLivelli.mjs';
import { fileDeiPrompt } from '../helpers/sorgentePrompt.mjs';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');

require(join(ROOT, 'src', 'shared', 'capabilities.js'));
const CAP = globalThis.SN_CAPABILITIES;

test('si registra su globalThis con la sua API', () => {
  assert.ok(CAP, 'SN_CAPABILITIES assente');
  for (const fn of ['index', 'get', 'byCategory', 'all']) {
    assert.equal(typeof CAP[fn], 'function', `manca ${fn}()`);
  }
  assert.ok(Array.isArray(CAP.CAPABILITIES) && CAP.CAPABILITIES.length > 0);
});

// #2372.2 — la ricerca nel filo è un tasto della colonna destra: chi la descrive a Filo non manda a un campo in cima.
test('quello che Filo sa della ricerca nel filo la indica dal suo tasto, non da un campo in cima alla home', () => {
  const VECCHIO = /campo «Cerca nel filo»|(?:dal|nel) campo in cima/;
  for (const f of ['src/shared/capabilities.js', ...[...fileDeiLivelli(), ...fileDeiPrompt()].map((p) => `src/shared/${p}`), 'src/main/services/osservazioniPerModello.js']) {
    assert.doesNotMatch(readFileSync(join(ROOT, f), 'utf8'), VECCHIO, f);
  }
  for (const id of ['archive', 'chat-archive', 'home-filo']) assert.match(CAP.get(id).invoke, /tasto «Cerca nel filo» fra le app della colonna destra/, id);
});

test('ogni voce ha i campi obbligatori e una categoria valida', () => {
  for (const c of CAP.CAPABILITIES) {
    for (const field of ['id', 'title', 'category', 'desc', 'invoke']) {
      assert.ok(c[field] && typeof c[field] === 'string', `voce ${c.id || c.title}: campo "${field}" mancante o non stringa`);
    }
    assert.ok(CAP.CATEGORIES[c.category], `voce ${c.id}: categoria sconosciuta "${c.category}"`);
    if (c.doesNot !== undefined) {
      assert.equal(typeof c.doesNot, 'string', `voce ${c.id}: doesNot deve essere stringa`);
    }
  }
});

test('gli id sono unici e stabili (kebab-case)', () => {
  const ids = CAP.CAPABILITIES.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length, 'id duplicati nel manifesto');
  for (const id of ids) {
    assert.match(id, /^[a-z0-9]+(-[a-z0-9]+)*$/, `id non kebab-case: ${id}`);
  }
});

test('index() è compatto, get()/byCategory()/all() coerenti', () => {
  const tutti = { redteam: true, bacheca: true, mazzi: true, streaming: true };
  const idx = CAP.index(tutti);
  assert.equal(idx.length, CAP.CAPABILITIES.length);
  for (const e of idx) {
    assert.deepEqual(Object.keys(e).sort(), ['category', 'id', 'title']);
    assert.ok(CAP.get(e.id, tutti), `get(${e.id}) deve risolvere`);
  }
  assert.equal(CAP.get('id-inesistente', tutti), undefined);
  assert.equal(CAP.all(tutti).length, CAP.CAPABILITIES.length);
  // all() torna una copia: mutarla non tocca l'originale.
  CAP.all(tutti).pop();
  assert.equal(CAP.all(tutti).length, CAP.CAPABILITIES.length);
});

test('#1295 — il manifesto non promette che le chat non escono: a ogni messaggio e a fine chat le legge un modello', () => {
  for (const c of CAP.all()) {
    const testo = `${c.desc} ${c.invoke} ${c.doesNot || ''}`;
    if (!/\bchat\b|conversazion/i.test(testo)) continue;
    assert.doesNotMatch(testo, /nessuna chat esce|le chat non escono|niente di quello che scrivi finisce altrove/i,
      `la voce "${c.id}" promette il contrario di quello che succede`);
  }
  assert.match(CAP.get('chat-archive').doesNot, /restano salvate sul tuo computer/);
  assert.match(CAP.get('chat-archive').doesNot, /modello/);
});

test('#896 — il Red Team in pausa non esiste per l’agente: né voce, né accenno nelle altre', () => {
  const chiuso = { redteam: false };
  for (const aperti of [undefined, chiuso]) {
    assert.equal(CAP.get('red-team', aperti), undefined);
    assert.ok(!CAP.index(aperti).some((c) => c.id === 'red-team'));
    assert.ok(!CAP.all(aperti).some((c) => c.id === 'red-team'));
    assert.ok(!CAP.byCategory('pages', aperti).some((c) => c.id === 'red-team'));
    const idx = CAP.renderIndexForPrompt(aperti);
    assert.doesNotMatch(idx, /red.?team/i, 'l’indice per il prompt parla ancora del Red Team');
    assert.match(CAP.renderDetailForPrompt(['red-team'], aperti), /nessuna capacità con questo id/i);
    // Le voci che restano non lo nominano: l'agente lo racconterebbe lo stesso.
    for (const c of CAP.all(aperti)) {
      assert.doesNotMatch(`${c.title} ${c.desc} ${c.invoke} ${c.doesNot || ''}`, /red.?team|filo:\/\/redteam/i,
        `la voce "${c.id}" nomina il Red Team anche a chi non lo vede`);
    }
  }
  const aperto = { redteam: true };
  assert.ok(CAP.get('red-team', aperto));
  assert.match(CAP.renderIndexForPrompt(aperto), /Red Team \[red-team\]/);
  assert.match(CAP.renderDetailForPrompt(['red-team'], aperto), /filo:\/\/redteam\/redteam\.html/);
});

test('#1592 — Bacheca e Deck builder in pausa non esistono per l’agente: né voce, né accenno nelle altre', () => {
  const pause = { bacheca: /bacheca|filo:\/\/board\/board\.html(?!#segnalazioni)|filo:\/\/board\/(?!board)|ancora rotto|votand|votare/i,
    mazzi: /\bmazz|deck|filo:\/\/decks/i };
  const voce = { bacheca: 'board', mazzi: 'deck-builder' };
  for (const aperti of [undefined, { bacheca: false, mazzi: false }]) {
    for (const nome of Object.keys(pause)) {
      assert.equal(CAP.get(voce[nome], aperti), undefined, `${voce[nome]} esiste per chi non la vede`);
      assert.match(CAP.renderDetailForPrompt([voce[nome]], aperti), /nessuna capacità con questo id/i);
    }
    assert.doesNotMatch(CAP.renderIndexForPrompt(aperti), /bacheca|deck/i, 'l’indice per il prompt le nomina ancora');
    for (const c of CAP.all(aperti)) {
      const testo = `${c.title} ${c.desc} ${c.invoke} ${c.doesNot || ''}`;
      assert.doesNotMatch(testo, /\{se:|\{altrimenti\}|\{\/se\}/, `nella voce "${c.id}" è rimasto un segnaposto`);
      for (const [nome, re] of Object.entries(pause)) {
        assert.doesNotMatch(testo, re, `la voce "${c.id}" nomina ${nome} anche a chi non la vede`);
      }
    }
  }
  // Le segnalazioni mandate restano raccontate a tutti, con la strada che c'è a Bacheca chiusa.
  assert.match(CAP.get('segnalazioni-mie').invoke, /Menu App → "Le tue segnalazioni"/);
  const aperte = { bacheca: true, mazzi: true };
  assert.ok(CAP.get('board', aperte) && CAP.get('deck-builder', aperte));
  assert.match(CAP.get('segnalazioni-mie', aperte).invoke, /Menu App → "Bacheca"/);
  assert.match(CAP.get('home-cards', aperte).desc, /i Mazzi \(filo:\/\/decks\/decks\.html\)/);
  assert.match(CAP.get('home-cards', aperte).desc, /la Bacheca \(filo:\/\/board\/board\.html\)/);
});

// ── Anti-stale: incrocio col codice reale ────────────────────────────────────

test('ogni comando delle scorciatoie di Filo è coperto dal manifesto, coi tasti scelti', () => {
  // Le quattro azioni stanno in SN_TASTI (#842): ognuna è una capacità, e il manifesto cita il tasto IN USO.
  require(join(ROOT, 'src', 'shared', 'tasti.js'));
  const T = globalThis.SN_TASTI;
  const cmdToCap = {
    'explain-selection': 'explain-selection',
    'translate-selection': 'translate-selection',
    'save-for-later': 'save-for-later',
    'open-help-sidebar': 'help-sidebar',
  };
  assert.equal(T.AZIONI_FILO.length, 4);
  const cita = (scelte) => {
    T.usaScorciatoieFilo(scelte);
    for (const a of T.AZIONI_FILO) {
      const capId = cmdToCap[a.id];
      assert.ok(capId, `comando "${a.id}" non mappato nel test: aggiorna manifesto+test`);
      const cap = CAP.get(capId);
      assert.ok(cap, `manca la capacità "${capId}" per il comando ${a.id}`);
      const accel = T.scorciatoiaFilo(a.id);
      for (const sistema of ['win32', 'darwin']) {
        assert.ok(cap.invoke.includes(T.etichettaFilo(accel, sistema)), `«${capId}» non cita ${T.etichettaFilo(accel, sistema)} (${sistema}): ${cap.invoke}`);
      }
      assert.ok(!/\{tasto:/.test(cap.invoke + (cap.doesNot || '') + cap.desc), `«${capId}»: segnaposto rimasto nel testo`);
    }
  };
  try {
    cita({});
    cita({ 'translate-selection': 'Ctrl+Shift+Y', 'open-help-sidebar': 'Alt+Shift+K' });
    assert.ok(!CAP.get('translate-selection').invoke.includes('Alt+T'), 'il manifesto cita ancora il tasto di serie');
    assert.match(CAP.renderDetailForPrompt(['help-sidebar']), /Alt\+Shift\+K \(Ctrl\+Alt\+Shift\+K su Mac\)/);
  } finally {
    T.usaScorciatoieFilo({});
  }
});

test('ogni handler MSG.FILO_* dell’assistente è coperto dal manifesto', () => {
  // Il sottosistema "assistente" (chat, dashboard generata, memoria, note, timer,
  // notifiche, azioni agentiche) vive negli handler MSG.FILO_* di filo.js. Ogni
  // handler che corrisponde a una capacità VISIBILE all'utente deve avere una
  // voce nel manifesto: se aggiungi un nuovo handler FILO_* senza aggiornare il
  // manifesto (e questa mappa), il test diventa rosso.
  const src = readFileSync(join(ROOT, 'src', 'main', 'services', 'handlers', 'filo.js'), 'utf8');
  const handlers = [...src.matchAll(/on\(MSG\.(FILO_[A-Z_]+)/g)].map((m) => m[1]);
  assert.ok(handlers.length >= 10, `mi aspetto ≥10 handler FILO_*, trovati ${handlers.length}`);

  // Handler interni che NON sono una capacità utente a sé (l'agente li usa dietro
  // le quinte): vanno dichiarati qui per non far fallire il test, ma con una
  // ragione esplicita così la lista resta onesta.
  const INTERNAL = new Set([
    'FILO_GET_STATE', // assemblaggio dello stato (schede/cronologia) per il prompt dell'agente
    // La home vista, per i contatori anonimi (#1467): non fa niente per l'utente.
    'FILO_HOME_VISTA',
  ]);

  // Mappa handler → id della capacità che lo descrive nel manifesto. Più handler
  // della stessa feature (es. add/get/delete) puntano alla stessa voce.
  const FILO_MSG_TO_CAP = {
    FILO_CHAT: 'filo-assistant',
    FILO_CHAT_STOP: 'filo-assistant',
    // #1296 — il seguito scritto mentre Filo lavora.
    FILO_CHAT_SEGUITO: 'filo-assistant',
    // #3271 — la chat si prepara mentre si scrive.
    FILO_BOZZA: 'chat-fast-lane',
    // #1700.1 — la home ricaricata riprende la risposta in arrivo.
    FILO_CHAT_RIAGGANCIA: 'filo-assistant',
    FILO_GENERATE_DASHBOARD: 'generate-dashboard',
    FILO_RUN_ACTION: 'agent-actions',
    // #530 — l'agente sulla pagina chiede se una sua azione parte, chiede o no.
    FILO_DECIDI_PAGINA: 'autonomy-levels',
    FILO_AIUTO_NUOVO: 'autonomy-levels',
    // #533 — cosa ogni richiesta che ha letto poteva fare, nella pagina Sicurezza.
    FILO_COMPITI_RECENTI: 'perimetro-uscite',
    FILO_COMPITI_SVUOTA: 'perimetro-uscite',
    FILO_AIUTO_TESTO_DI_ALTRI: 'autonomy-levels',
    FILO_CONFIRM_ACTION: 'agent-actions',
    // #4313 — chiusa la home, l'azione confermata la segue quella nuova.
    FILO_CONFERMA_RIPRENDI: 'agent-actions',
    FILO_CONFIRM_RIFIUTATA: 'agent-actions',
    FILO_FEEDBACK_ALLEGATI: 'feedback',
    // #810 — un indirizzo proposto da un modello si apre col clic solo dopo la porta delle uscite.
    FILO_APRI_PROPOSTA: 'agent-actions',
    FILO_GET_MEMORY: 'filo-memory',
    // #592 — la memoria riga per riga: rileggerla e toglierne una. #872 — il quaderno: correggere, rimettere,
    // cancellare per sempre, e il salto della home al punto del filo da cui una riga è nata.
    FILO_MEMORY_VIEW: 'filo-memory',
    FILO_MEMORY_FORGET: 'filo-memory',
    FILO_QUADERNO: 'filo-memory',
    FILO_MEMORY_EDIT: 'filo-memory',
    FILO_MEMORY_RESTORE: 'filo-memory',
    FILO_MEMORY_FOREVER: 'filo-memory',
    // #4500 — i ricordi che il guardiano non ha giudicato, e i gesti sulla riga di un ricordo in chat.
    FILO_MEMORIA_PROPOSTA: 'filo-memory',
    FILO_RICORDO: 'filo-memory',
    // #1563 — una riga del diario delle conversazioni: correggerla, toglierla, rimetterla, cancellarla.
    FILO_DIARIO_RIGA: 'filo-memory',
    // #1563 — la stima accanto alla soglia di compattazione, in Preferenze e nei Modelli predefiniti.
    FILO_STIMA_SOGLIA: 'filo-assistant',
    FILO_DOVE: 'filo-memory',
    // #525 — l'archivio delle chat: lo consulta la pagina Cronologia
    // (capacità "chat-archive"). La ricerca che fa FILO stesso passa dalle
    // azioni (FILO_RUN_ACTION → CERCA_CHAT) ed è la capacità gemella
    // "chat-archive-recall".
    FILO_CHATS_LIST: 'chat-archive',
    FILO_CHAT_GET: 'chat-archive',
    FILO_CHAT_CLOSE: 'chat-archive',
    FILO_CHAT_DELETE: 'chat-archive',
    FILO_CHAT_NASCONDI: 'chat-archive',
    FILO_CHATS_SEARCH: 'chat-archive',
    // La riga che Filo scrive rispondendo a un comando con lo slash finisce
    // nella stessa chat, e «torna dov'è aperta» è il clic su una chat ancora in
    // corso: due pezzi della stessa capacità, non due voci nuove.
    FILO_CHAT_NOTE: 'chat-archive',
    FILO_CHAT_UPDATE: 'chat-archive',
    FILO_CHAT_FOCUS: 'chat-archive',
    // #866 — le pagine visitate che il filo ricorda: contarle e cancellarle dalla pagina Sicurezza.
    FILO_PAGINE_CONTA: 'visited-pages',
    FILO_PAGINE_CANCELLA: 'visited-pages',
    // #974 — le chat dell'Editor, dei Mazzi e dell'Aiuto entrano nel filo come righe ripiegate.
    FILO_CONVERSAZIONE_APP: 'app-chats-in-filo',
    FILO_CONVERSAZIONE_APP_DIMENTICA: 'app-chats-in-filo',
    FILO_CONVERSAZIONE_APP_RINOMINA: 'app-chats-in-filo',
    FILO_RIGHE_APP: 'app-chats-in-filo',
    // #869 — la home è la coda del filo: a pezzi, la ricerca nel campo, le pagine tolte dal tasto destro.
    FILO_CODA: 'home-filo',
    // #869.2 — la conversazione che ogni home continua, una sola fra le schede.
    FILO_CHAT_CORRENTE: 'home-filo',
    FILO_CERCA: 'home-filo',
    FILO_CODA_TOGLI_PAGINE: 'home-filo',
    // Gli appunti non hanno handler propri: la capacità "filo-notes" è servita
    // dall'azione SALVA_APPUNTO (FILO_RUN_ACTION), che scrive nei file dell'editor.
    FILO_GET_TIMERS: 'filo-timers',
    FILO_ADD_TIMER: 'filo-timers',
    FILO_DELETE_TIMER: 'filo-timers',
    FILO_RESTORE_TIMER: 'filo-timers',
    FILO_PAUSE_TIMER: 'filo-timers',
    FILO_RESUME_TIMER: 'filo-timers',
    FILO_STOP_TIMER_ALARM: 'filo-timers',
    FILO_SNOOZE_TIMER: 'filo-timers',
    FILO_REPEAT_TIMER: 'filo-timers',
    FILO_GET_NOTIFICATIONS: 'filo-notifications',
    FILO_DISMISS_NOTIFICATION: 'filo-notifications',
    FILO_INSTALLA_AGGIORNAMENTO: 'auto-update',
    FILO_ANNULLA_AGGIORNAMENTO: 'auto-update',
    FILO_GET_ONBOARDING: 'onboarding',
    FILO_RESTART_ONBOARDING: 'onboarding',
    FILO_CLOSE_ONBOARDING: 'onboarding',
    FILO_ONBOARDING_NOTICE_SEEN: 'onboarding',
    FILO_ONBOARDING_TOGLI: 'onboarding',
  };

  for (const h of handlers) {
    if (INTERNAL.has(h)) continue;
    const capId = FILO_MSG_TO_CAP[h];
    assert.ok(capId, `handler ${h} non mappato: aggiungi una voce nel manifesto e in FILO_MSG_TO_CAP (o, se è interno, in INTERNAL con la ragione)`);
    assert.ok(CAP.get(capId), `manca la capacità "${capId}" nel manifesto per l'handler ${h}`);
  }
});

test('ogni pagina filo:// citata nel manifesto esiste davvero', () => {
  // Estrai i path filo://<area>/<file>.html dalle invocazioni/descrizioni.
  const refs = new Set();
  for (const c of CAP.CAPABILITIES) {
    for (const text of [c.invoke, c.desc]) {
      for (const m of text.matchAll(/filo:\/\/([a-z-]+)\/([a-z-]+\.html)/g)) {
        refs.add(`${m[1]}/${m[2]}`);
      }
    }
  }
  assert.ok(refs.size > 0, 'mi aspetto almeno una pagina filo:// citata');
  const { cartellaDelGioco } = require(join(ROOT, 'src', 'main', 'giochi.js'));
  for (const ref of refs) {
    const [area, file] = ref.split('/');
    // I giochi preinstallati (#1378) il protocollo li serve da giochi/<gioco>/.
    const p = cartellaDelGioco(area) ? join(cartellaDelGioco(area), file) : join(ROOT, 'src', 'pages', area, file);
    assert.ok(existsSync(p), `il manifesto cita filo://${ref} ma ${p} non esiste`);
  }
});

test('la home e "Aperti per dopo" sono attribuite alla pagina giusta', () => {
  // Drift #387: la voce "Home di Filo" citava filo://home/home.html, che è
  // invece la pagina "Aperti per dopo"; la home vera è filo://newtab/ (la
  // dashboard/nuova scheda). Il controllo "il file esiste" non lo intercettava
  // perché home.html esiste eccome — solo, non è la home. Qui incrociamo il
  // TITOLO reale delle due pagine così che una futura inversione ridiventi rossa.
  const homeHtml = readFileSync(join(ROOT, 'src', 'pages', 'home', 'home.html'), 'utf8');
  const dashHtml = readFileSync(join(ROOT, 'src', 'pages', 'dashboard', 'dashboard.html'), 'utf8');
  assert.match(homeHtml, /<title>[^<]*Aperti per dopo/i,
    'filo://home/home.html non è più la pagina "Aperti per dopo": aggiorna il manifesto e questo test');
  assert.match(dashHtml, /<title>[^<]*Nuova scheda/i,
    'la dashboard non è più la nuova scheda/home: aggiorna il manifesto e questo test');

  const home = CAP.get('home-page');
  assert.ok(home, 'manca la capacità "home-page"');
  const homeText = `${home.invoke} ${home.desc}`;
  assert.ok(!/filo:\/\/home\/home\.html/.test(homeText),
    'la voce "Home di Filo" cita filo://home/home.html, che è invece "Aperti per dopo"');
  assert.ok(/filo:\/\/newtab\/|filo:\/\/dashboard\//.test(homeText),
    'la voce "Home di Filo" deve puntare alla home vera (filo://newtab/ o dashboard)');

  // Simmetria: se una voce cita filo://home/home.html, deve riguardare gli
  // "Aperti per dopo" — altrimenti sta di nuovo scambiando le due pagine.
  for (const c of CAP.CAPABILITIES) {
    const text = `${c.title} ${c.invoke} ${c.desc}`.toLowerCase();
    if (/filo:\/\/home\/home\.html/.test(`${c.invoke} ${c.desc}`)) {
      assert.match(text, /aperti per dopo|per dopo/,
        `la voce "${c.id}" cita filo://home/home.html ma non riguarda "Aperti per dopo"`);
    }
  }
});

test('ogni icona fissa della home che apre una pagina filo:// è coperta dal manifesto', () => {
  // renderControls() in dashboard.js monta le icone fisse in alto a destra nella
  // home (Red Team, Cronologia, ...). Quelle che navigano a una pagina filo://
  // devono avere una capacità che cita QUEL indirizzo: drift #387: il Red Team
  // era a un click dalla home ma non compariva affatto nel manifesto, così
  // l'agente diceva di non saperlo fare.
  // La home non è più un file solo: le icone stanno in dashboard.js, i comandi
  // con lo slash (che aprono Preferenze, Sicurezza, l'Editor) in
  // dashboard-comandi.js, i bottoni sotto le risposte in dashboard-attivita-bottoni.js.
  // Le leggiamo tutte: una strada per una pagina filo:// va coperta dal
  // manifesto da qualunque parte della home parta, e un pezzo spostato in un
  // file nuovo non deve uscire in silenzio da questo controllo.
  const dash = readdirSync(join(ROOT, 'src', 'pages', 'dashboard'))
    .filter((f) => f.endsWith('.js'))
    .map((f) => readFileSync(join(ROOT, 'src', 'pages', 'dashboard', f), 'utf8'))
    .join('\n');
  // Le pagine dell'OWNER non stanno nel manifesto, e non devono starci: il
  // manifesto dice a un utente qualunque cosa sa fare Filo, e la posta delle
  // segnalazioni lui non la può aprire (#583). Dalla home ci si arriva solo da
  // admin, per questo l'indirizzo compare ancora nel file.
  // «Inviti e utenti» (in Gestione dal #1414) si apre dall'allarme del conto che arriva solo all'owner (#820).
  const SOLO_OWNER = new Set(['filo://manage/manage.html']);
  // Le icone che stavano in alto a destra nella home sono nella barra laterale (#871): stessa regola.
  const barra = readFileSync(join(ROOT, 'src', 'main', 'barraLaterale.js'), 'utf8');
  const pagineBarra = barra.match(/const PAGINE_FISSE = \{([\s\S]*?)\};/)?.[1] || '';
  assert.ok(pagineBarra, 'non trovo le pagine fisse della barra laterale');
  const urls = [
    ...[...dash.matchAll(/url:\s*'(filo:\/\/[a-z-]+\/[a-z-]+\.html)'/g)].map((m) => m[1]),
    ...[...pagineBarra.matchAll(/'(filo:\/\/[a-z-]+\/[a-z-]+\.html)'/g)].map((m) => m[1]),
  ].filter((u) => !SOLO_OWNER.has(u));
  assert.ok(urls.length >= 2, `mi aspetto ≥2 icone della home con url filo://, trovate ${urls.length}`);
  const manifestText = CAP.CAPABILITIES.map((c) => `${c.invoke} ${c.desc}`).join('\n');
  for (const url of urls) {
    assert.ok(manifestText.includes(url),
      `un'icona della home apre ${url} ma nessuna capacità del manifesto la cita: aggiungi/aggiorna la voce`);
  }
});

// ── Anti-stale: il manifesto non può citare strade che non esistono più ──────

// Etichette italiane delle icone della barra laterale, per id, e quelle che il tasto destro ha davvero: dal #1246
// nessuna icona sta nel menu, e resta valida solo un'etichetta che è anche una voce vera del menu («Aiuto»).
function menuIconLabels() {
  const i18n = readFileSync(join(ROOT, 'src', 'shared', 'i18n.js'), 'utf8');
  const label = (key) => {
    const m = i18n.match(new RegExp(`\\b${key}:\\s*'([^']+)'`));
    return m ? m[1] : null;
  };
  require(join(ROOT, 'src', 'shared', 'disposizioneIcone.js'));
  const D = globalThis.SN_DISPOSIZIONE_ICONE;
  const byId = new Map(Object.entries(D.ICONE).map(([id, d]) => [id, label(d.etichetta)]).filter(([, t]) => t));
  const voci = menuVoiceLabels();
  const reachable = new Set([...byId].filter(([, t]) => voci.has(t)).map(([id]) => id));
  return { byId, reachable };
}

test('nessuna capacità promette un\'icona del menu del tasto destro che non c\'è più', () => {
  // Drift #252: "Aperti per dopo" era stato ritirato dalle icone del menu, ma il
  // manifesto continuava a dire «Menu del tasto destro → "Aperti per dopo"».
  // L'agente, che legge il manifesto, dava all'utente istruzioni impossibili.
  // Qui incrociamo OGNI etichetta citata come voce del tasto destro con le icone
  // davvero raggiungibili: se una capacità cita un'icona ritirata, il test è rosso.
  const { byId, reachable } = menuIconLabels();
  assert.ok(byId.size >= 15, `mi aspetto ≥15 icone con etichetta, trovate ${byId.size}`);
  assert.ok(reachable.size < byId.size, 'le icone stanno nella barra laterale: nel tasto destro solo le etichette che sono anche voci vere');

  // Etichette che NON sono più raggiungibili dal menu del tasto destro.
  const unreachableLabels = new Map();
  for (const [id, text] of byId) if (!reachable.has(id)) unreachableLabels.set(text, id);

  for (const c of CAP.CAPABILITIES) {
    const invoke = String(c.invoke || '');
    if (!/tasto destro|clic destro/i.test(invoke)) continue;
    // Le voci citate fra virgolette (dritte o tipografiche) dopo un riferimento
    // al tasto destro sono la promessa concreta fatta all'utente.
    const quoted = [...invoke.matchAll(/["“«]([^"”»]+)["”»]/g)].map((m) => m[1].trim());
    for (const q of quoted) {
      const id = unreachableLabels.get(q);
      assert.ok(!id,
        `la capacità "${c.id}" promette «tasto destro → ${q}», ma quell'icona (${id}) non è più raggiungibile dal menu: `
        + 'correggi il manifesto: le icone stanno nella barra laterale (#1246)');
    }
  }
});

test('ogni voce del menu «App» citata dal manifesto esiste davvero nel launcher', () => {
  // Simmetrico al test precedente sul lato "positivo": il manifesto indica il
  // menu App come strada per alcune pagine (Download, Aperti per dopo…).
  // Se quella voce non è nel launcher, l'indicazione è falsa.
  //
  // Dal 2026-09 (#583) il registro è una FUNZIONE, perché "Feedback" e
  // "Gestione" compaiono solo all'owner: quelle due le teniamo fuori dalle
  // etichette che il manifesto può citare, perché per un utente qualunque non
  // sono una strada.
  const shell = readFileSync(join(ROOT, 'src', 'renderer', 'shell.js'), 'utf8');
  const appsBlock = shell.match(/function buildApps\(\)\s*\{([\s\S]*?)\n  \}/)?.[1];
  assert.ok(appsBlock, 'non trovo il registro delle App del launcher in shell.js');
  const soloAdmin = appsBlock.slice(appsBlock.indexOf('if (isAdmin)'));
  const perTutti = appsBlock.slice(0, appsBlock.indexOf('if (isAdmin)'));
  const appLabels = new Set([...perTutti.matchAll(/label:\s*'([^']+)'/g)].map((m) => m[1]));
  for (const m of soloAdmin.matchAll(/label:\s*'([^']+)'/g)) {
    assert.ok(!appLabels.has(m[1]), `"${m[1]}" non può stare in entrambi i rami`);
  }
  assert.ok(appLabels.size >= 5, `mi aspetto ≥5 voci nel menu App, trovate ${appLabels.size}`);

  let cited = 0;
  for (const c of CAP.CAPABILITIES) {
    for (const m of String(c.invoke || '').matchAll(/Menu\s+«App»\s*→\s*«([^»]+)»/g)) {
      cited++;
      assert.ok(appLabels.has(m[1].trim()),
        `la capacità "${c.id}" manda l'utente in «App» → «${m[1]}», ma quella voce non esiste nel menu App`);
    }
  }
  assert.ok(cited >= 1, 'mi aspetto almeno una capacità che passi dal menu «App»');
});

test('nessuna capacità cita la barra in alto / degli indirizzi, rimossa dalla shell', () => {
  // Drift #399 (stessa famiglia di #387/#252): la shell tiene la barra indirizzi
  // (<nav class="addr">) SEMPRE nascosta — applyChrome() forza compact=true e
  // boot.spec.mjs asserisce #addr assente. Sopra le schede ci sono solo le
  // linguette e i pulsanti finestra: indietro/avanti/ricarica e Home vivono
  // nella barra laterale che si apre dal bordo sinistro (#871). Il manifesto
  // aveva continuato a mandare l'utente a "frecce/pulsante nella barra in alto" e
  // a "digitare nella barra degli indirizzi", strade che non esistono più.
  //
  // Ancora anti-stale: se la barra tornasse davvero visibile, applyChrome() non
  // forzerebbe più compact=true incondizionatamente — questo test va allora
  // rivisto INSIEME al manifesto (non basta cancellarlo).
  const shell = readFileSync(join(ROOT, 'src', 'renderer', 'shell.js'), 'utf8');
  assert.match(shell, /function applyChrome[\s\S]*?const compact = true;/,
    'applyChrome() non forza più la barra compatta: la barra indirizzi potrebbe essere tornata visibile — rivedi manifesto e questo test');

  // "barra delle schede" (le linguette in alto) esiste eccome ed è lecita; a
  // essere sparita è la barra IN ALTO degli indirizzi/navigazione. Vietiamo solo
  // le formule che promettono quella.
  const FORBIDDEN = [
    { re: /barra in alto/i, why: 'la barra in alto (indirizzi/navigazione) è stata rimossa' },
    { re: /barra\s+(degli\s+)?indirizzi/i, why: 'la barra degli indirizzi è sempre nascosta' },
    // "nella barra" generico, TRANNE la barra delle schede (le linguette, che
    // esiste), la barra in basso (chat del deck builder) o quella delle
    // applicazioni del sistema (l'avanzamento dei download, #941) o la barra dei siti della home (#1803): intercetta
    // formule come "Pulsante Home nella barra" che rimandano alla barra sparita.
    { re: /nella barra(?!\s+(delle schede|in basso|laterale|delle applicazioni|dei siti))/i, why: 'l\'unica barra sopra le schede è quella delle linguette (a sinistra c\'è la barra laterale)' },
  ];
  for (const c of CAP.CAPABILITIES) {
    const text = `${c.invoke} ${c.desc}${c.doesNot ? ' ' + c.doesNot : ''}`;
    for (const { re, why } of FORBIDDEN) {
      assert.ok(!re.test(text),
        `la capacità "${c.id}" cita "${(text.match(re) || [''])[0]}", ma ${why}: `
        + 'aggiorna il manifesto (indietro/avanti/ricarica e Home sono nella barra laterale, '
        + 'l\'indirizzo si scrive con "/" nella nuova scheda)');
    }
  }
});

// Etichette che il menu del tasto destro MOSTRA davvero: i valori italiani
// delle chiavi `menu_*` nominate dai content script (anche dentro un ternario,
// perché cerchiamo la chiave come stringa) più le etichette scritte a mano lì.
// Una chiave rimasta in i18n ma che nessuno nomina NON è una voce: è il residuo
// di una voce tolta, ed è esattamente da lì che il manifesto ha copiato.
function menuVoiceLabels() {
  const i18n = readFileSync(join(ROOT, 'src', 'shared', 'i18n.js'), 'utf8');
  const dir = join(ROOT, 'src', 'content');
  // Le azioni della pagina che stanno nella barra laterale (menuIcons.js) non sono voci del menu (#1246).
  const content = readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'menuIcons.js')
    .map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
  // Anche le pagine filo:// hanno il loro menu del tasto destro, e il manifesto
  // ne promette le voci: cercarle solo fra i content script le dava per assenti.
  const pagesDir = join(ROOT, 'src', 'pages');
  let pages = '';
  for (const sub of readdirSync(pagesDir, { withFileTypes: true })) {
    if (!sub.isDirectory()) continue;
    const d = join(pagesDir, sub.name);
    for (const f of readdirSync(d)) {
      if (f.endsWith('.js')) pages += '\n' + readFileSync(join(d, f), 'utf8');
    }
  }
  // E il menu del tasto destro sulle schede, che sta nella cornice e compone le voci della linguetta col modulo condiviso.
  pages += '\n' + readFileSync(join(ROOT, 'src', 'renderer', 'shell.js'), 'utf8');
  pages += '\n' + readFileSync(join(ROOT, 'src', 'shared', 'menuLinguetta.js'), 'utf8');
  // E la voce «Dai un nome sensato», che più pagine prendono dallo stesso modulo condiviso.
  pages += '\n' + readFileSync(join(ROOT, 'src', 'shared', 'rinominaUi.js'), 'utf8');
  // E il menu di riserva, che il tasto destro apre dove quello di Filo non parte (Filo spento sul sito, #843).
  pages += '\n' + readFileSync(join(ROOT, 'src', 'main', 'menuDiRiserva.js'), 'utf8');
  const labels = new Set();
  for (const m of i18n.matchAll(/^ {4}(menu_[a-z0-9_]+):\s*'([^']+)'/gm)) {
    if (new RegExp(`'${m[1]}'`).test(content)) labels.add(m[2]);
  }
  // Una riga `label:` può scegliere fra due etichette con un ternario: le
  // prendiamo tutte, sono tutte voci che l'utente può vedersi davanti.
  for (const riga of (content + pages).split('\n')) {
    if (!/\blabel:/.test(riga)) continue;
    // Un apostrofo scritto \' sta dentro l'etichetta («Tieni l'accesso qui»), non la chiude.
    for (const m of riga.slice(riga.indexOf('label:')).matchAll(/'((?:[^'\\]|\\.)+)'/g)) labels.add(m[1].replace(/\\'/g, '\''));
  }
  return labels;
}

test('ogni voce promessa per il tasto destro esiste davvero nel menu', () => {
  // Drift #725, fratello maggiore di #252: il manifesto prometteva «clic destro
  // su un link → "Spiega link"», ma quella voce non è mai stata nel menu — la
  // spiegazione compare da sola, senza niente da cliccare. Il controllo sulle
  // icone RITIRATE non se ne accorgeva, perché "Spiega link" non era un'icona:
  // era solo una stringa in i18n che nessun codice nominava più.
  //
  // Qui la promessa è quella esplicita: il testo dopo la freccia in un'invocazione
  // che parla di tasto/clic destro. Se una voce non si può più cliccare, il
  // manifesto deve dire come si ottiene DAVVERO quella cosa, non citarla lo stesso.
  const labels = menuVoiceLabels();
  assert.ok(labels.size >= 30, `mi aspetto ≥30 etichette vere nel menu, trovate ${labels.size}`);

  // Le tre forme con cui il manifesto nomina una voce del tasto destro: la
  // freccia, "scegli" e l'elenco dopo "menu" / "menu:". La catena si ferma al
  // primo pezzo che non è un separatore fra voci, altrimenti si porta dentro le
  // frasi da dire all'assistente, che voci di menu non sono.
  const VOCE = '["\u201c\u00ab][^"\u201d\u00bb]+["\u201d\u00bb]';
  const SEPARATORE = '\\s*(?:\\/|,|\\se\\s|\\sed\\s|\\so\\s|\\sod\\s|\\soppure\\s)\\s*';
  const PROMESSE = new RegExp(
    `(?:tasto destro|clic destro)[^"\u201c\u00ab]{0,80}?(?:\u2192|scegli|menu:?)\\s*((?:${VOCE})(?:${SEPARATORE}${VOCE})*)`, 'gi');
  let promesse = 0;
  for (const c of CAP.CAPABILITIES) {
    for (const m of String(c.invoke || '').matchAll(PROMESSE)) {
      for (const q of m[1].matchAll(/["\u201c\u00ab]([^"\u201d\u00bb]+)["\u201d\u00bb]/g)) {
        promesse++;
        assert.ok(labels.has(q[1].trim()),
          `la capacità "${c.id}" promette la voce «${q[1].trim()}» nel menu del tasto destro, ma quella voce non esiste: `
          + 'correggi il manifesto (se la cosa succede da sola, scrivilo) o rimetti la voce');
      }
    }
  }
  assert.ok(promesse >= 12, `mi aspetto ≥12 voci promesse dal manifesto, trovate ${promesse}`);
});

// #725.5: una regola sola per ogni forma con cui il manifesto nomina una voce: ogni nome citato accanto a un menu, una
// voce o un'icona è una scritta che l'interfaccia mostra, il titolo di un'altra capacità o un'eccezione detta qui.
const NOMI_NON_VOCI = new Map([
  ['Casa', 'esempio del nome che un modello dà a una rete'],
  ['Hotspot di Marco', 'esempio del nome che un modello dà a una rete'],
  ['Cassa Trevi', 'esempio del nome che un modello dà a un dispositivo'],
  ['Cuffiette', 'esempio di due dispositivi con lo stesso nome'],
  ['Cuffiette nuove', 'esempio di due dispositivi con lo stesso nome'],
  ['Cuffiette B', 'esempio di due dispositivi con lo stesso nome'],
  ['Sponsorizzato', 'una scritta del sito, non di Filo'],
  ['Microfono: consentito', 'esempio della riga di un permesso, composta da permesso e risposta'],
]);
let interfaccia;
const nomiCheMancano = (testo) => {
  interfaccia ||= scritteDellInterfaccia(ROOT);
  const titoli = new Set(CAP.CAPABILITIES.map((c) => c.title));
  return nomiDiVoce(testo).filter((n) => !titoli.has(n) && !NOMI_NON_VOCI.has(n) && !esisteNellInterfaccia(n, interfaccia));
};

test('ogni nome di voce citato dal manifesto è una scritta vera dell\'interfaccia', () => {
  const mancano = [];
  let nomi = 0;
  for (const c of CAP.CAPABILITIES) {
    nomi += nomiDiVoce(c.invoke).length;
    for (const n of nomiCheMancano(c.invoke)) mancano.push(`${c.id}: «${n}»`);
  }
  assert.ok(nomi >= 150, `mi aspetto ≥150 nomi di voce nel manifesto, trovati ${nomi}: la regola non li vede più`);
  assert.deepEqual(mancano, [], 'il manifesto nomina voci che l\'interfaccia non mostra: correggi il manifesto (o il nome'
    + ' della voce), oppure, se la citazione non è una voce, aggiungila con il perché a NOMI_NON_VOCI');
  const citati = new Set(CAP.CAPABILITIES.flatMap((c) => nomiDiVoce(c.invoke)));
  assert.deepEqual([...NOMI_NON_VOCI.keys()].filter((n) => !citati.has(n)), [], 'eccezioni che il manifesto non cita più: toglile');
});

test('la regola sulle voci vede le quattro forme, e un nome cambiato in ognuna è rosso', () => {
  const forme = [
    ['fra parentesi dopo il tasto destro', 'Ci finiscono anche i filmati salvati dal clic destro ("Salva video come…", "%s").', 'Salva filmato come…'],
    ['nella frase dopo', 'Tasto destro sulla scheda → «Riapri scheda chiusa». Per fermare: «%s».', 'Ferma la lettura ad alta voce'],
    ['i nomi successivi di una voce', 'Icona «Traduci»; mentre lavora la stessa icona diventa "Mostra originale", poi "%s".', 'Riprendi la traduzione rotta'],
    ['dentro un sotto-menu', 'Nel sotto-menu di «Blocca» la × accanto a una voce la toglie e «%s» le toglie tutte.', 'Svuota tutta la memoria corta'],
  ];
  for (const [forma, frase, inventato] of forme) {
    assert.deepEqual(nomiCheMancano(frase.replace('%s', inventato)), [inventato], forma);
    assert.deepEqual(nomiCheMancano(frase.replace('%s', 'Sblocca')), [], `${forma}: un nome vero passa`);
  }
  assert.deepEqual(nomiDiVoce('Tasto destro → «Blocca», oppure chiedilo a Filo: «blocca questa scheda».'), ['Blocca'],
    'le frasi da dire a Filo non sono voci');
  assert.deepEqual(nomiDiVoce('Apri «Impostazioni».\n\nLa pagina si chiama «Pagina inventata».'), [],
    'fuori dalle frasi su menu, voci e icone una citazione non è una voce');
  assert.deepEqual(nomiDiVoce('Tasto destro su un collegamento: «Metti nel «+»», «Apri».'), ['Metti nel «+»', 'Apri']);
});

test('nessuna capacità descrive come voce da cliccare una spiegazione che arriva da sola', () => {
  // #725 — la causa dietro al drift: le tre spiegazioni inline (testo, immagine,
  // link) sono sezioni che si riempiono da sole all'apertura del menu. Nessuna
  // di loro ha, o deve avere, una voce: buildInlineExplain* le costruisce come
  // `type: 'inline'`, che il menu monta senza onClick.
  const actions = readFileSync(join(ROOT, 'src', 'content', 'actions.js'), 'utf8');
  for (const fn of ['buildInlineExplain', 'buildInlineExplainImage', 'buildInlineExplainLink']) {
    assert.match(actions, new RegExp(`function ${fn}\\([^)]*\\)\\s*\\{[\\s\\S]{0,400}?type: 'inline'`),
      `${fn} non costruisce più una sezione inline: se è tornata una voce cliccabile, aggiorna manifesto e test`);
  }
  for (const id of ['explain-selection', 'explain-image', 'explain-link']) {
    const cap = CAP.get(id);
    assert.ok(cap, `manca la capacità "${id}"`);
    assert.ok(!/(?:tasto destro|clic destro)[^"“«]*?(?:→|scegli)\s*["“«]/i.test(cap.invoke),
      `la capacità "${id}" promette una voce del tasto destro, ma la spiegazione compare da sola`);
    assert.match(cap.invoke, /da sola|automaticamente/i,
      `la capacità "${id}" deve dire che la spiegazione arriva da sola, senza niente da cliccare`);
  }
});

// #545: la chat deve sapere quali strumenti dell'Editor prendono una scorciatoia; l'elenco vero è la tabella delle
// azioni dell'Editor, i nomi li dà il catalogo del pannello (#1433), il manifesto li segue.
test('il manifesto nomina ogni strumento dell\'Editor che prende una scorciatoia, e solo quelli', () => {
  const src = readFileSync(join(ROOT, 'src', 'pages', 'editor', 'editor.js'), 'utf8');
  const blocco = /const AZIONE_SCORCIATOIA = \{([\s\S]*?)\n  \};/.exec(src);
  assert.ok(blocco, 'tabella delle azioni delle scorciatoie non trovata nell\'Editor');
  const tipi = [...blocco[1].matchAll(/^\s+'?([a-z-]+)'?:/gm)].map((m) => m[1]);
  require(join(ROOT, 'src', 'shared', 'pannelliApp.js'));
  const cat = globalThis.SN_PANNELLI_APP.catalogo('editor');
  assert.deepEqual(cat.elementi.filter((e) => e.azione).map((e) => e.id).sort(), tipi.slice().sort(),
    'il catalogo dice che prendono una scorciatoia strumenti diversi da quelli che l\'Editor sa far partire');
  const etichetta = (tipo) => {
    const n = globalThis.SN_PANNELLI_APP.nome('editor', tipo);
    assert.ok(n, `nome dello strumento ${tipo} non trovato nel catalogo`);
    return n;
  };
  const frase = /[^.]*prendono una scorciatoia[^.]*\./.exec(CAP.get('editor').desc);
  assert.ok(frase, 'la voce «editor» non dice quali strumenti prendono una scorciatoia');
  for (const tipo of tipi) {
    assert.ok(frase[0].includes(etichetta(tipo)), `il manifesto non dice che «${etichetta(tipo)}» prende una scorciatoia`);
  }
  for (const altro of cat.elementi.map((e) => e.nome).filter((l) => !tipi.map(etichetta).includes(l))) {
    assert.ok(!frase[0].includes(altro), `il manifesto promette una scorciatoia a «${altro}», che non la prende`);
  }
});

// #1295 — il manifesto non dice insieme «la cancella per sempre» e «non cancella mai per sempre». Col costo 4 (#1312)
// cancellare per sempre vuole «conferma», e nessuna voce promette che non si fa mai.
test('il manifesto non promette di non cancellare mai per sempre: dice che vuole la parola «conferma»', () => {
  const tutto = JSON.stringify(CAP);
  assert.ok(tutto.includes('cancellala per sempre'), 'la voce delle chat dice che si cancellano per sempre');
  const testi = [];
  const giro = (x) => {
    if (typeof x === 'string') testi.push(x);
    else if (x && typeof x === 'object') for (const v of Object.values(x)) giro(v);
  };
  giro(CAP);
  assert.ok(!tutto.includes('cancellare dati in modo definitivo'), 'nessuna voce promette di non cancellare mai per sempre');
  const promesse = testi.filter((t) => /non le fa (mai|a nessun livello)/.test(t) && /per sempre/.test(t));
  assert.deepEqual(promesse.map((t) => t.slice(0, 120)), [], 'nessuna voce promette che una cancellazione per sempre non si fa mai');
  const conLaParola = testi.filter((t) => /cancellare per sempre[^.]*"conferma"/.test(t));
  assert.ok(conLaParola.length >= 2, 'le voci dell’assistente e dei livelli dicono che cancellare per sempre vuole «conferma»');
});

// #1909.3: i file per richiesta che si cancellano e si rinominano hanno un numero solo, quello che usa il main; il
// manifesto dice lo stesso numero.
test('il manifesto dice quanti file per richiesta si cancellano e si rinominano col numero che usa il main', () => {
  const L = globalThis.SN_ACTION_LEVELS;
  assert.ok(Number.isInteger(L.LOTTO_ELIMINA) && Number.isInteger(L.LOTTO_RINOMINA));
  assert.match(CAP.get('delete-files').doesNot, new RegExp(`ne sposta al massimo ${L.LOTTO_ELIMINA},`));
  assert.match(CAP.get('file-names').doesNot, new RegExp(`rinomina al massimo ${L.LOTTO_RINOMINA} file`));
  const porte = readFileSync(join(ROOT, 'src', 'main', 'services', 'porteUscita.js'), 'utf8');
  assert.doesNotMatch(porte, /LOTTO_(ELIMINA|RINOMINA)\s*=\s*\d/, 'il main non tiene un numero suo');
  assert.match(porte, /const \{ LOTTO_ELIMINA, LOTTO_RINOMINA \} = globalThis\.SN_ACTION_LEVELS/);
});

// #2919.1: chi chiede cosa c'è a sinistra nella home riceve tutte le carte che la home sa mostrare, prese dal suo catalogo.
test('la descrizione della home nomina ogni carta di sinistra del catalogo della home', () => {
  const H = globalThis.SN_CARTE_HOME;
  assert.ok(H, 'il manifesto carica il catalogo della home');
  const desc = CAP.get('home-page').desc;
  const nomi = [...new Set(Object.values(H.ACCADE))];
  assert.ok(nomi.includes('uso di Filo') && nomi.includes('lavori'), 'il catalogo ha l’uso di Filo e i lavori in corso');
  for (const n of nomi) assert.match(desc, new RegExp(`A sinistra quello che sta accadendo \\([^)]*\\b${n}\\b`), `«${n}» manca fra le carte di sinistra`);
  for (const c of CAP.all()) for (const k of ['desc', 'invoke', 'doesNot']) assert.doesNotMatch(c[k] || '', /\{carteSinistra\}/);
});

// #1696.1 — l'installazione in silenzio alla chiusura è una voce delle Preferenze, non la coda della frase per annullare.
test('aggiornamenti: l’opzione di Windows sta fra le Preferenze e «non installare l’aggiornamento» ha una frase sua', () => {
  const invoke = CAP.get('auto-update').invoke;
  const preferenze = invoke.split('Preferenze → Impostazioni avanzate → Aggiornamenti:')[1].split('.')[0];
  assert.match(preferenze, /«Installa gli aggiornamenti da solo»[^.]*e, su Windows, l’installazione in silenzio quando chiudi Filo/);
  const frase = invoke.split('. ').find((f) => f.includes('non installare l’aggiornamento'));
  assert.ok(frase, 'la frase per annullare a parole c’è');
  assert.doesNotMatch(frase, /Windows|in silenzio/, 'la frase per annullare non si porta dietro l’opzione delle Preferenze');
});
