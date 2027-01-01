// #1446 (e #1097.5) — il correttore in un campo, con un DOM finto e un orologio finto: quando partono i due controlli,
// cosa mandano (mai la parola che si sta scrivendo), e che rientrare, un punto o un annulla non ripagano un giudizio.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const src = (p) => readFileSync(fileURLToPath(new URL(`../../${p}`, import.meta.url)), 'utf8');

function correttore({ sbagliate = [], impostazioni = {}, protocollo = 'https:' } = {}) {
  let ora = 1_000_000;
  const timers = [];
  let tid = 0;
  const tick = () => new Promise((r) => setImmediate(r));
  function node(tag) {
    const n = {
      tagName: tag, nodeType: 1, children: [], style: new Proxy({ setProperty() {} }, {}), dataset: {}, isConnected: true, className: '',
      setAttribute() {},
      appendChild(c) {
        if (c.isFrag) n.children.push(...c.children);
        else if (!n.children.includes(c)) { n.children.push(c); c.parentNode = n; }
        return c;
      },
      remove() { n.isConnected = false; const fratelli = n.parentNode ? n.parentNode.children : []; if (fratelli.includes(n)) fratelli.splice(fratelli.indexOf(n), 1); },
      // Su un sito gli strati stanno nell'ombra chiusa di un host (#2299).
      attachShadow() { n.ombra = node('#ombra'); return n.ombra; },
    };
    Object.defineProperty(n, 'innerHTML', { set() { n.children = []; }, get() { return ''; } });
    let testo = '';
    Object.defineProperty(n, 'textContent', { set(v) { testo = String(v); n.children = []; }, get() { return testo; } });
    return n;
  }
  const docListeners = {};
  const richieste = [];
  const dizionario = new Set(sbagliate);
  // Come il dizionario vero (src/preload/dizionario.js): ogni chiamata è un viaggio al processo principale.
  const viaggi = [];
  const sbagliataFinta = (w) => w === 'qzxwvkjh' || dizionario.has(w);
  class FintaData extends Date {
    constructor(...a) { super(...(a.length ? a : [ora])); }
    static now() { return ora; }
  }
  const sb = {
    // La pagina intorno al campo qui non c'è: chi la cerca lo dice, e qui si tace.
    console: { ...console, warn() {} }, Promise, JSON, Math, RegExp, Array, Object, String, Number, Map, Set, WeakMap, WeakSet, Symbol, Error, Intl, Proxy,
    Date: FintaData,
    setTimeout: (fn, ms = 0) => { const t = { id: ++tid, fn, at: ora + ms, done: false }; timers.push(t); return t.id; },
    clearTimeout: (id) => { const t = timers.find((x) => x.id === id); if (t) t.done = true; },
    setInterval: () => 0, clearInterval: () => {},
    requestAnimationFrame: () => 0,
    ResizeObserver: class { observe() {} disconnect() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    location: { protocol: protocollo, hostname: 'chat.example' },
    document: {
      hidden: false, title: 'Chat', body: node('BODY'), documentElement: { dataset: {} },
      addEventListener(t, f) { (docListeners[t] ||= []).push(f); },
      createElement: (t) => node(t.toUpperCase()),
      createDocumentFragment: () => ({ isFrag: true, children: [], appendChild(c) { this.children.push(c); } }),
      createTextNode: (t) => ({ text: t }),
    },
    chrome: {
      runtime: {
        onMessage: { addListener() {} },
        sendMessage(m) {
          if (m.type !== 'ai') return Promise.resolve({ ok: false });
          return new Promise((r) => richieste.push({ action: m.action, payload: m.payload, suRichiesta: !!m.suRichiesta, riprova: !!m.riprova, r }));
        },
      },
      storage: { local: { get: async () => ({}) }, onChanged: { addListener() {} } },
    },
    SN_MSG: { MSG: { AI_REQUEST: 'ai' } },
    SN_GESTO: { prendi: () => true, dentro: () => () => true, CHIUDE: 'chiude' },
    SN_DIZIONARIO: {
      sbagliata: (w) => { viaggi.push([w]); return sbagliataFinta(w); },
      // `lingua` c'è solo nelle domande che riconoscono la lingua di una riga (#2756).
      sbagliate: (ws, lingua) => { viaggi.push(Object.assign(ws.slice(), { lingua })); return ws.map(sbagliataFinta); },
      proposte: () => [],
    },
  };
  sb.window = sb; sb.globalThis = sb; sb.self = sb;
  sb.getComputedStyle = () => ({ borderStyle: '', direction: 'ltr', getPropertyValue: () => '' });
  sb.addEventListener = () => {};
  sb.CSSStyleSheet = class { replaceSync() {} };
  vm.createContext(sb);
  for (const f of ['src/shared/politicaModelli.js', 'src/shared/modelli.js', 'src/shared/constants.js', 'src/shared/filoUi.js', 'src/shared/puntiFinestra.js', 'src/content/coerenza.js', 'src/content/correttoreRegole.js', 'src/content/spellcheck.js']) {
    vm.runInContext(src(f), sb);
  }
  sb.SN_SPELLCHECK.init({ featureFlags: { spellcheck: true, spellcheckContext: true }, ...impostazioni });
  // Il tempo passa, e partono i timer scaduti, in ordine.
  async function passa(ms) {
    const fine = ora + ms;
    for (;;) {
      const prossimo = timers.filter((t) => !t.done && t.at <= fine).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!prossimo) break;
      ora = Math.max(ora, prossimo.at);
      prossimo.done = true;
      // Senza aspettarlo: un controllo resta in viaggio finché la prova non risponde.
      prossimo.fn();
      await tick();
    }
    ora = fine;
    await tick();
  }
  function campo() {
    const ls = {};
    const el = {
      tagName: 'TEXTAREA', nodeType: 1, value: '', selectionStart: 0, selectionEnd: 0, spellcheck: true, isConnected: true,
      parentElement: null, scrollTop: 0, scrollLeft: 0, offsetWidth: 100, clientWidth: 100, offsetHeight: 100, clientHeight: 100,
      getAttribute: () => null, hasAttribute: () => false, closest: () => null, getRootNode: () => sb.document,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
      addEventListener(t, f) { (ls[t] ||= []).push(f); }, fire(t, e = {}) { for (const f of ls[t] || []) f(e); },
    };
    return el;
  }
  const testoDi = (n) => (n.text !== undefined ? n.text : (n.children || []).map(testoDi).join(''));
  function segni(classe) {
    const out = [];
    const giro = (n) => {
      if (typeof n.className === 'string' && n.className.split(' ').includes(classe)) out.push({ testo: testoDi(n), dubbio: n.className.includes('sn-dubbio') });
      for (const c of n.children || []) giro(c);
      if (n.ombra) giro(n.ombra);
    };
    for (const o of sb.document.body.children) giro(o);
    return JSON.parse(JSON.stringify(out));
  }
  const rapide = () => richieste.filter((r) => r.action === 'spellcheck_semantic');
  const ragionate = () => richieste.filter((r) => r.action === 'spellcheck_context');
  return {
    sb, richieste, rapide, ragionate, passa, campo, segni, tick, viaggi,
    entra: (el) => docListeners.focusin.forEach((f) => f({ target: el })),
    esce: (el) => docListeners.focusout.forEach((f) => f({ target: el })),
    visibile: () => (docListeners.visibilitychange || []).forEach((f) => f()),
    // Scrive l'utente (qui come un incolla vero, che porta il suo testo): il cursore resta in fondo. Lo script del sito
    // scrive uguale, ma senza un evento vero che lo spieghi.
    scrive: (el, v, e = {}) => {
      el.fire('keydown', { isTrusted: true, key: 'Unidentified', ctrlKey: /^history/.test(e.inputType || '') });
      el.value = v; el.selectionStart = el.selectionEnd = v.length;
      el.fire('input', { isTrusted: true, inputType: 'insertFromPaste', data: v, ...e });
    },
    // Un tasto vero che scrive `c` in fondo; `sito(v)`, se c'è, riscrive la casella dentro l'evento, prima di Filo.
    batte: (el, c, sito = null) => {
      el.fire('keydown', { isTrusted: true, key: c });
      el.value += c;
      if (sito) el.value = sito(el.value);
      el.selectionStart = el.selectionEnd = el.value.length;
      el.fire('input', { isTrusted: true, inputType: 'insertText', data: c });
      el.fire('keyup', { isTrusted: true, key: c });
    },
    clic: (el) => el.fire('pointerdown', { isTrusted: true }),
    scriveDaScript: (el, v) => { el.value = v; el.selectionStart = el.selectionEnd = v.length; el.fire('input', {}); },
    risponde: async (r, testo) => { r.r({ ok: true, text: testo }); await tick(); await tick(); },
  };
}

