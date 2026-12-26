// Come partono le sessioni delle routine (doc config/routines): quante insieme, da quale account per prima, quali
// account sono esclusi, la routine riservati (#2069), e le pause in corso a parole.
// Logica pura: la pagina di gestione e il main rifiutano gli stessi valori.

(function (global) {
  'use strict';

  // `manutentoreAcceso`: il pacemaker accende il manutentore (SPEC-MANUTENTORE § 4) solo se l'owner l'ha acceso.
  // `unitWindows`: la parte Windows degli unit al cancello di fusione (#2225); il server la manda alla corsa.
  // `fila*` e `giro*`: la fila e il giro di lettura (SPEC-FILA § 2-3, #3033, #3042), coi valori di partenza in
  // SN_FB_TRANSITIONS.FILA_CONFIG.
  const CHIAVI = Object.freeze(['maxSessions', 'priorityAccount', 'accountAOff', 'accountBOff', 'manutentoreAcceso', 'riservatiOff', 'riservatiTetto', 'unitWindows',
    'filaAccesa', 'filaTetto', 'filaEsclusi', 'filaSogliaIncagliatoOre', 'filaMinimo', 'giroQuanti', 'giroMaxFila', 'giroControlloDopoGiorni',
    'gruppoCancello']);
  // I numeri interi del giro di lettura: [minimo, massimo] contro un valore scritto male, con la parola per il rifiuto.
  const GIRO_NUMERI = Object.freeze({
    filaMinimo: [0, 100000, 'Fila minima'],
    giroQuanti: [1, 500, 'Feedback letti per giro'],
    giroMaxFila: [1, 500, 'Promossi al massimo per giro'],
    giroControlloDopoGiorni: [0, 3650, 'Giorni dopo cui parte il controllo di Haiku'],
  });
  // Tetti larghi contro un valore scritto male, non scelte: la fila ha 200 lavori alla partenza, una soglia di 12 ore.
  const FILA_TETTO_MAX = 100000;
  const FILA_ESCLUSI_MAX = 500;
  const FILA_VOCE_MAX = 300;
  const FILA_SOGLIA_MAX_ORE = 24 * 365;
  const filaPartenza = () => ((global.SN_FB_TRANSITIONS && global.SN_FB_TRANSITIONS.FILA_CONFIG) || {});
  // Vuoto = si alternano, che è il comportamento senza il campo.
  const ACCOUNT = Object.freeze(['', 'A', 'B']);
  // Il primo vale anche senza il campo, come per il server (unitFusione.modoWindowsDi) e il workflow.
  const UNIT_WINDOWS = Object.freeze(['toccati', 'tutti', 'spento']);
  // Quanti lavori server prova insieme il cancello (#4017): gemello di routine/gruppoCancello.quantiDi, tenuto uguale da
  // una prova del server (test/gruppo-cancello-4017.test.js).
  const GRUPPO_CANCELLO = Object.freeze({ min: 1, max: 10, partenza: 5 });
  const gruppoValido = (n) => Number.isInteger(n) && n >= GRUPPO_CANCELLO.min && n <= GRUPPO_CANCELLO.max;

  function limiti() {
    const A = (global.SN_CONST && global.SN_CONST.AUTOMATION) || {};
    return {
      min: Number.isFinite(A.MAX_SESSIONS_MIN) ? A.MAX_SESSIONS_MIN : 1,
      max: Number.isFinite(A.MAX_SESSIONS_MAX) ? A.MAX_SESSIONS_MAX : 40,
      predefinito: Number.isFinite(A.MAX_SESSIONS_DEFAULT) ? A.MAX_SESSIONS_DEFAULT : 20,
    };
  }

  /** Il documento come lo legge il server: campo assente = comportamento di oggi. */
  function leggiDoc(doc) {
    const d = doc && typeof doc === 'object' ? doc : {};
    const { min, max, predefinito } = limiti();
    const n = Math.round(Number(d.maxSessions));
    return {
      maxSessions: Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : predefinito,
      priorityAccount: ACCOUNT.includes(d.priorityAccount) ? d.priorityAccount : '',
      accountAOff: d.accountAOff === true,
      accountBOff: d.accountBOff === true,
      manutentoreAcceso: d.manutentoreAcceso === true,
      riservatiOff: d.riservatiOff === true,
      riservatiTetto: tettoDi(d.riservatiTetto, max, predefinito),
      unitWindows: UNIT_WINDOWS.includes(d.unitWindows) ? d.unitWindows : UNIT_WINDOWS[0],
      gruppoCancello: gruppoValido(Number(d.gruppoCancello)) ? Number(d.gruppoCancello) : GRUPPO_CANCELLO.partenza,
      ...filaDi(d),
    };
  }

  // La fila come la legge il server: gemello di routine/fila.configDa, tenuto uguale da una prova del server
  // (test/fila-lettura-3033.test.js). Un campo assente o storto vale la partenza.
  function filaDi(d) {
    const P = filaPartenza();
    const tetto = Number(d.filaTetto);
    const soglia = Number(d.filaSogliaIncagliatoOre);
    return {
      filaAccesa: d.filaAccesa === true,
      filaTetto: Number.isInteger(tetto) && tetto >= 1 ? tetto : P.filaTetto,
      filaEsclusi: Array.isArray(d.filaEsclusi)
        ? vociPulite(d.filaEsclusi.filter((v) => typeof v === 'string')).filter((v) => v.length <= FILA_VOCE_MAX).slice(0, FILA_ESCLUSI_MAX)
        : (P.filaEsclusi || []).slice(),
      filaSogliaIncagliatoOre: Number.isFinite(soglia) && soglia > 0 ? soglia : P.filaSogliaIncagliatoOre,
      ...giroDi(d, P),
    };
  }

  /** I numeri del giro di lettura come li legge il server (fila.configDa): fuori intervallo vale la partenza. PURA. */
  function giroDi(d, P) {
    const out = {};
    for (const k of Object.keys(GIRO_NUMERI)) {
      const [min, max] = GIRO_NUMERI[k];
      const n = Number(d[k]);
      out[k] = Number.isInteger(n) && n >= min && n <= max ? n : P[k];
    }
    return out;
  }

  const vociPulite = (lista) => [...new Set(lista.map((v) => String(v == null ? '' : v).trim().replace(/\\+/g, '/').replace(/^\.\//, '')).filter(Boolean))];

  /** Un elenco di file esclusi dalla fila: percorsi del repo con le barre normali, una cartella con «/» in fondo. PURA. */
  function esclusiValidi(raw) {
    const lista = Array.isArray(raw) ? raw : (typeof raw === 'string' ? raw.split(/[\n,]/) : null);
    if (!lista) return { ok: false, testo: 'File esclusi dalla fila: ci vuole un elenco di percorsi. Non salvato.' };
    const voci = vociPulite(lista);
    if (voci.length > FILA_ESCLUSI_MAX) {
      return { ok: false, testo: `File esclusi dalla fila: ${voci.length} voci, ne stanno ${FILA_ESCLUSI_MAX}. Non salvato.` };
    }
    const storta = voci.find((v) => v.length > FILA_VOCE_MAX || v.startsWith('/') || v.split('/').includes('..'));
    if (storta) return { ok: false, testo: `File esclusi dalla fila: «${storta.slice(0, 60)}» non è un percorso del repo. Non salvato.` };
    return { ok: true, voci };
  }

  // La routine riservati senza un tetto scritto ha il predefinito comune, come il server (policy.tettoRiservatiOf).
  function tettoDi(raw, max, predefinito) {
    const n = Math.floor(Number(raw));
    return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : predefinito;
  }

  /**
   * I soli campi ricevuti, controllati. Un valore storto NON si aggiusta in
   * silenzio: si rifiuta dicendo l'intervallo, perché chi scrive sappia cosa
   * è rimasto sul server.
   * @returns {{ok:true, valori:Object}|{ok:false, testo:string}}
   */
  function valida(patch) {
    const p = patch && typeof patch === 'object' ? patch : {};
    const valori = {};
    if (p.maxSessions != null) {
      const { min, max } = limiti();
      const scritto = String(p.maxSessions).trim().replace(',', '.');
      const n = scritto === '' ? NaN : Number(scritto);
      if (!Number.isInteger(n) || n < min || n > max) {
        return { ok: false, testo: `Freno d'emergenza: ci vuole un numero intero da ${min} a ${max}. Non salvato.` };
      }
      valori.maxSessions = n;
    }
    if (p.riservatiTetto != null) {
      const { max } = limiti();
      const scritto = String(p.riservatiTetto).trim().replace(',', '.');
      const n = scritto === '' ? NaN : Number(scritto);
      if (!Number.isInteger(n) || n < 1 || n > max) {
        return { ok: false, testo: `Sessioni della routine riservati: ci vuole un numero intero da 1 a ${max}. Non salvato.` };
      }
      valori.riservatiTetto = n;
    }
    if (p.priorityAccount != null) {
      if (!ACCOUNT.includes(p.priorityAccount)) {
        return { ok: false, testo: 'Account prioritario: vale «A», «B», oppure niente (si alternano). Non salvato.' };
      }
      valori.priorityAccount = p.priorityAccount;
    }
    if (p.unitWindows != null) {
      if (!UNIT_WINDOWS.includes(p.unitWindows)) {
        return { ok: false, testo: `Unit su Windows: vale ${UNIT_WINDOWS.map((m) => `«${m}»`).join(', ')}. Non salvato.` };
      }
      valori.unitWindows = p.unitWindows;
    }
    if (p.gruppoCancello != null) {
      const scritto = String(p.gruppoCancello).trim();
      const n = scritto === '' ? NaN : Number(scritto);
      if (!gruppoValido(n)) {
        return { ok: false, testo: `Lavori server provati insieme: ci vuole un numero intero da ${GRUPPO_CANCELLO.min} a ${GRUPPO_CANCELLO.max}. Non salvato.` };
      }
      valori.gruppoCancello = n;
    }
    if (p.filaTetto != null) {
      const scritto = String(p.filaTetto).trim();
      const n = scritto === '' ? NaN : Number(scritto);
      if (!Number.isInteger(n) || n < 1 || n > FILA_TETTO_MAX) {
        return { ok: false, testo: `Tetto della fila: ci vuole un numero intero da 1 a ${FILA_TETTO_MAX}. Non salvato.` };
      }
      valori.filaTetto = n;
    }
    if (p.filaSogliaIncagliatoOre != null) {
      const scritto = String(p.filaSogliaIncagliatoOre).trim().replace(',', '.');
      const n = scritto === '' ? NaN : Number(scritto);
      if (!Number.isFinite(n) || n <= 0 || n > FILA_SOGLIA_MAX_ORE) {
        return { ok: false, testo: `Soglia del lavoro incagliato: ci vogliono delle ore, più di 0 e al più ${FILA_SOGLIA_MAX_ORE}. Non salvato.` };
      }
      valori.filaSogliaIncagliatoOre = n;
    }
    if (p.filaEsclusi != null) {
      const e = esclusiValidi(p.filaEsclusi);
      if (!e.ok) return e;
      valori.filaEsclusi = e.voci;
    }
    for (const k of Object.keys(GIRO_NUMERI)) {
      if (p[k] == null) continue;
      const [min, max, nome] = GIRO_NUMERI[k];
      const scritto = String(p[k]).trim();
      const n = scritto === '' ? NaN : Number(scritto);
      if (!Number.isInteger(n) || n < min || n > max) return { ok: false, testo: `${nome}: ci vuole un numero intero da ${min} a ${max}. Non salvato.` };
      valori[k] = n;
    }
    for (const chiave of ['accountAOff', 'accountBOff', 'manutentoreAcceso', 'riservatiOff', 'filaAccesa']) {
      if (p[chiave] == null) continue;
      if (typeof p[chiave] !== 'boolean') {
        return { ok: false, testo: `${chiave}: ci vuole vero o falso. Non salvato.` };
      }
      valori[chiave] = p[chiave];
    }
    return { ok: true, valori };
  }

  /** Esclusi tutti e due: nessuna sessione può partire. Non è un errore, ma va detto. */
  function nessunAccount(stato) {
    const s = stato && typeof stato === 'object' ? stato : {};
    return s.accountAOff === true && s.accountBOff === true;
  }

  /**
   * Il prioritario è stato escluso: la priorità scelta non vale più e si lavora
   * sull'altro. Due controlli che dicono il contrario vanno spiegati, o chi
   * guarda non sa più quale account sta consumando.
   * @returns {''|'A'|'B'} l'account che resta, vuoto se la priorità vale ancora.
   */
  function prioritarioIgnorato(stato) {
    const s = leggiDoc(stato);
    if (!s.priorityAccount || nessunAccount(s)) return '';
    const escluso = s.priorityAccount === 'A' ? s.accountAOff : s.accountBOff;
    return escluso ? (s.priorityAccount === 'A' ? 'B' : 'A') : '';
  }

  // L'esito che ha messo in pausa un'accensione, a parole (#996); il codice resta accanto, fra parentesi.
  const MOTIVI_PAUSA = Object.freeze({
    http_429: 'troppe accensioni per claude.ai',
    http_402: 'crediti finiti',
    http_401: 'claude.ai rifiuta il token di accensione',
    http_403: 'claude.ai rifiuta il token di accensione',
    http_404: 'claude.ai non trova la routine',
    network: 'claude.ai non raggiungibile',
    dead_round: 'accesa, ma la sessione non è partita',
    quota_account: 'settimana dell\'account finita',
  });

  // La voce morta a settimana finita che ha fermato le altre dello stesso account (pauseDa del server, `da`, #2807).
  function routineDi(da) {
    const d = typeof da === 'string' ? da : '';
    if (d.startsWith('server')) return 'la routine server';
    if (d.startsWith('riservati')) return 'la routine riservati';
    if (d === 'reteAperta') return 'la routine a rete aperta';
    return d === 'A' || d === 'B' ? 'la routine normale' : 'un\'altra sua routine';
  }

  function motivoPausa(perche) {
    const p = typeof perche === 'string' ? perche : '';
    if (MOTIVI_PAUSA[p]) return p.startsWith('http_') ? `${MOTIVI_PAUSA[p]} (HTTP ${p.slice(5)})` : MOTIVI_PAUSA[p];
    const http = /^http_(\d{3})$/.exec(p);
    if (http) return Number(http[1]) >= 500 ? `claude.ai in errore (HTTP ${http[1]})` : `claude.ai ha rifiutato l'accensione (HTTP ${http[1]})`;
    return 'accensione non riuscita';
  }

  /**
   * Una pausa in corso (pauseDa del server) in parole: `testo` per la riga, `dettaglio` per il suo hover. Null se la
   * voce non è una pausa leggibile o è già scaduta a `nowMs`. `contoDi: 'routine'` per una voce che conta le sue
   * accensioni, non quelle del suo account (la riservati).
   * @param {string} chi «Account A», «La routine server»…
   */
  function pausaInParole(chi, voce, nowMs, { contoDi = 'account' } = {}) {
    const v = voce && typeof voce === 'object' ? voce : null;
    const fino = v ? Number(v.finoMs) : NaN;
    if (!Number.isFinite(fino) || fino <= nowMs) return null;
    const ora = new Date(fino).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    const stessoGiorno = new Date(fino).toDateString() === new Date(nowMs).toDateString();
    const domani = new Date(nowMs);
    domani.setDate(domani.getDate() + 1);
    const quando = stessoGiorno ? `alle ${ora}`
      : new Date(fino).toDateString() === domani.toDateString() ? `a domani alle ${ora}`
        : `al ${new Date(fino).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })} alle ${ora}`;
    const msg = typeof v.dettaglio === 'string' ? v.dettaglio.trim() : '';
    const testo = `${chi} in pausa fino ${quando}: ${motivoPausa(v.perche)}.${msg ? ` «${msg}»` : ''}`;
    const strikes = Math.max(1, Math.floor(Number(v.strikes) || 1));
    const oggi = Math.max(0, Math.floor(Number(v.oggi) || 0));
    // Un giro nato morto non è un rifiuto di claude.ai: l'accensione era passata.
    const [tanti, uno] = v.perche === 'dead_round' ? ['accensioni di fila senza sessione', 'fallimento'] : ['rifiuti di fila', 'rifiuto'];
    const righe = [
      v.perche === 'quota_account'
        ? `Si è accesa ${routineDi(v.da)} dello stesso account e la sessione non è partita: senza crediti della settimana si fermano tutte fino allo stesso momento.`
        : strikes > 1 ? `${strikes} ${tanti}: la pausa raddoppia a ogni ${uno}, fino a un giorno.`
          : `La pausa raddoppia a ogni ${uno} di fila, fino a un giorno.`,
    ];
    // La routine server senza un account noto non ha un conto del giorno da dire.
    if (contoDi === 'routine') righe.push(`Accensioni di oggi di questa routine: ${oggi}.`);
    else if (v.account === undefined || v.account === 'A' || v.account === 'B') righe.push(`Accensioni di oggi su quell'account: ${oggi}.`);
    return { testo, dettaglio: righe.join(' ') };
  }

  // Perché la routine riservati non parte per i compiti, dall'ultima decisione del pacemaker (pacemaker.decideRiservati).
  const STATI_RISERVATI = Object.freeze({
    riservati_work: 'accesa',
    off: 'ferma: routine spente',
    off_manutentore: 'ferma: routine spente dal manutentore',
    riservati_off: 'spenta: si usa la routine normale',
    riservati_no_routine_id: 'ferma: manca l’id della routine su claude.ai',
    riservati_no_token: 'ferma: manca il token di accensione',
    riservati_account_off: 'ferma: i suoi account sono esclusi',
    riservati_crediti_riserva: 'ferma: i suoi account hanno i crediti in riserva',
    riservati_paused: 'in pausa',
    riservati_voci_ferme: 'ferma: nessun account pronto',
    riservati_tetto: 'al suo tetto di sessioni',
    sessions_full: 'ferma: sessioni in parallelo al completo',
    parallelismo_pieno: 'ferma: il parallelismo del manutentore è al completo',
    posti_alla_sequenza: 'ferma: i posti liberi vanno ai lavori che vengono prima nell’ordine',
    riservati_awaiting_probe: 'sta partendo',
    no_riservati_work: 'nessun compito per lei',
  });

  /**
   * Lo stato della routine riservati in una riga (vociDa del server): cosa ha deciso il pacemaker sui compiti all'ultimo
   * giro e quante volte l'ha accesa oggi, manutentore compreso. '' se il pacemaker non ne ha ancora scritto niente.
   */
  function statoRiservati(voce) {
    const v = voce && typeof voce === 'object' ? voce : {};
    const perche = typeof v.perche === 'string' ? v.perche : '';
    if (!perche) return '';
    const stato = STATI_RISERVATI[perche] || 'ferma: stato non leggibile';
    const oggi = Math.max(0, Math.floor(Number(v.oggi) || 0));
    const accese = oggi === 0 ? 'mai accesa oggi' : oggi === 1 ? 'accesa una volta oggi' : `accesa ${oggi} volte oggi`;
    return perche === 'riservati_work' ? `${accese[0].toUpperCase()}${accese.slice(1)}.` : `${stato[0].toUpperCase()}${stato.slice(1)}; ${accese}.`;
  }

  global.SN_ROUTINE_SESSIONI = {
    CHIAVI, ACCOUNT, UNIT_WINDOWS, GRUPPO_CANCELLO, GIRO_NUMERI, FILA_TETTO_MAX, FILA_SOGLIA_MAX_ORE, limiti, leggiDoc, valida, nessunAccount, prioritarioIgnorato, motivoPausa,
    pausaInParole, statoRiservati,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
