// Il limite settimanale della chiave personale (#3148), logica PURA: percentuale, azzeramento, stato e modalità leggera da
// quello che dicono OpenRouter (GET /api/v1/key) e il server (walletState). Non legge niente e non blocca niente: il limite
// vero lo tiene OpenRouter. Regole: tests/unit/limiteSettimanale.test.mjs.

(function (global) {
  'use strict';

  const GIORNO_MS = 24 * 60 * 60 * 1000;
  const SETTIMANA_MS = 7 * GIORNO_MS;
  const SOGLIA_LEGGERA = 90;
  const CHIAVE_PROPRIA = 'Intanto puoi usare una tua chiave OpenRouter.';

  const numero = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  // Un istante come lo manda chi capita: millisecondi, ISO, o un timestamp Firestore.
  function istante(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'string') { const t = Date.parse(v); return Number.isFinite(t) ? t : null; }
    if (typeof v === 'object') {
      const s = numero(v._seconds != null ? v._seconds : v.seconds);
      return s == null ? null : s * 1000;
    }
    return null;
  }

  // Lunedì 00:00 UTC strettamente dopo `ora`: alle 00:00 di lunedì l'azzeramento è appena avvenuto.
  function prossimoAzzeramento(ora = Date.now()) {
    const d = new Date(ora);
    const mezzanotte = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    const giorni = ((8 - d.getUTCDay()) % 7) || 7;
    return mezzanotte + giorni * GIORNO_MS;
  }
  function inizioSettimana(ora = Date.now()) {
    return prossimoAzzeramento(ora) - SETTIMANA_MS;
  }

  // Il giorno nel fuso di chi legge: lunedì 00:00 UTC è ancora domenica a ovest di Greenwich.
  function nomeGiorno(ms) {
    return new Date(ms).toLocaleDateString('it-IT', { weekday: 'long' });
  }
  const stessoGiorno = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
  // «lunedì», «alle 19:00» se è oggi, «giovedì 31 dicembre» oltre la settimana; `conA` è per «fino a…».
  // Mai «domani»: la domenica sera si legge lo stesso «lunedì».
  function quando(ms, ora = Date.now()) {
    if (ms == null || !Number.isFinite(ms)) return null;
    if (stessoGiorno(ms, ora)) {
      const t = `alle ${new Date(ms).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;
      return { testo: t, conA: t };
    }
    const testo = ms - ora < SETTIMANA_MS
      ? nomeGiorno(ms)
      : new Date(ms).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
    return { testo, conA: `a ${testo}` };
  }

  const datiChiave = (chiave) => {
    const d = chiave && typeof chiave === 'object' ? (chiave.data && typeof chiave.data === 'object' ? chiave.data : chiave) : null;
    return d && typeof d === 'object' ? d : null;
  };
  // Quanto del limite della settimana è usato, 0–100, o null se OpenRouter non lo dice (chiave senza tetto, risposta strana).
  function percentuale(chiave) {
    const d = datiChiave(chiave);
    const limite = d ? numero(d.limit) : null;
    if (limite == null || limite <= 0) return null;
    const resto = numero(d.limit_remaining);
    let usato = resto != null ? limite - resto : null;
    if (usato == null && d.limit_reset === 'weekly') usato = numero(d.usage_weekly);
    return percentualeDa(usato, limite);
  }
  // La regola sola della percentuale, per la pagina dell'uso, Gestione → Utenti e l'elenco in chat (#3148): un limite
  // nullo o ignoto è un trattino.
  function percentualeDa(usato, limite) {
    const u = numero(usato);
    const l = numero(limite);
    if (u == null || l == null || l <= 0) return null;
    return Math.max(0, Math.min(100, (u / l) * 100));
  }
  // La cifra intera che si mostra: per difetto, come il testo.
  function interaDi(p) {
    return p == null || !Number.isFinite(p) ? null : Math.floor(p + 1e-9);
  }
  // Un numero che non si conosce è un trattino; 99,6 non è ancora 100, ma 19,9999999 (11 − 8,8 in virgola mobile) è 20.
  function testoPercentuale(p) {
    return p == null || !Number.isFinite(p) ? '–' : `${Math.floor(p + 1e-9)}%`;
  }

  function sogliaDi(server) {
    const s = numero(server && server.sogliaLeggera);
    return s != null && s > 0 && s <= 100 ? s : SOGLIA_LEGGERA;
  }

  // Lo stato della settimana. `chiave`: la risposta di GET /api/v1/key con la chiave personale, letta a `lettaIl`;
  // `server`: l'ultimo walletState; `limiteVisto`: l'ultimo 402 della chiave personale; `chiavePropria`: risponde la
  // chiave dell'utente, e la modalità leggera non si applica; `inAttesa`: in lista d'attesa, senza chiave personale.
  // Una lettura o un 402 della settimana prima non contano: OpenRouter ha già azzerato.
  function calcola({ chiave = null, lettaIl = null, server = null, ora = Date.now(), limiteVisto = null, chiavePropria = false, inAttesa = false } = {}) {
    const azzeraIl = prossimoAzzeramento(ora);
    const inizio = azzeraIl - SETTIMANA_MS;
    const letta = istante(lettaIl);
    const fresca = Boolean(datiChiave(chiave)) && (letta == null || letta >= inizio);
    const pct = fresca ? percentuale(chiave) : null;
    const visto = istante(limiteVisto);
    const vistoOra = visto != null && visto >= inizio;
    // Una lettura dopo il 402 dice meglio di lui (un limite personale alzato nel frattempo).
    const limite = pct != null && (letta == null || !vistoOra || letta >= visto) ? pct >= 100 : vistoOra;
    const soglia = sogliaDi(server);

    const freno = server && server.frenoComune;
    const finoFreno = freno ? istante(freno.fino) : null;
    const frenoAcceso = Boolean(freno && freno.acceso === true) && !(finoFreno != null && finoFreno <= ora);
    let perche = null;
    let fino = null;
    if ((pct != null && pct >= soglia) || limite) { perche = 'soglia'; fino = azzeraIl; }
    if (frenoAcceso) {
      if (!perche) perche = 'freno';
      fino = finoFreno == null ? fino : Math.max(fino || 0, finoFreno);
    }
    const accesa = Boolean(perche) && !chiavePropria && !inAttesa;

    let stato = 'normale';
    if (inAttesa) stato = 'attesa';
    else if (limite) stato = 'limite';
    else if (accesa) stato = 'leggera';
    else if (pct == null) stato = 'sconosciuto';
    return {
      percentuale: pct, testoPercentuale: testoPercentuale(pct), azzeraIl, giorno: nomeGiorno(azzeraIl), stato,
      sogliaLeggera: soglia, limite, chiavePropria: Boolean(chiavePropria),
      leggera: { accesa, perche: accesa ? perche : null, fino: accesa ? fino : null },
    };
  }

  // La frase del 402 sulla chiave personale (§ 3.3), con il giorno vero dell'azzeramento e la strada della chiave propria.
  function fraseLimite({ ora = Date.now(), azzeraIl = null } = {}) {
    const q = quando(azzeraIl != null ? azzeraIl : prossimoAzzeramento(ora), ora);
    return `hai raggiunto il limite di questa settimana. Si riparte ${q.testo}. ${CHIAVE_PROPRIA}`;
  }
  // La chiave propria senza credito e, dietro, anche la personale al limite.
  function fraseLimiteDopoChiavePropria({ ora = Date.now(), azzeraIl = null } = {}) {
    const q = quando(azzeraIl != null ? azzeraIl : prossimoAzzeramento(ora), ora);
    return `OpenRouter ha rifiutato la tua chiave (il suo credito è finito) e hai raggiunto anche il limite di questa settimana: si riparte ${q.testo}. Ricarica il tuo conto OpenRouter per continuare subito.`;
  }
  // L'avviso all'ingresso in modalità leggera (§ 6).
  function fraseLeggera({ fino = null, ora = Date.now() } = {}) {
    const q = quando(istante(fino), ora);
    return q ? `Fino ${q.conA} rispondo con un modello più leggero.` : 'Per un po’ rispondo con un modello più leggero.';
  }

  global.SN_LIMITE_SETTIMANALE = {
    SOGLIA_LEGGERA, SETTIMANA_MS, CHIAVE_PROPRIA,
    prossimoAzzeramento, inizioSettimana, nomeGiorno, quando, istante, percentuale, percentualeDa, interaDi, testoPercentuale, calcola,
    fraseLimite, fraseLimiteDopoChiavePropria, fraseLeggera,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