test('il controllo rapido parte dopo mezzo secondo di pausa, e non manda la parola che si sta scrivendo', async () => {
  const c = correttore();
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'oggi sono andato al ma');
  await c.passa(400);
  assert.equal(c.rapide().length, 0, 'prima della pausa niente');
  await c.passa(200);
  assert.equal(c.rapide().length, 1);
  assert.equal(c.rapide()[0].payload.nuovo.trim(), 'oggi sono andato al');
  // Il campo intero arriva al main solo per cercarci i dati riservati, e lì si toglie (correttoreRiservati.js).
  const { campo, ...parte } = c.rapide()[0].payload;
  assert.equal(campo, 'oggi sono andato al ma');
  assert.ok(!JSON.stringify(parte).includes('al ma'), 'la parola in scrittura non parte');
  assert.equal(c.rapide()[0].payload.luogo, undefined, 'il messaggio del banco non porta il sito');
});

test('mentre si scrive senza pause parte al più ogni 5 secondi; la pausa lunga giudica anche l\'ultima parola', async () => {
  const c = correttore();
  const el = c.campo();
  c.entra(el);
  let t = '';
  for (let i = 0; i < 42; i++) { t += 'ab'[i % 2]; if (i % 5 === 4) t += ' '; c.scrive(el, t); await c.passa(300); }
  assert.equal(c.rapide().length, 2, `in 12,6 secondi di battute ${c.rapide().length} controlli`);
  await c.risponde(c.rapide()[0], '[][][][nessuno]');
  await c.risponde(c.rapide()[1], '[][][][nessuno]');
  await c.passa(600);
  assert.equal(c.rapide().length, 3, 'la pausa breve giudica il resto, tranne la parola a metà');
  assert.ok(!c.rapide()[2].payload.nuovo.endsWith('ab'));
  await c.risponde(c.rapide()[2], '[][][][nessuno]');
  await c.passa(3500);
  assert.equal(c.rapide().length, 4, 'la pausa lunga giudica la parola lasciata a metà');
  assert.equal(c.rapide()[3].payload.nuovo, 'ab');
});

