// Quanto dura la prudenza dopo una lettura (#1508, #1508.1): cosa vale una risposta di Filo riletta da un'altra
// conversazione. PURO: esce da SN_FILO_CONTESTO, che lo carica. Regole: tests/unit/fontiDelFilo.test.mjs.

(function (global) {
  'use strict';

  const peggioreFra = (letture) => letture.reduce((c, l) => Math.max(c, l.classe), 1);

  // Decisione dell'owner (D-556): tre giorni dall'ultima lettura vera. Quello che si eredita passa di risposta in risposta
  // con l'ora di quella lettura, o chi usa Filo ogni giorno non ne uscirebbe mai. Una voce per classe, la più recente: con
  // una sola per tutte, un file letto oggi allungherebbe la vita di una pagina letta l'altro ieri.
  const PRUDENZA_MS = 3 * 24 * 60 * 60 * 1000;
  function unisciLetture(letture, { ora = Date.now() } = {}) {
    const perClasse = new Map();
    for (const l of Array.isArray(letture) ? letture : []) {
      const classe = Number(l && l.classe);
      if (!Number.isInteger(classe) || classe < 2 || classe > 5) continue;
      // Un'ora che non si legge o nel futuro vale adesso: nel dubbio resta la prudenza.
      const t = Date.parse(l.ts);
      const quando = Number.isFinite(t) ? Math.min(t, ora) : ora;
      if (quando < ora - PRUDENZA_MS || quando <= (perClasse.get(classe) || 0)) continue;
      perClasse.set(classe, quando);
    }
    return [...perClasse].sort((a, b) => b[0] - a[0]).map(([classe, t]) => ({ classe, ts: new Date(t).toISOString() }));
  }

  // Cosa aveva letto la conversazione di una risposta. Salvata prima del campo, la peggiore fra le fonti della chat. Testi
  // da fuori e parole dell'utente li conta daFuoriDi.
  function classeSua(m, fontiDellaChat = null) {
    if (!m || m.role === 'user' || global.SN_FILO_CONTESTO.daFuoriIl(m)) return 1;
    const c = Number(m.classeLetta);
    if (Number.isInteger(c) && c >= 1 && c <= 5) return c;
    let peggiore = 1;
    for (const f of Array.isArray(fontiDellaChat) ? fontiDellaChat : []) {
      const k = Number(f && f.classe);
      if (Number.isInteger(k) && k > peggiore && k <= 5) peggiore = k;
    }
    return peggiore;
  }
  const ereditateDi = (m) => (m && m.role !== 'user' && Array.isArray(m.ereditate) ? m.ereditate : []);

  // Riletta apposta (una ricerca, la conversazione per id) vale la classe peggiore: ciò che la sua chat aveva letto sempre,
  // ciò che aveva ereditato finché dura.
  function classeDelMessaggio(m, fontiDellaChat = null, ora = Date.now()) {
    return Math.max(classeSua(m, fontiDellaChat), peggioreFra(unisciLetture(ereditateDi(m), { ora })));
  }
  function classeDelleRisposte(messaggi, fontiDellaChat = null) {
    return (Array.isArray(messaggi) ? messaggi : []).reduce((c, m) => Math.max(c, classeDelMessaggio(m, fontiDellaChat)), 1);
  }

  // Quello che una risposta porta nelle altre conversazioni senza che nessuno la rilegga: il suo e l'ereditato, con l'ora in
  // cui fu letto. Prima del campo `lette` quell'ora non c'è, e vale quella della risposta.
  const lettureDi = (m) => [...(classeSua(m) > 1 && Array.isArray(m.lette) ? m.lette : [{ classe: classeSua(m), ts: m.ts }]), ...ereditateDi(m)];

  // `_output` di un'azione che riporta risposte passate senza una lettura nuova.
  function comeEsito(letture, ora = Date.now()) {
    const vive = unisciLetture(letture, { ora });
    return vive.length ? { classeLetta: peggioreFra(vive), letture: vive } : {};
  }

  // Le risposte di altre chat nel tratto (#1508) hanno la forma di una ricerca fra le chat, come i ricordi: stato, uscite e
  // accoglienza le contano uguali. `classeLetta` è già risolta da src/main/services/contestoFilo.js (messaggiDi). Della
  // chat di adesso conta solo ciò che le sue risposte avevano ereditato: ciò che ha letto lei lo tiene il main.
  function trattoComeAzione(visti, { chatCorrente = null, ora = Date.now() } = {}) {
    const esito = comeEsito((Array.isArray(visti) ? visti : []).filter((m) => m && !m.riga)
      .flatMap((m) => (m.chat === chatCorrente ? ereditateDi(m) : lettureDi(m))), ora);
    return esito.letture ? { type: 'CERCA_CHAT', _tratto: true, _executed: true, _output: esito } : null;
  }

  // Il tratto e un ricordo ripescato da solo non sono una lettura di questa conversazione; il testo da fuori che un ricordo
  // porta sì.
  const passata = (a) => !!a && !!(a._tratto || a._auto) && !!a._output;
  function senzaEreditate(a) {
    if (!passata(a)) return a;
    const { classeLetta: _c, letture: _l, ...resto } = a._output;
    return { ...a, _output: resto };
  }

  // Le azioni davanti al modello divise fra ciò che ha letto questa conversazione (`sue`) e ciò che la sua risposta eredita.
  // `altrui`: azione → ora, gli esiti di altre conversazioni; `classeDi(a)`: la classe di ciò che un'azione ha letto.
  function dividi(davanti, { altrui = null, classeDi = () => 1, ora = Date.now() } = {}) {
    const lista = Array.isArray(davanti) ? davanti : [];
    const altrove = (a) => !!altrui && altrui.has(a);
    const letture = lista.flatMap((a) => [
      ...(passata(a) && Array.isArray(a._output.letture) ? a._output.letture : []),
      ...(altrove(a) ? [{ classe: classeDi(senzaEreditate(a)), ts: altrui.get(a) }] : []),
    ]);
    return { sue: lista.filter((a) => !altrove(a)).map(senzaEreditate), ereditate: unisciLetture(letture, { ora }) };
  }

  global.SN_PRUDENZA = {
    PRUDENZA_MS, unisciLetture, classeDelMessaggio, classeDelleRisposte, classeSua, lettureDi, comeEsito, trattoComeAzione, senzaEreditate, dividi,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
