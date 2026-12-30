// Quali applicazioni del computer Filo può guardare e usare (#1007): tre stati scelti dall'utente più «chiede la prima
// volta» per quelle mai viste, e il costo di cambiarli dalla chat. Solo regole, niente I/O: le usano il gate di
// USA_COMPUTER, il setter delle preferenze e la pagina. Prove: tests/unit/appPermesse.test.mjs.
(function (global) {
  'use strict';

  const STATI = Object.freeze(['usa', 'guarda', 'mai', 'chiede']);
  const PREDEFINITO = 'chiede';
  const ETICHETTE = Object.freeze({ usa: 'Può usarla', guarda: 'Solo guardarla', mai: 'Mai', chiede: 'Chiede la prima volta' });
  const TETTO_NOME = 80;

  // Cosa ogni stato lascia fare senza chiedere: 0 no, 1 chiede, 2 sì; [guardare, usare].
  const PORTATA = Object.freeze({ mai: [0, 0], guarda: [2, 0], chiede: [1, 1], usa: [2, 2] });
  // Fra più voci che nominano la stessa applicazione vince la più stretta.
  const STRETTEZZA = Object.freeze({ mai: 0, guarda: 1, chiede: 2, usa: 3 });

  const SINONIMI = (() => {
    const m = {};
    const metti = (stato, parole) => { for (const p of parole) m[p] = stato; };
    metti('usa', ['usa', 'usare', 'usarla', 'usala', 'puo usarla', 'puoi usarla', 'puo usare', 'permetti', 'permessa', 'permesso',
      'consenti', 'consentita', 'si', 'sì', 'tutto', 'usa e guarda', 'guarda e usa', 'use', 'allow', 'yes']);
    metti('guarda', ['guarda', 'guardare', 'guardarla', 'solo guardare', 'solo guardarla', 'solo guarda', 'leggi', 'leggere',
      'solo leggere', 'sola lettura', 'solo lettura', 'vedere', 'solo vedere', 'read', 'read only', 'look', 'view']);
    metti('mai', ['mai', 'no', 'vietata', 'vieta', 'vietato', 'non toccare', 'non toccarla', 'non toccare mai', 'blocca',
      'bloccata', 'niente', 'nessuno', 'never', 'deny', 'block']);
    metti('chiede', ['chiede', 'chiedi', 'chiede la prima volta', 'chiedi la prima volta', 'chiedimi', 'togli', 'rimuovi',
      'dimentica', 'predefinito', 'di serie', 'come le nuove', 'ask']);
    return m;
  })();

  function minuscolo(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  }
  /** La chiave di un'applicazione: «Microsoft Excel», «EXCEL.EXE» ed «excel» si confrontano per parole. */
  function chiave(nome) {
    return minuscolo(nome).replace(/\.(exe|app)$/u, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }
  const parole = (k) => (k ? k.split(' ') : []);
  function contiene(grande, piccola) {
    if (!piccola.length || piccola.length > grande.length) return false;
    for (let i = 0; i + piccola.length <= grande.length; i++) {
      if (piccola.every((p, j) => grande[i + j] === p)) return true;
    }
    return false;
  }
  /** «Excel» nomina «Microsoft Excel» e viceversa: una voce vale se le sue parole stanno di fila nel nome, o il contrario. */
  function nomina(kVoce, kApp) {
    if (!kVoce || !kApp) return false;
    if (kVoce === kApp) return true;
    const v = parole(kVoce);
    const a = parole(kApp);
    return contiene(a, v) || contiene(v, a);
  }

  // Salvate come { «nome come detto»: stato }: il nome è anche quello che la pagina mostra; i punti no, che fanno da percorso.
  const elenco = (impostazioni) => {
    const a = impostazioni && impostazioni.altreApp && impostazioni.altreApp.applicazioni;
    return a && typeof a === 'object' && !Array.isArray(a) ? a : {};
  };
  const statoValido = (s) => (STATI.includes(s) ? s : null);
  const nomeSalvato = (nome) => String(nome || '').replace(/\.(exe|app)$/iu, '').replace(/[.\s]+/g, ' ').trim();

  /** Lo stato di un'applicazione per le impostazioni date: la voce più stretta fra quelle che la nominano, o «chiede». */
  function statoDi(impostazioni, applicazione) {
    const k = chiave(applicazione);
    let meglio = null;
    for (const [kv, v] of Object.entries(elenco(impostazioni))) {
      const s = statoValido(v);
      if (!s || s === PREDEFINITO || !nomina(chiave(kv), k)) continue;
      if (!meglio || STRETTEZZA[s] < STRETTEZZA[meglio]) meglio = s;
    }
    return meglio || PREDEFINITO;
  }

  /** 'si' | 'chiede' | 'no' per un gesto: `leggi` vuole guardare, ogni altro gesto vuole usare. */
  function consente(stato, gesto) {
    const p = PORTATA[statoValido(stato) || PREDEFINITO];
    const v = gesto === 'leggi' ? p[0] : p[1];
    return v === 2 ? 'si' : v === 1 ? 'chiede' : 'no';
  }

  /** Il costo di un cambio chiesto a Filo: stringere 1, allargare un'applicazione segnata «mai» 4 (parola scritta),
   *  ogni altro allargamento 2 (un OK). Senza stato di partenza noto si conta come da «mai». */
  function costoCambio(da, a) {
    const pa = PORTATA[statoValido(a) || PREDEFINITO];
    const daNoto = statoValido(da);
    const pd = PORTATA[daNoto || 'mai'];
    const allarga = pa.some((x, i) => x > pd[i]);
    if (!allarga) return 1;
    return !daNoto || daNoto === 'mai' ? 4 : 2;
  }

  function statoDetto(s) {
    const k = minuscolo(s).replace(/[«»"'.!]/g, ' ').replace(/\s+/g, ' ').trim();
    return SINONIMI[k] || null;
  }

  /** Il valore detto a voce («Excel: usa; Banca: mai», o { applicazione, stato }, o un elenco) → { voci } | { rifiuto }. */
  function leggiValore(v) {
    let pezzi = [];
    if (Array.isArray(v)) pezzi = v;
    else if (v && typeof v === 'object') pezzi = [v];
    else pezzi = String(v == null ? '' : v).split(/[;\n]+/);
    const voci = [];
    for (const p of pezzi) {
      let nome = '';
      let detto = '';
      if (p && typeof p === 'object') {
        nome = String(p.applicazione ?? p.app ?? p.nome ?? '');
        detto = String(p.stato ?? p.valore ?? '');
      } else {
        const t = String(p || '').trim();
        if (!t) continue;
        const m = t.match(/^(.*?)\s*(?:[:=]|->|→)\s*(.+)$/u);
        if (!m) return { rifiuto: `in «${t.slice(0, 60)}» manca lo stato: scrivi l'applicazione, i due punti e usa, guarda, mai o chiede` };
        [, nome, detto] = m;
      }
      nome = nome.replace(/\s+/g, ' ').trim();
      if (!nome) return { rifiuto: 'manca il nome dell\'applicazione' };
      if (nome.length > TETTO_NOME) return { rifiuto: `il nome «${nome.slice(0, 40)}…» è più lungo di ${TETTO_NOME} caratteri` };
      if (!chiave(nome)) return { rifiuto: `«${nome}» non è il nome di un'applicazione` };
      if (chiave(nome) === 'filo') return { rifiuto: 'Filo non usa sé stesso con le mani: le sue finestre restano fuori in ogni caso' };
      const stato = statoDetto(detto);
      if (!stato) return { rifiuto: `«${String(detto).trim().slice(0, 40)}» non è uno stato: usa, guarda, mai o chiede` };
      voci.push({ nome, stato });
    }
    if (!voci.length) return { rifiuto: 'manca l\'applicazione' };
    return { voci };
  }

  /** Il pezzo delle impostazioni che scrive le voci; «chiede» resta come voce tolta (la fusione non cancella le chiavi).
   *  Cambia tutte le voci che nominano l'applicazione: con la più stretta che vince, una rimasta indietro annullerebbe il cambio. */
  function partialDi(voci, impostazioni) {
    const esistenti = elenco(impostazioni);
    const applicazioni = {};
    for (const { nome, stato } of voci) {
      const k = chiave(nome);
      const gia = Object.keys(esistenti).filter((kv) => nomina(chiave(kv), k));
      if (!gia.length) applicazioni[nomeSalvato(nome)] = stato;
      for (const kv of gia) applicazioni[kv] = stato;
    }
    return { altreApp: { applicazioni } };
  }

  /** Il costo di scrivere un pezzo di `altreApp.applicazioni` sopra le impostazioni di adesso (senza: come da «mai»). */
  function costoDelPezzo(applicazioni, attuali) {
    let c = 1;
    for (const [nome, stato] of Object.entries(applicazioni && typeof applicazioni === 'object' ? applicazioni : {})) {
      c = Math.max(c, costoCambio(attuali ? statoDi(attuali, nome) : null, statoValido(stato) || PREDEFINITO));
    }
    return c;
  }

  /** Le applicazioni scelte dall'utente, per la pagina: nome e stato, senza le voci tolte, in ordine di nome. */
  function scelte(impostazioni) {
    return Object.entries(elenco(impostazioni))
      .filter(([, v]) => statoValido(v) && v !== PREDEFINITO)
      .map(([nome, stato]) => ({ nome, stato }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
  }

  global.SN_APP_PERMESSE = Object.freeze({
    STATI, PREDEFINITO, ETICHETTE, TETTO_NOME, chiave, nomina, nomeSalvato, statoDi, consente, costoCambio, costoDelPezzo, statoDetto,
    leggiValore, partialDi, scelte,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