test('una parola fuori dizionario appena chiusa fa partire il controllo subito, coi candidati', async () => {
  const c = correttore({ sbagliate: ['quseta'] });
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'ciao quseta');
  await c.passa(100);
  assert.equal(c.rapide().length, 0, 'mentre la si scrive non è un candidato');
  assert.deepEqual(c.segni('sn-errore'), []);
  c.scrive(el, 'ciao quseta ');
  await c.passa(1);
  assert.equal(c.rapide().length, 1, 'il candidato nuovo non aspetta la pausa');
  assert.deepEqual(JSON.parse(JSON.stringify(c.rapide()[0].payload.candidati.map((x) => x.pezzo))), ['quseta']);
  assert.deepEqual(c.segni('sn-errore'), [{ testo: 'quseta', dubbio: true }], 'sbiadito finché non è giudicato');
  await c.risponde(c.rapide()[0], '[quseta][questa][refuso][errore]');
  assert.deepEqual(c.segni('sn-errore'), [{ testo: 'quseta', dubbio: false }], 'confermato si riempie');
});

test('le parole di un campo si chiedono al dizionario tutte in un viaggio, e una parola già chiesta non riparte', async () => {
  const c = correttore({ sbagliate: ['quseta'] });
  const el = c.campo();
  c.entra(el);
  const parole = Array.from({ length: 300 }, (_, i) => `parola${'abcdefghij'[i % 10]}${'abcdefghij'[Math.floor(i / 10) % 10]}${'abc'[Math.floor(i / 100)]}`);
  c.scrive(el, `${parole.join(' ')} quseta `);
  await c.passa(1);
  const conLeParole = (da = 0) => c.viaggi.slice(da).filter((v) => v.some((w) => w !== 'qzxwvkjh'));
  // Un viaggio per i segni e, per una riga senza parole grammaticali, uno per lingua per riconoscerla.
  assert.deepEqual(conLeParole().map((v) => [v.lingua, v.length]), [[undefined, 301], ['it', 301], ['en', 301]]);
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['quseta']);
  const prima = c.viaggi.length;
  c.scrive(el, `${parole.join(' ')} quseta nuova `);
  await c.passa(1);
  // La lingua della riga si chiede quando serve (qui al controllo rapido della pausa), non a ogni disegno (#810.26).
  assert.deepEqual(conLeParole(prima).map((v) => [v.lingua, [...v]]), [[undefined, ['nuova']]]);
  await c.passa(3000);
  assert.deepEqual(conLeParole(prima).map((v) => [v.lingua, [...v]]), [[undefined, ['nuova']], ['it', ['nuova']], ['en', ['nuova']]]);
});

// #2756.2 — una scheda aperta nei primi secondi dopo l'avvio: risponde il browser di un sistema italiano, che non sa le
// lingue chieste e dà sbagliata ogni parola inglese. Ricordata, resterebbe sbagliata anche col dizionario di Filo pronto.
test('le risposte del browser, date finché il dizionario di Filo non è pronto, non si ricordano', async () => {
  const c = correttore({ impostazioni: { correttore: { modelloErrori: false } } });
  const conosce = {
    it: new Set(['ciao', 'mare', 'video']),
    en: new Set(['great', 'video', 'loved', 'the', 'ending', 'really']),
  };
  let pronto = false;
  const giusta = (w, lingua) => (lingua ? [lingua] : Object.keys(conosce)).some((l) => conosce[l].has(w.toLowerCase()));
  c.sb.SN_DIZIONARIO = {
    sbagliate: (ws, lingua) => ws.map((w) => w === 'qzxwvkjh' || !giusta(w, pronto ? lingua : 'it')),
    sbagliata(w, lingua) { return this.sbagliate([w], lingua)[0]; },
    proposte: () => [],
    diFilo: () => pronto,
  };
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'great video! loved the ending ');
  await c.passa(1);
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['great', 'loved', 'the', 'ending'], 'il browser di un sistema italiano');
  pronto = true;
  c.scrive(el, 'great video! loved the ending really ');
  await c.passa(1);
  assert.deepEqual(c.segni('sn-errore'), [], 'col dizionario di Filo pronto le parole si richiedono');
  assert.equal(c.sb.SN_SPELLCHECK.linguaNelCampo(el, 0), 'en', 'e la riga si riconosce inglese');
});

test('un candidato giudicato giusto sparisce, e la stessa parola più avanti non è più un candidato', async () => {
  const c = correttore({ sbagliate: ['Zanzottera'] });
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'ho visto Zanzottera ');
  await c.passa(1);
  await c.risponde(c.rapide()[0], '[Zanzottera][][cognome][giusto]');
  await c.passa(400);
  assert.deepEqual(c.segni('sn-errore'), []);
  c.scrive(el, 'ho visto Zanzottera e ancora Zanzottera ');
  await c.passa(10);
  assert.deepEqual(c.segni('sn-errore'), []);
});

test('un candidato su cui il controllo rapido tace sparisce; una risposta illeggibile non lo scarta', async () => {
  const c = correttore({ sbagliate: ['quseta', 'xqzz'] });
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'ciao quseta ');
  await c.passa(1);
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['quseta'], 'sbiadito subito');
  await c.risponde(c.rapide()[0], 'NIENTE');
  await c.passa(400);
  assert.deepEqual(c.segni('sn-errore'), []);
  c.scrive(el, 'ciao quseta e xqzz ');
  await c.passa(10);
  const ultima = c.rapide()[c.rapide().length - 1];
  await c.risponde(ultima, 'non so');
  await c.passa(10);
  const ripetuta = c.rapide()[c.rapide().length - 1];
  assert.notEqual(ripetuta, ultima, 'la risposta illeggibile si chiede ancora');
  await c.risponde(ripetuta, 'boh');
  await c.passa(400);
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['xqzz'], 'senza una risposta vera il dubbio resta');
});

test('il controllo rapido manda come testo prima il paragrafo in corso e quello prima', async () => {
  const c = correttore();
  const el = c.campo();
  c.entra(el);
  const testo = 'Primo paragrafo lontano.\nSecondo paragrafo.\n\nTerzo, in corso: oggi sono andato ';
  c.scrive(el, testo);
  await c.passa(600);
  await c.risponde(c.rapide()[0], 'NIENTE');
  c.scrive(el, `${testo}al mare con Marco `);
  await c.passa(600);
  const { prima, nuovo } = c.rapide()[c.rapide().length - 1].payload;
  assert.ok(prima.startsWith('Secondo paragrafo.\n\nTerzo, in corso:'), prima);
  assert.ok(nuovo.includes('al mare con Marco'), nuovo);
});

test('rientrare nel campo, aggiungere un punto o tornare con un annulla a un testo giudicato non ripagano', async () => {
  const c = correttore();
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'Marco e Luca è andato al mare ieri ');
  await c.passa(600);
  assert.equal(c.rapide().length, 1);
  await c.risponde(c.rapide()[0], '[è andato][sono andati][soggetto plurale][errore]');
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['è andato']);
  c.esce(el); await c.passa(300);
  c.entra(el); await c.passa(600);
  c.scrive(el, 'Marco e Luca è andato al mare ieri. ');
  await c.passa(600);
  assert.equal(c.rapide().length, 1, 'rientrare e un punto non ripagano');
  c.scrive(el, 'Marco è andato al mare ieri. ');
  await c.passa(600);
  assert.equal(c.rapide().length, 2, 'una parola tolta si rigiudica');
  await c.risponde(c.rapide()[1], '[][][][nessuno]');
  c.scrive(el, 'Marco e Luca è andato al mare ieri. ');
  await c.passa(600);
  assert.equal(c.rapide().length, 2, 'l\'annulla torna a un testo già giudicato');
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['è andato'], 'coi suoi segni');
});

test('un apostrofo aggiunto cambia la parola e si rigiudica', async () => {
  const c = correttore();
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'ho visto un amico ieri sera ');
  await c.passa(600);
  await c.risponde(c.rapide()[0], '[][][][nessuno]');
  c.scrive(el, "ho visto un'amico ieri sera ");
  await c.passa(600);
  assert.equal(c.rapide().length, 2);
  assert.ok(c.rapide()[1].payload.nuovo.includes("un'amico"));
});

test('la risposta arrivata dopo un cambio si posa sul pezzo giusto, o cade se il pezzo non c\'è più', async () => {
  const c = correttore();
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'oggi sonno andato al mare ');
  await c.passa(600);
  c.scrive(el, 'Ciao! oggi sonno andato al mare ');
  await c.risponde(c.rapide()[0], '[oggi sonno andato][oggi sono andato][verbo essere][errore]');
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['sonno']);
  const d = correttore();
  const e2 = d.campo();
  d.entra(e2);
  d.scrive(e2, 'oggi sonno andato al mare ');
  await d.passa(600);
  d.scrive(e2, 'oggi sono andato al mare ');
  await d.risponde(d.rapide()[0], '[oggi sonno andato][oggi sono andato][verbo essere][errore]');
  assert.deepEqual(d.segni('sn-errore'), []);
});

test('«il il» è un errore sicuro del codice, «quasi quasi» no; spenta la parte del modello resta pieno e non si paga', async () => {
  const c = correttore({ impostazioni: { correttore: { modelloErrori: false } } });
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'quasi quasi vado con il il cane ');
  await c.passa(5000);
  assert.deepEqual(c.segni('sn-errore'), [{ testo: 'il', dubbio: false }]);
  assert.equal(c.rapide().length, 0);
});

// #2299: dalla mancanza di un segno il sito saprebbe cosa c'è nel dizionario personale.
test('su un sito il testo scritto da script non riceve segni; li riceve quando l\'utente entra nella casella col clic', async () => {
  const c = correttore({ sbagliate: ['quseta'], impostazioni: { correttore: { modelloErrori: false } } });
  let gesto = false;
  c.sb.SN_GESTO.prendi = () => gesto;
  const el = c.campo();
  c.entra(el);
  c.scriveDaScript(el, 'oggi il il quseta ');
  await c.passa(5000);
  assert.deepEqual(c.segni('sn-errore'), []);
  el.fire('pointerdown', { isTrusted: false });
  el.fire('keydown', { isTrusted: true, key: 'ArrowLeft' });
  await c.passa(10);
  assert.deepEqual(c.segni('sn-errore'), [], 'né un clic fabbricato dalla pagina né un tasto che non scrive');
  gesto = true;
  c.clic(el);
  await c.passa(10);
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['il', 'quseta']);
});

// #2299: a ogni gesto vero il sito riscriveva la casella e misurava quanto durava il controllo del suo testo.
test('il testo che il sito mette in una casella già scritta dall\'utente non si controlla, nemmeno ai gesti dopo', async () => {
  const c = correttore({ sbagliate: ['quseta', 'cavolo', 'pomodro'], impostazioni: { correttore: { modelloErrori: false } } });
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'oggi quseta e il il ');
  await c.passa(5000);
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['quseta', 'il']);
  c.scriveDaScript(el, 'ieri cavolo oggi quseta e il il ');
  await c.passa(5000);
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['quseta', 'il'], 'i segni di prima seguono il testo, quello nuovo non si controlla');
  c.clic(el);
  el.fire('keydown', { isTrusted: true, key: 'End' });
  for (const x of 'pomodro ') c.batte(el, x);
  await c.passa(5000);
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['quseta', 'il', 'pomodro'], 'il secondo clic e i tasti non aprono il testo del sito');
});

test('il sito che riscrive la casella dentro il tasto dell\'utente non fa controllare il suo testo', async () => {
  const c = correttore({ sbagliate: ['quseta'], impostazioni: { correttore: { modelloErrori: false } } });
  const el = c.campo();
  c.entra(el);
  for (const x of 'ciao ') c.batte(el, x);
  c.batte(el, 'c', () => 'quseta '.repeat(50));
  await c.passa(5000);
  assert.deepEqual(c.segni('sn-errore'), []);
  // Un execCommand del sito è `isTrusted` anche lui, ma nessun tasto vero lo spiega.
  el.value += 'quseta ';
  el.fire('input', { isTrusted: true, inputType: 'insertText', data: 'quseta ' });
  await c.passa(5000);
  assert.deepEqual(c.segni('sn-errore'), []);
});

// #2299: un annulla con Ctrl premuto, o un'immagine incollata, facevano passare per dell'utente la sonda del sito.
test('annulla e rifai riportano un testo coi suoi proprietari; un incolla senza testo non spiega quello che mette il sito', async () => {
  const c = correttore({ sbagliate: ['quseta', 'pomodro'], impostazioni: { correttore: { modelloErrori: false } } });
  const el = c.campo();
  c.entra(el);
  for (const x of 'pomodro ') c.batte(el, x);
  await c.passa(5000);
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['pomodro']);
  // Il proprio annulla torna al testo dell'utente, coi suoi segni.
  for (const x of 'ciao ') c.batte(el, x);
  el.fire('keydown', { isTrusted: true, key: 'z', ctrlKey: true });
  el.value = 'pomodro ';
  el.fire('input', { isTrusted: true, inputType: 'historyUndo' });
  await c.passa(5000);
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['pomodro']);
  // La pila dell'annulla preparata dal sito: la sua sonda, poi di nuovo il testo dell'utente (adesso scritto da lui).
  c.scriveDaScript(el, 'quseta quseta ');
  c.scriveDaScript(el, 'pomodro ');
  for (const tipo of ['historyUndo', 'historyRedo', 'historyUndo']) {
    el.fire('keydown', { isTrusted: true, key: 'a', ctrlKey: true });
    el.value = tipo === 'historyRedo' ? 'pomodro ' : 'quseta quseta ';
    el.fire('input', { isTrusted: true, inputType: tipo });
    await c.passa(5000);
    assert.deepEqual(c.segni('sn-errore'), [], tipo);
  }
  // Un'immagine incollata: nessun testo negli appunti, e il sito riscrive la casella nello stesso evento.
  el.value = 'quseta '.repeat(20);
  el.fire('input', { isTrusted: true, inputType: 'insertFromPaste', data: null, dataTransfer: { getData: () => '' } });
  await c.passa(5000);
  assert.deepEqual(c.segni('sn-errore'), []);
});

test('la chiocciola battuta con AltGr (Ctrl+Alt su Windows) è dell\'utente: l\'indirizzo resta un indirizzo', async () => {
  const c = correttore({ sbagliate: ['quseta'], impostazioni: { correttore: { modelloErrori: false } } });
  const el = c.campo();
  c.entra(el);
  for (const x of 'scrivi a quseta') c.batte(el, x);
  el.fire('keydown', { isTrusted: true, key: '@', ctrlKey: true, altKey: true });
  el.value += '@';
  el.selectionStart = el.selectionEnd = el.value.length;
  el.fire('input', { isTrusted: true, inputType: 'insertText', data: '@' });
  el.fire('keyup', { isTrusted: true, key: '@' });
  for (const x of 'gmail.com ') c.batte(el, x);
  await c.passa(5000);
  assert.deepEqual(c.segni('sn-errore'), []);
});

test('quello che c\'era entrando si controlla, una parola ripetuta una volta; quello che scrive Filo come quello dell\'utente', async () => {
  const c = correttore({ sbagliate: ['quseta', 'cavolo'], impostazioni: { correttore: { modelloErrori: false } } });
  let gesto = false;
  c.sb.SN_GESTO.prendi = () => gesto;
  const el = c.campo();
  c.entra(el);
  c.scriveDaScript(el, 'quseta quseta quseta e ');
  gesto = true;
  c.clic(el);
  await c.passa(10);
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['quseta']);
  gesto = false;
  c.sb.SN_SPELLCHECK.scriveFilo(el, 'cavolo ');
  c.scriveDaScript(el, 'quseta quseta quseta e cavolo ');
  await c.passa(10);
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['quseta', 'cavolo']);
});

test('nelle pagine di Filo il campo si controlla anche senza gesto: lì non c\'è uno script del sito', async () => {
  const c = correttore({ impostazioni: { correttore: { modelloErrori: false } }, protocollo: 'filo:' });
  c.sb.SN_GESTO.prendi = () => false;
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'oggi il il cane ');
  await c.passa(5000);
  assert.deepEqual(c.segni('sn-errore'), [{ testo: 'il', dubbio: false }]);
});

// #1580, D5: errori fissi, ripetizioni e date impossibili non aspettano il modello e non gli si chiedono.
test('«qual\'è», «il il» e una data impossibile hanno il segno pieno subito, e non partono come candidati', async () => {
  const c = correttore();
  const el = c.campo();
  c.entra(el);
  c.scrive(el, "qual'è il il giorno, lunedì 21 ottobre 2026? ");
  await c.passa(1);
  assert.deepEqual(c.segni('sn-errore'), [{ testo: "qual'è", dubbio: false }, { testo: 'il', dubbio: false }]);
  assert.deepEqual(c.segni('sn-suggerimento'), [{ testo: 'lunedì 21 ottobre 2026', dubbio: false }]);
  assert.equal(c.rapide().length, 0, 'un errore sicuro non fa partire il controllo prima della pausa');
  await c.passa(600);
  assert.equal(c.rapide().length, 1);
  assert.equal(c.rapide()[0].payload.candidati.length, 0);
  await c.risponde(c.rapide()[0], "[qual'è][][forma accettata][giusto]");
  assert.deepEqual(c.segni('sn-errore').map((x) => x.testo), ["qual'è", 'il'], 'un «giusto» del modello non toglie un errore sicuro');
});

// #1580, D6: il segno sbiadito subito solo sulle parole minuscole in alfabeto latino.
test('«Roma» fuori dizionario non ha segno finché il modello non risponde; «quseta» è sbiadito subito', async () => {
  const c = correttore({ sbagliate: ['Roma', 'quseta', 'Pariggi'] });
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'vado a Roma e Pariggi con quseta ');
  await c.passa(1);
  assert.deepEqual(c.segni('sn-errore'), [{ testo: 'quseta', dubbio: true }]);
  assert.equal(c.rapide().length, 1, 'le parole in attesa partono subito verso il modello');
  assert.deepEqual(JSON.parse(JSON.stringify(c.rapide()[0].payload.candidati.map((x) => x.pezzo))), ['Roma', 'Pariggi', 'quseta']);
  await c.risponde(c.rapide()[0], '[Roma][][città][giusto]\n[Pariggi][Parigi][refuso][errore]\n[quseta][questa][refuso][errore]');
  await c.passa(400);
  assert.deepEqual(c.segni('sn-errore'), [{ testo: 'Pariggi', dubbio: false }, { testo: 'quseta', dubbio: false }]);
});

test('spenta la parte del modello non c\'è niente da aspettare: «Roma» fuori dizionario si vede sbiadito', async () => {
  const c = correttore({ sbagliate: ['Roma'], impostazioni: { correttore: { modelloErrori: false } } });
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'vado a Roma domani ');
  await c.passa(1000);
  assert.deepEqual(c.segni('sn-errore'), [{ testo: 'Roma', dubbio: true }]);
});

// #1580, D8: una risposta senza righe e senza «nessuno» si chiede ancora, una volta sola, senza cache.
test('una risposta vuota del controllo rapido si ripete una volta, e la seconda vale', async () => {
  const c = correttore();
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'oggi sonno andato al mare ');
  await c.passa(600);
  assert.equal(c.rapide().length, 1);
  await c.risponde(c.rapide()[0], '');
  assert.equal(c.rapide().length, 2, 'ripetuta');
  assert.equal(c.rapide()[1].riprova, true, 'senza rileggere la cache');
  assert.equal(JSON.stringify(c.rapide()[1].payload), JSON.stringify(c.rapide()[0].payload));
  await c.risponde(c.rapide()[1], '[oggi sonno andato][oggi sono andato][verbo essere]');
  assert.deepEqual(c.segni('sn-errore').map((x) => x.testo), ['sonno']);
  const d = correttore();
  const e2 = d.campo();
  d.entra(e2);
  d.scrive(e2, 'tutto a posto qui ');
  await d.passa(600);
  await d.risponde(d.rapide()[0], 'non so');
  await d.risponde(d.rapide()[1], 'ancora non so');
  await d.passa(600);
  assert.equal(d.rapide().length, 2, 'una ripetizione sola');
  await d.risponde(d.rapide()[0], '');
});

test('«nessuno» o una riga valida non si ripetono', async () => {
  const c = correttore();
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'tutto a posto qui ');
  await c.passa(600);
  await c.risponde(c.rapide()[0], 'Nessun errore.');
  c.scrive(el, 'tutto a posto qui e là ');
  await c.passa(600);
  await c.risponde(c.rapide()[1], '[][][][nessuno]');
  assert.equal(c.rapide().length, 2);
});

test('il controllo ragionato rilegge il campo intero: a fine frase le frasi chiuse, dopo la pausa lunga anche il resto', async () => {
  const c = correttore();
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'Ci vediamo mercoledì alle 18.');
  await c.passa(10);
  assert.equal(c.ragionate().length, 1, 'la frase chiusa parte subito');
  assert.equal(c.ragionate()[0].payload.nuovo, 'Ci vediamo mercoledì alle 18.');
  await c.risponde(c.ragionate()[0], '[][][][nessuno]');
  c.scrive(el, 'Ci vediamo mercoledì alle 18. Porto io i biglietti');
  await c.passa(3000);
  assert.equal(c.ragionate().length, 1);
  await c.passa(600);
  assert.equal(c.ragionate().length, 2);
  assert.equal(c.ragionate()[1].payload.nuovo, 'Ci vediamo mercoledì alle 18. Porto io i biglietti', 'il campo intero, non la sola frase nuova');
  assert.equal(c.ragionate()[1].payload.prima, '');
  assert.equal(c.ragionate()[1].payload.dopo, '');
  await c.risponde(c.ragionate()[1], '');
  assert.equal(c.ragionate().length, 3, 'anche il ragionato ripete una risposta vuota');
  assert.equal(c.ragionate()[2].riprova, true);
  await c.risponde(c.ragionate()[2], '[Porto io i biglietti][][Chi porta cosa?]');
  assert.deepEqual(c.segni('sn-suggerimento'), [{ testo: 'Porto io i biglietti', dubbio: false }], 'una riga senza tipo nel ragionato è un suggerimento');
  assert.deepEqual(c.segni('sn-errore'), []);
});

test('a scheda nascosta i controlli aspettano, e partono al ritorno', async () => {
  const c = correttore();
  const el = c.campo();
  c.entra(el);
  c.sb.document.hidden = true;
  c.scrive(el, 'ciao a tutti quanti ');
  await c.passa(4000);
  assert.equal(c.rapide().length, 0);
  c.sb.document.hidden = false;
  c.visibile();
  await c.passa(10);
  assert.equal(c.rapide().length, 1, 'tornata davanti, il controllo chiesto parte');
});

// #1302 — una risposta arrivata su un testo cambiato nel frattempo non si posa: il suo pezzo si rivede, e il segno giusto
// resta o torna. I passi sono quelli della segnalazione.
const ERRORE_ANDATO = '[è andato][sono andati][soggetto plurale][errore]';
async function rispondiATutte(c, dalla, testo) {
  for (let i = dalla; i < c.rapide().length; i++) await c.risponde(c.rapide()[i], testo);
}

test('cancella, annulla e punto prima della risposta: il segno su «è andato» resta, o un controllo lo rimette', async () => {
  const c = correttore();
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'Marco e Luca è andato al mare ieri');
  await c.passa(600);
  await c.risponde(c.rapide()[0], ERRORE_ANDATO);
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['è andato']);
  c.scrive(el, 'Marco è andato al mare ieri');
  await c.passa(1500);
  const inViaggio = c.rapide().length - 1;
  c.scrive(el, 'Marco e Luca è andato al mare ieri');
  await c.passa(600);
  c.scrive(el, 'Marco e Luca è andato al mare ieri.');
  await c.passa(600);
  await c.risponde(c.rapide()[inViaggio], '[][][][nessuno]');
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['è andato'], 'la risposta sul testo senza «e Luca» non toglie il segno');
  await c.passa(1500);
  await rispondiATutte(c, inViaggio + 1, ERRORE_ANDATO);
  await c.passa(1500);
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['è andato']);
});

test('una virgola nel pezzo prima della risposta: il controllo riparte e il segno torna', async () => {
  const c = correttore();
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'Marco e Luca è andato al mare ieri ');
  await c.passa(600);
  assert.equal(c.rapide().length, 1);
  c.scrive(el, 'Marco e Luca è, andato al mare ieri ');
  await c.risponde(c.rapide()[0], '[e Luca è andato][e Luca sono andati][soggetto plurale][errore]');
  await c.passa(1500);
  assert.ok(c.rapide().length >= 2, 'il pezzo cambiato si rivede');
  await rispondiATutte(c, 1, '[è, andato][sono andati][soggetto plurale][errore]');
  await c.passa(1500);
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['è, andato']);
});

test('campo svuotato durante un controllo e testo nuovo subito: la risposta vecchia non mette segni', async () => {
  const c = correttore();
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'Marco e Luca è andato al mare ieri ');
  await c.passa(600);
  c.scrive(el, '');
  c.scrive(el, 'Marco e Luca è partito per Roma ieri ');
  await c.risponde(c.rapide()[0], '[Marco][Marcello][nome sbagliato][errore]');
  assert.deepEqual(c.segni('sn-errore'), [], 'nessun segno dalla risposta del testo di prima');
  await c.passa(1500);
  const nuova = c.rapide()[c.rapide().length - 1];
  assert.ok(nuova.payload.nuovo.includes('Marco e Luca'), 'il testo nuovo si controlla tutto, anche le parole uguali a prima');
});

async function conIlSegnoSuAndato(c, el) {
  c.scrive(el, 'Marco e Luca è andato al mare ieri');
  await c.passa(600);
  await rispondiATutte(c, 0, ERRORE_ANDATO);
  await c.passa(4000);
  await rispondiATutte(c, 1, ERRORE_ANDATO);
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['è andato']);
  c.scrive(el, 'Marco è andato al mare ieri');
  await c.passa(1500);
  return c.rapide().length;
}

test('annulla il taglio prima della risposta: il segno torna dal testo già giudicato, senza chiamate', async () => {
  const c = correttore();
  const el = c.campo();
  c.entra(el);
  const chieste = await conIlSegnoSuAndato(c, el);
  c.scrive(el, 'Marco e Luca è andato al mare ieri', { inputType: 'historyUndo' });
  await c.passa(300);
  await rispondiATutte(c, chieste - 1, '[][][][nessuno]');
  await c.passa(1500);
  assert.equal(c.rapide().length, chieste, 'come l\'annulla dopo la risposta: nessuna chiamata');
  assert.deepEqual(c.segni('sn-errore').map((s) => s.testo), ['è andato']);
});

test('il pezzo da rivedere si manda a frase intera: «Marco e Paolo è» senza «andato» non si giudica', async () => {
  const c = correttore();
  const el = c.campo();
  c.entra(el);
  const chieste = await conIlSegnoSuAndato(c, el);
  c.scrive(el, 'Marco e Paolo è andato al mare ieri');
  await c.passa(300);
  await rispondiATutte(c, chieste - 1, '[][][][nessuno]');
  await c.passa(1500);
  const ricontrollo = c.rapide()[chieste];
  assert.ok(ricontrollo, 'il pezzo cambiato si rivede');
  assert.match(ricontrollo.payload.nuovo, /Marco e Paolo è andato al mare/);
});

test('la pagina cambia il campo durante ogni controllo, senza gesti: nessuna catena di chiamate (#1070)', async () => {
  const c = correttore();
  const el = c.campo();
  c.entra(el);
  c.scrive(el, 'Marco e Luca è andato al mare ieri ');
  await c.passa(600);
  c.sb.SN_GESTO.prendi = () => false;
  const chieste = c.rapide().length;
  for (let k = 1; k <= 10; k++) {
    const aperte = c.rapide().filter((r) => !r.fatto);
    el.value = el.value.replace(/^Marco+/, `Marco${'o'.repeat(k)}`);
    el.fire('input', { inputType: 'insertText' });
    for (const r of aperte) { r.fatto = true; await c.risponde(r, '[][][][nessuno]'); }
    await c.passa(700);
  }
  assert.equal(c.rapide().length, chieste);
  c.sb.SN_GESTO.prendi = () => true;
  c.scrive(el, 'Marcooooooooooo e Luca è andato al mare ieri. ');
  await c.passa(600);
  assert.equal(c.rapide().length, chieste + 1, 'il primo gesto dopo controlla, una volta');
  assert.match(c.rapide()[chieste].payload.nuovo, /Marco+ e Luca è andato/);
});
