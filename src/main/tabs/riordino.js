// Il riordino automatico delle schede: chi si può archiviare, il testo non ancora inviato, i colori e le icone.
// Metodi nati da tabs.js: TabManager li aggancia al suo prototipo, `this` è il gestore delle schede.

const {
  chiaveFrame, hostOf, indirizzoCanonico, letturaNota, origineDi, senzaAncora, visioneNota
} = require('./comuni');
const { spingiAllaScheda } = require('../services/impostazioniPerOrigine');
const ProxyTab = require('../services/proxyTab');
const Cookies = require('../services/cookies');
const IconaScheda = require('../services/iconaScheda');
const GuardiaAppunti = require('../services/guardiaAppunti');
const ChiusuraConCaselle = require('./chiusuraConCaselle');
const TestoPagina = require('./testoPagina');
const ContatoriFinestra = require('../services/contatoriFinestra');
const ContatoriSicurezza = require('../services/contatoriSicurezza');
require('../../shared/tabColor');
require('../../shared/aspettoSchede');
const { compareRainbow } = globalThis.SN_TAB_COLOR;
const { riquadroArrivato } = require('../services/riquadroArrivato');
const { suRichiesta } = require('../services/suRichiesta');
// Una pagina bloccata non risponde mai alla lettura del testo: la pulizia va avanti senza il suo estratto (#1618).
const ESTRATTO_TETTO_MS = 1500;
// Lettura delle pagine più giudizio del modello: oltre, il giro finisce come giudizio mancato e la pulizia si sblocca.
const GIUDIZIO_TETTO_MS = 5 * 60_000;
const COLORI_TETTO_MS = 8000;
// Oltre, la pagina che arriva non è più la risposta all'invio di un modulo (#824).
const INVIO_PAGINA_MS = 120_000;
const PAGINA_DI_ACCESSO = /(?:^|[^a-z])(?:log-?in|sign-?in|accedi|accesso|auth|anmelden|connexion|iniciar-sesion)(?:[^a-z]|$)/i;
const chiaveDoppione = (u) => (globalThis.SN_TAB_TRIAGE ? globalThis.SN_TAB_TRIAGE.normalizeForDedup(u) : String(u || ''));
const sitoWeb = (u) => { try { return /^https?:/i.test(String(u || '')) ? Cookies.registrableOf(u) || '' : ''; } catch (_) { return ''; } };
// Un invio col testo dell'utente che il sito non ha tenuto: errore, rete caduta, o la pagina d'accesso di una sessione
// scaduta. Vale per la pagina e per i riquadri. `r`: { codice, fallito, accesso, pwPrima, prima: { dove, titolo } }.
const invioRespinto = (r) => !!r && (r.fallito || !(r.codice >= 200 && r.codice < 400) || r.accesso === true);
// Conta solo quello che nella pagina dell'invio non c'era: l'accesso fisso è in ogni pagina del sito (#824.3).
function accessoNuovo(r, p) {
  const prima = r.prima || {};
  const nuovo = (ora, era) => PAGINA_DI_ACCESSO.test(String(ora || '')) && !PAGINA_DI_ACCESSO.test(String(era || ''));
  return (!!p.pw && !r.pwPrima) || nuovo(p.dove, prima.dove) || nuovo(p.titolo, prima.titolo);
}
// La pagina che ha risposto, letta col tetto: una pagina bloccata non risponde.
async function leggiAccesso(frame) {
  if (!riquadroArrivato(frame)) return null;
  try {
    return await Promise.race([
      frame.executeJavaScript(globalThis.SN_ACCESSO_FISSO.CONTROLLA_JS, false),
      new Promise((r) => setTimeout(() => r(null), 1000)),
    ]);
  } catch (_) { return null; }
}

// Perché il giudizio sulle schede non è arrivato, detto all'utente, e la pagina dove si rimedia.
function percheGiudizioMancato(errore) {
  let perche = '';
  let pagina = null;
  try {
    const CE = globalThis.SN_CHAT_ERRORS;
    perche = String((errore && errore.userMessage) || (errore && CE ? CE.sentence(errore) : '') || '');
    pagina = errore && CE ? CE.rimedioPagina(errore) : null;
  } catch (_) {}
  return { perche, pagina };
}

function erroreDiPulizia(frase, code = '') {
  const e = new Error(frase);
  e.userMessage = frase;
  if (code) e.code = code;
  return e;
}

// Il testo della pagina per il giudizio, o '' se la pagina non risponde entro il tetto.
function leggiEstratto(tab) {
  let tetto = null;
  const lettura = Promise.resolve()
    .then(() => TestoPagina.leggi(tab.view.webContents, 800))
    .then((r) => (r && r.testo) || '', () => '');
  const scaduto = new Promise((r) => { tetto = setTimeout(() => r(''), ESTRATTO_TETTO_MS); });
  return Promise.race([lettura, scaduto]).finally(() => clearTimeout(tetto));
}

// Le schede che il riordino tiene insieme: lo stesso sito, o la stessa pagina di Filo (la home, le Preferenze).
function chiaveColore(url) {
  const host = hostOf(url);
  if (host) return host;
  try {
    const u = new URL(url);
    return u.protocol === 'filo:' && u.host ? `filo://${u.host}` : null;
  } catch (_) { return null; }
}

class RiordinoSchede {


  async _readSettings() {
    try { return await globalThis.SN_STORAGE?.getSettings?.(); } catch (_) { return null; }
  }

  async _autoArchiveTick() {
    if (this.incognito || this._triageRunning) return;
    const s = await this._readSettings();
    const aa = s && s.autoArchive;
    if (!aa || !aa.enabled || !aa.onIdle) return;
    const hours = Number(aa.idleHours) > 0 ? Number(aa.idleHours) : 6;
    if (Date.now() - this._lastAppInteractionAt < hours * 3600 * 1000) return;
    await this.runAutoTriage({ trigger: 'idle' });
    // Senza questo il giro ripartirebbe subito, all'infinito.
    this._lastAppInteractionAt = Date.now();
  }

  // Mai chiuse dalla pulizia, qualunque cosa decida il modello: l'attiva, quella con audio,
  // quella di un sito tenuto sempre aperto, quella con testo scritto e non inviato (#824, spec §2.1), la bloccata (#2086).
  _intoccabileDalTriage(tab) {
    return tab.id === this.activeId || !!tab.bloccata || this._sempreAperta(tab) || this._qualcosaDaPerdere(tab);
  }

  _testoNonInviato(tab) {
    return !!tab.formDirty || this._invioNonTenuto(tab) || this._bozzaLasciata(tab);
  }

  // Una bozza lasciata seguendo un collegamento vive nella pagina di prima, che Indietro rimette: protegge finché la scheda
  // resta sullo stesso sito (#824.2, scelta B dell'owner). L'invio lo segue _dopoInvio; ricarica e ritorno lì la chiudono.
  _bozzaDopoNavigazione(tab, prima, dopo) {
    const invio = [tab._invioPagina, tab._uscitaModulo].some((t) => t && Date.now() - t < INVIO_PAGINA_MS);
    tab._uscitaModulo = 0;
    const da = sitoWeb(prima);
    if (tab.formDirty && !invio && da && senzaAncora(prima) !== senzaAncora(dopo)) {
      tab._bozza = { sito: da, url: senzaAncora(prima) };
    } else if (tab._bozza && (sitoWeb(dopo) !== tab._bozza.sito || senzaAncora(dopo) === tab._bozza.url)) {
      tab._bozza = null;
    }
  }

  _bozzaLasciata(tab) {
    return !!tab._bozza && sitoWeb(tab.url) === tab._bozza.sito;
  }

  // Una ricarica decisa da Filo, non chiesta, non tocca una scheda così: il passaggio di «Resta connesso» e la
  // ricarica dopo la finestrella d'accesso la saltano (#759.2, #1629).
  _qualcosaDaPerdere(tab) {
    return !!tab && (!!tab.audible || this._testoNonInviato(tab));
  }

  // Un modulo col testo dell'utente mandato cambiando pagina: se il sito risponde con un errore, non
  // risponde o chiede di accedere, il testo vive solo nella pagina di prima (Indietro lo rimette).
  _dopoInvio(tab, url, httpResponseCode) {
    const NE = globalThis.SN_NET_ERROR;
    const paginaErrore = !!(NE && NE.isErrorPageUrl && NE.isErrorPageUrl(url));
    if (tab._invioPagina && Date.now() - tab._invioPagina < INVIO_PAGINA_MS) {
      tab._invioRespinto = {
        codice: Number(httpResponseCode) || 0, fallito: !!tab._invioFallito, accesso: null, caricata: false,
        pwPrima: !!tab._invioPwPrima, prima: tab._invioDa || null,
      };
    } else if (paginaErrore && tab._invioRespinto && tab._invioFallito) {
      // La pagina d'errore di Filo arriva con una navigazione sua, dopo quella fallita.
      tab._invioRespinto.fallito = true;
    } else {
      tab._invioRespinto = null;
    }
    tab._invioPagina = 0;
    tab._invioFallito = false;
    tab._invioPwPrima = false;
    tab._invioDa = null;
    // I riquadri se ne vanno col documento, e con loro le pagine di prima dei loro invii.
    tab._inviiRiquadri = null;
    tab._respintiRiquadri = null;
  }

  _invioNonTenuto(tab) {
    if (tab._respintiRiquadri && [...tab._respintiRiquadri.values()].some(invioRespinto)) return true;
    return invioRespinto(tab._invioRespinto);
  }

  // Un modulo col testo dell'utente mandato da un riquadro (anche di un altro sito): la risposta cambia pagina al
  // riquadro, e la si riconosce dal riquadro o dall'indirizzo del modulo (#824.4).
  _invioDaRiquadro(tab, azione, frame, { pwPrima = false, titolo = '' } = {}) {
    const url = senzaAncora(indirizzoCanonico(azione));
    if (!/^https?:\/\//i.test(url)) return;
    let nodo = null;
    let dove = '';
    try { nodo = frame.frameTreeNodeId ?? null; } catch (_) {}
    try { dove = new URL(frame.url).pathname; } catch (_) {}
    const adesso = Date.now();
    const inv = (tab._inviiRiquadri || []).filter((x) => adesso - x.at < INVIO_PAGINA_MS && !(x.url === url && x.nodo === nodo));
    inv.push({ at: adesso, url, nodo, pwPrima: pwPrima === true, prima: { dove, titolo: String(titolo || '') } });
    tab._inviiRiquadri = inv.slice(-10);
  }

  // Un errore, la rete caduta o la pagina d'accesso tengono il testo solo nella pagina di prima del riquadro (Indietro lo
  // rimette); un'altra pagina del riquadro, o il riquadro tolto, lo portano via. L'accesso lo legge _ricontrollaModuli.
  _rispostaDelRiquadro(tab, nodo, url, codice, fallito = false) {
    const u = senzaAncora(url);
    const adesso = Date.now();
    const inv = (tab._inviiRiquadri || []).filter((x) => adesso - x.at < INVIO_PAGINA_MS);
    const i = inv.findIndex((x) => (nodo != null && x.nodo === nodo) || x.url === u);
    const respinti = tab._respintiRiquadri || new Map();
    if (i >= 0) {
      const [x] = inv.splice(i, 1);
      const k = nodo != null ? nodo : x.nodo;
      respinti.set(k, { url: u, codice, fallito, accesso: null, pwPrima: !!x.pwPrima, prima: x.prima || null });
    } else if (nodo != null && respinti.has(nodo) && respinti.get(nodo).url !== u && !/^chrome-error:/i.test(String(url || ''))) {
      respinti.delete(nodo);
    }
    tab._inviiRiquadri = inv.length ? inv : null;
    tab._respintiRiquadri = respinti.size ? respinti : null;
  }

  // La pulizia decide da cosa c'è nei campi adesso, non da cosa c'era: ogni scheda
  // lo riconferma frame per frame (un campo svuotato dopo l'invio, un riquadro
  // sparito, un editor che ha messo il testo dopo l'ultimo segnale).
  // `testi`: la pagina dice anche cosa si perderebbe chiudendo Filo (primaDiAggiornare.js).
  async _ricontrollaModuli({ testi = false } = {}) {
    let chiesto = false;
    for (const tab of this.tabs) {
      let frames = [];
      try { frames = tab.view.webContents.mainFrame.framesInSubtree || []; } catch (_) {}
      // Senza l'elenco dei frame non si toglie niente: nel dubbio la scheda resta protetta.
      if (!frames.length) continue;
      const vivi = new Set(frames.map(chiaveFrame));
      for (const k of [...(tab._moduli || [])]) if (!vivi.has(k)) tab._moduli.delete(k);
      for (const k of [...(tab._impronte ? tab._impronte.keys() : [])]) if (!vivi.has(k)) tab._impronte.delete(k);
      tab.formDirty = !!(tab._moduli && tab._moduli.size);
      if (tab._respintiRiquadri) {
        const nodi = new Set(frames.map((f) => { try { return f.frameTreeNodeId; } catch (_) { return null; } }));
        for (const k of [...tab._respintiRiquadri.keys()]) if (k != null && !nodi.has(k)) tab._respintiRiquadri.delete(k);
        if (!tab._respintiRiquadri.size) tab._respintiRiquadri = null;
      }
      // Il sito che a sessione scaduta rimanda all'accesso risponde come a un invio riuscito: nella pagina e nei riquadri.
      const inv = tab._invioRespinto;
      if (inv && inv.accesso === null && !invioRespinto(inv)) {
        const p = await leggiAccesso(tab.view.webContents.mainFrame);
        if (p) inv.accesso = accessoNuovo(inv, p);
      }
      for (const [nodo, r] of tab._respintiRiquadri || []) {
        if (r.accesso !== null || invioRespinto(r)) continue;
        const f = frames.find((x) => { try { return x.frameTreeNodeId === nodo; } catch (_) { return false; } });
        const p = f ? await leggiAccesso(f) : null;
        if (p) r.accesso = accessoNuovo(r, p);
      }
      // Le impronte del documento di prima: la pagina nuova può mostrare il testo mandato al server.
      const impronte = tab._improntePrima || [];
      spingiAllaScheda(tab.view.webContents, { type: globalThis.SN_MSG?.MSG?.FORM_RECHECK || 'form_recheck', impronte, ...(testi ? { testi } : {}) }, { inVista: tab.id === this.activeId });
      chiesto = true;
    }
    if (chiesto) await new Promise((r) => setTimeout(r, 400));
  }

  // Candidati archiviabili: schede web + pagine interne EFFIMERE (home/nuova
  // scheda, impostazioni). Prima erano esclusi TUTTI i filo:// interni, quindi
  // il riordino poteva chiudere un sito (es. YouTube) ma mai le impostazioni
  // aperte o le home duplicate. (Incognito è escluso a monte.)
  _triageCandidates(trigger, dal) {
    return this.tabs.filter((t) => this._delGiro(t, trigger, dal));
  }

  // Vale alla partenza e di nuovo alla risposta del modello (#349.2): una scheda chiusa, o ripresa in mano da `dal`
  // (alla riapertura: da quando Filo si è riaperto), è del lavoro di adesso, e la pulizia non la tocca né la conta.
  _delGiro(t, trigger, dal) {
    if (!this.tabs.includes(t) || this._intoccabileDalTriage(t)) return false;
    if (t.lastInteractionAt >= dal) return false;
    // La pulizia decisa della riapertura è per la sessione di prima: una scheda nata dopo non è sua (#349).
    if (trigger === 'reopen' && !t._dallaSessione) return false;
    const T = globalThis.SN_TAB_TRIAGE;
    if (T) return T.isTriageableUrl(t.url);
    return !t.isInternal && /^https?:\/\//i.test(t.url || '');
  }

  // «Tieni sempre aperto X» (#823): la regola la applica Filo, qualunque cosa risponda il modello.
  async _caricaSempreAperte() {
    try {
      const FM = globalThis.SN_FILO_MEMORY;
      this._sempreAperte = FM ? Object.keys(await FM.listKeepOpen()) : [];
    } catch (_) {
      this._sempreAperte = this._sempreAperte || [];
    }
  }

  _sempreAperta(tab) {
    const T = globalThis.SN_TAB_TRIAGE;
    return !!(T && tab && T.voceTenuta(tab.url, this._sempreAperte));
  }

  async _gatherTriageInput(cands) {
    // Senza la regola non si sa: nel dubbio ogni pagina vale delicata, come negli altri lavori automatici (#1004).
    let fuori = () => 'campi';
    let guasto = true;
    try { fuori = await globalThis.SN_DELICATE.filtro(); guasto = false; } catch (_) {}
    // Di una pagina delicata il testo non si legge nemmeno: al modello arriva solo il tipo (#1004).
    const delicate = cands.map((t) => fuori(t.url));
    for (const d of delicate) {
      if (d) ContatoriSicurezza.misura('paginaDelicata', guasto ? 'filtro_guasto' : d, 'riordino_schede', { incognito: !!this.incognito });
    }
    const estratti = await Promise.all(cands.map((t, i) => (delicate[i] || t._rinviata ? '' : leggiEstratto(t))));
    const now = Date.now();
    const minutiDa = (ms) => (Number.isFinite(ms) && ms > 0 ? Math.max(0, Math.round((now - ms) / 60000)) : null);
    const out = [];
    for (const [i, t] of cands.entries()) {
      const delicata = delicate[i];
      const contentExtract = typeof estratti[i] === 'string' ? estratti[i] : '';
      out.push({
        url: t.url,
        title: t.title,
        ageMin: minutiDa(Date.parse(t.openedAt)),
        // Mai toccata da quando c'è: inattiva da quando è arrivata la sua pagina (#1618).
        idleMin: minutiDa(t.lastInteractionAt || Date.parse(t.paginaDal) || Date.parse(t.openedAt)),
        scrollPct: letturaNota(t),
        mediaPct: visioneNota(t),
        formDirty: !!t.formDirty,
        audible: !!t.audible,
        coOpenUrls: this.tabs
          .filter((x) => x.id !== t.id && /^https?:\/\//i.test(x.url || ''))
          .map((x) => x.url).slice(0, 20),
        contentExtract,
        delicata,
      });
    }
    return out;
  }

  // I DUPLICATI esatti si chiudono per regola, mai chiedendolo all'LLM: non serve giudizio e
  // deve funzionare anche senza modello. All'LLM restano i casi di giudizio.
  // `da`: 'chat' quando l'ha chiesto la chat, per i contatori della finestra (#1470).
  async runAutoTriage({ trigger = 'idle', da = '' } = {}) {
    // In incognito il riordino non parte: chi l'ha chiesto lo sa, invece di leggere «nessuna da archiviare».
    if (this.incognito) return { archived: 0, incognito: true };
    // Chi chiede il riordino mentre ne gira già uno non ha ottenuto niente:
    // rispondergli «nessuna scheda da archiviare» è la frase di un riordino
    // riuscito, e i due casi si confondono.
    if (this._triageRunning) {
      ContatoriFinestra.misura('giroRiordino', trigger, { giaInCorso: true });
      return { archived: 0, giaInCorso: true };
    }
    this._triageRunning = true;
    // Un ordine scelto a mano mentre il giro aspettava (alla riapertura: da quando Filo si è riaperto) vince sul colore (#349).
    const dal = trigger === 'reopen' && this._riapertaAlle ? this._riapertaAlle : Date.now();
    const opzioni = () => ({ via: da === 'chat' ? 'chat' : 'riordino_automatico', riordina: !(this._spostataAManoAlle >= dal), giro: trigger });
    try {
      await this._ricontrollaModuli();
      await this._caricaSempreAperte();
      const cands = this._triageCandidates(trigger, dal);
      // Un giro si conta coi suoi numeri, mai con le schede (#1467): quante candidate, archiviate, duplicate.
      const contaGiro = (archiviate, duplicati, giudizioMancato) => {
        try {
          globalThis.SN_CONTATORI_MAIN?.attivita('pulizia', { trigger, candidate: cands.length, archiviate, duplicati, giudizioMancato }, { incognito: !!this.incognito });
        } catch (_) {}
      };
      if (!cands.length) {
        ContatoriFinestra.misura('giroRiordino', trigger, {});
        contaGiro(0, 0, false);
        // Niente da giudicare non vuol dire niente da fare: alla riapertura la barra si riordina comunque (#349).
        return this._esitoTriage(this.applyTriageDecisions([], [], opzioni()), { trigger, valutate: 0 });
      }
      // 1) LLM per il giudizio. I duplicati li decide la regola, alla risposta.
      // Il giudizio può non arrivare (crediti finiti, chiave sbagliata, rete
      // giù): chi ha chiesto il riordino deve saperlo, o legge lo stesso esito
      // di un riordino riuscito in cui non c'era niente da chiudere.
      const decide = globalThis.SN_TAB_TRIAGE_DECIDE;
      let decisions = [];
      let giudizioMancato = true;
      let errore = null;
      if (typeof decide === 'function') {
        let tetto = null;
        try {
          const giudizio = (async () => {
            const input = await this._gatherTriageInput(cands);
            // Chiesto a mano, il giudizio parte anche in modalità leggera.
            const r = trigger === 'manual' ? await suRichiesta(() => decide({ tabs: input, trigger })) : await decide({ tabs: input, trigger });
            if (!Array.isArray(r && r.decisions)) throw erroreDiPulizia('Il modello ha risposto senza dire quali schede tenere. Riprova, o scegli un altro modello per «Gestione schede» in Opzioni → Modelli per azione.', 'ALTRO_MODELLO');
            return r.decisions;
          })();
          giudizio.catch(() => {});
          const scaduto = new Promise((_, no) => {
            tetto = setTimeout(() => no(erroreDiPulizia('Il modello non ha risposto in tempo. Riprova più tardi.')), GIUDIZIO_TETTO_MS);
            tetto.unref?.();
          });
          decisions = await Promise.race([giudizio, scaduto]);
          giudizioMancato = false;
        } catch (e) {
          decisions = [];
          errore = e;
        } finally {
          clearTimeout(tetto);
        }
      }
      this._dichiaraGiudizio(giudizioMancato, errore, trigger);

      // Il modello ha giudicato la barra di quando è partito il giro: si applica solo a chi ne è ancora parte.
      const ancora = cands.map((t) => this._delGiro(t, trigger, dal));
      // 2) Duplicati esatti, sulla barra di adesso: l'esemplare da tenere può essere stato chiuso o ripreso nell'attesa.
      const T = globalThis.SN_TAB_TRIAGE;
      let dupIdx = new Set();
      if (T) {
        const activeUrl = (this.tabs.find((t) => t.id === this.activeId) || {}).url || '';
        const vive = cands.map((t, i) => ({ t, i })).filter(({ i }) => ancora[i]);
        const dup = T.findDuplicateIndices(
          vive.map(({ t }) => ({
            url: t.url,
            formDirty: !!t.formDirty,
            lastInteractionAt: t.lastInteractionAt || 0,
          })),
          activeUrl,
        );
        for (const j of dup) dupIdx.add(vive[j].i);
      }

      // I duplicati vincono sempre su un "tieni" dell'LLM.
      const byIndex = new Map();
      for (const d of decisions) {
        if (d && typeof d.i === 'number' && ancora[d.i]) byIndex.set(d.i, d);
      }
      for (const i of dupIdx) {
        byIndex.set(i, { i, action: 'archive', reason: 'duplicato' });
      }
      const esito = this.applyTriageDecisions(cands, [...byIndex.values()], opzioni());
      ContatoriFinestra.misura('giroRiordino', trigger, { duplicati: esito.duplicati, modello: esito.archived - esito.duplicati, giudizioMancato });
      contaGiro(esito.archived, dupIdx.size, giudizioMancato);
      const motivo = giudizioMancato ? percheGiudizioMancato(errore).perche : '';
      const conGiudizio = giudizioMancato ? { ...esito, giudizioMancato: true, ...(motivo ? { motivo } : {}) } : esito;
      return this._esitoTriage(conGiudizio, { trigger, valutate: cands.length });
    } finally {
      this._triageRunning = false;
    }
  }

  // Una pulizia partita da sola senza il giudizio del modello lo dice (#1618): l'avviso resta finché non lo si chiude,
  // perché il giro dell'inattività parte quando l'utente non c'è, e torna solo se cambia il motivo. Quella chiesta a
  // mano lo dice già a chi l'ha chiesta.
  _dichiaraGiudizio(mancato, errore, trigger) {
    if (!mancato) { this._giudizioMancatoDetto = null; return; }
    console.warn(`[Filo] pulizia delle schede (${trigger}) senza giudizio del modello:`, errore ? (errore.message || errore) : 'nessuna funzione di giudizio');
    if (trigger === 'manual') return;
    // In modalità leggera il giro da solo resta fermo di proposito: non è un guasto da segnalare.
    if (errore && errore.code === 'SPENTA_IN_LEGGERA') return;
    const { perche, pagina } = percheGiudizioMancato(errore);
    if (this._giudizioMancatoDetto === perche) return;
    this._giudizioMancatoDetto = perche;
    const testo = `La pulizia automatica non è riuscita a valutare le schede.${perche ? ` ${perche}` : ''}`;
    const actions = pagina ? [{ label: pagina.label, openUrl: pagina.url }] : [];
    try { this.win.webContents.send('shell:toast', { text: testo, opts: { durationSec: 0, unica: 'pulizia-schede-mancata', tipo: 'riordino_mancato', actions } }); } catch (_) {}
  }

  // §2.3 — l'avviso del giro, se ne va mostrato uno (la regola sta in SN_TAB_TRIAGE.testoEsito).
  _esitoTriage(esito, { trigger, valutate }) {
    // Il giudizio mancato di un giro automatico lo dice già _dichiaraGiudizio (#1618): qui solo se c'è da offrire «Riapri».
    if (esito.giudizioMancato && trigger !== 'manual' && !esito.archived) return esito;
    const T = globalThis.SN_TAB_TRIAGE;
    const testo = T && T.testoEsito ? T.testoEsito({
      trigger,
      valutate,
      archiviate: esito.archived,
      riordinate: !!esito.reordered,
      ordineTuo: !!esito.ordineTuo,
      giudizioMancato: !!esito.giudizioMancato,
    }) : '';
    if (testo) this._showTriageToast(testo, esito.archived ? esito.pulizia : null);
    return esito;
  }

  // Applica le decisioni LLM: archivia+chiude le tab marcate 'archive', poi
  // riordina cromaticamente i superstiti (§1.3). `cands` è l'elenco indicizzato passato all'LLM.
  applyTriageDecisions(cands, decisions, { via = 'riordino_automatico', riordina = true, giro = '' } = {}) {
    const byIndex = new Map();
    for (const d of (decisions || [])) {
      if (d && typeof d.i === 'number') byIndex.set(d.i, d);
    }
    const toArchive = [];
    cands.forEach((tab, i) => {
      const d = byIndex.get(i);
      if (!d || d.action !== 'archive') return;
      // Chi la chiama ha già tolto, alla risposta, le schede chiuse o riprese nell'attesa (_delGiro).
      toArchive.push({ tab, reason: d.reason || 'auto' });
    });

    // Il «Riapri» dell'avviso le riporta dalla voce della pila, come Ctrl/Cmd+Shift+T: cronologia, zoom, e niente
    // doppione da una riapertura dopo. `riserva` per quelle che la pila non tiene (una home vuota).
    const riapribili = [];
    this._segnaGruppo(toArchive.map((x) => x.tab));
    for (const { tab, reason } of toArchive) {
      GuardiaAppunti.lasciata(this.win, tab);
      this._recentiSenza(tab.id);
      ContatoriFinestra.misura('chiusa', tab, via, { incognito: this.incognito });
      // Prima della voce: una scheda che Filo seguiva diventa un passaggio, e non si riapre.
      this._avvisaSorvegliante(tab, 'chiusa');
      const voce = this._ricordaChiusa(tab);
      if (!tab._passaggio && typeof tab.url === 'string' && tab.url) {
        riapribili.push({
          voce,
          riserva: {
            url: tab.url,
            scroll: letturaNota(tab),
            proxy: tab.proxy && tab.proxy.country ? { country: tab.proxy.country, tier: tab.proxy.tier || null } : null,
            colore: tab.identityColor || null,
          },
        });
      }
      this._archiveClosedTab(tab, reason, { voce, giro: via === 'chat' ? 'chat' : giro });
      ProxyTab.clearPartitionAuth(`proxy:${tab.id}`);
      const idx = this.tabs.findIndex((t) => t.id === tab.id);
      if (idx >= 0) {
        // Solo se c'è ancora: chiusa mentre il modello decideva, l'ha già detto chi l'ha chiusa.
        this._nelFilo('schedaChiusa', tab, { come: 'archiviata', daSola: 'automazione' });
        try { this.win.contentView.removeChildView(tab.view); } catch (_) {}
        ChiusuraConCaselle.chiudi(tab.view.webContents);
        this.tabs.splice(idx, 1);
      }
    }

    if (!this.tabs.length) this.openTab('filo://newtab/');
    else if (!this.tabs.some((t) => t.id === this.activeId)) this.activate(this.tabs[0].id);

    let pulizia = null;
    if (riapribili.length) {
      pulizia = (this._ultimaPulizia ? this._ultimaPulizia.id : 0) + 1;
      this._ultimaPulizia = { id: pulizia, schede: riapribili, riordina, alle: Date.now() };
    }

    // §1.3 — a OGNI giro, non solo quando si è archiviato qualcosa: all'apertura
    // la barra dev'essere riordinata comunque.
    const reordered = riordina && this.reorderTabsByColor();
    if (reordered) ContatoriFinestra.misura('riordinatoPerColore', this);
    if (toArchive.length || reordered) this._broadcast();
    return { archived: toArchive.length, duplicati: toArchive.filter((x) => x.reason === 'duplicato').length, reordered, ordineTuo: !riordina, pulizia };
  }

  // «Riapri» dall'avviso della pulizia: solo l'ultima, e senza doppioni di una già riaperta dal filo della home.
  async riapriPulizia(id) {
    const p = this._ultimaPulizia;
    if (!p || p.id !== id) return { ok: false, error: 'scaduta' };
    this._ultimaPulizia = null;
    const aperte = new Set(this.tabs.map((t) => chiaveDoppione(t.url)));
    let riaperte = 0;
    for (const { voce, riserva } of p.schede) {
      // Anche quella già aperta esce dalla pila: dopo «Riapri» la scorciatoia ne farebbe una seconda copia.
      const presa = this._tornataDallaPila(voce);
      // Già tornata da un'altra porta e poi richiusa: l'ha chiusa l'utente, e la ridà solo la scorciatoia, una volta.
      if (aperte.has(chiaveDoppione(riserva.url)) || (voce && !presa)) continue;
      // Riaperte insieme, dietro: ognuna si carica quando la si guarda (#2376).
      const nuova = await this.riapri(presa || riserva, { activate: false, fileDelComputer: true, rinvia: true });
      if (!nuova) continue;
      riaperte += 1;
      aperte.add(chiaveDoppione(riserva.url));
    }
    // Come il giro che le ha chiuse: un ordine scelto a mano non si rimescola.
    const riordina = p.riordina !== false && !(this._spostataAManoAlle >= p.alle);
    if ((riordina && this.reorderTabsByColor()) || riaperte) this._broadcast();
    return { ok: true, riaperte };
  }

  // La voce esce dalla pila e conta fra le riaperte; null se era già tornata.
  _tornataDallaPila(voce) {
    const presa = voce ? this._pilaChiuse().riprendi(voce) : null;
    if (presa && presa.voceArchivio) this._contaTornata(presa.voceArchivio);
    return presa;
  }

  // Un indirizzo aperto apposta (la barra, una scheda nuova) riporta la scheda che l'ultima pulizia aveva chiuso lì, come
  // dal filo della home. Un link seguito dentro una pagina no. `wc`: un sito può rimandare, e conta anche dove si arriva.
  _tornataDallaPulizia(url, wc) {
    if (!this._ultimaPulizia) return;
    const segna = (u) => {
      for (const { voce, riserva } of (this._ultimaPulizia ? this._ultimaPulizia.schede : [])) {
        if (chiaveDoppione(riserva.url) === chiaveDoppione(u)) this._tornataDallaPila(voce);
      }
    };
    segna(url);
    wc.once('did-navigate', (_e, arrivo) => segna(arrivo));
  }

  // §1.3 — riordina la striscia per colore con la stessa regola della Cronologia (compareRainbow).
  // Ritorna true se l'ordine è effettivamente cambiato (per decidere se
  // ribroadcastare alla shell).
  reorderTabsByColor() {
    const before = this.tabs;
    // #1561.5 — una scheda che non ha ancora detto il suo colore prende quello di una dello stesso sito, o della stessa
    // pagina di Filo: due home aperte una dopo l'altra non si scambiano di posto. «Nessun colore» detto resta in coda.
    const noti = new Map();
    for (const t of before) {
      const k = chiaveColore(t.url);
      if (k && t.identityColor && !noti.has(k)) noti.set(k, t.identityColor);
    }
    const colore = (t) => t.identityColor || (!t._identitaNota && noti.get(chiaveColore(t.url))) || null;
    // Le bloccate restano al loro posto (#2086): si riordinano le altre, negli spazi che lasciano.
    // Le pagine di Filo e i file stanno insieme in coda, per famiglia (#4472): col loro colore finirebbero fra i siti.
    const posto = globalThis.SN_ASPETTO_SCHEDE.posto;
    const withIdx = before.map((t, i) => ({ t, i, c: colore(t), p: posto(t) })).filter((x) => !x.t.bloccata);
    withIdx.sort((a, b) => a.p - b.p || (a.p < 0 ? compareRainbow(a.c, b.c) : 0) || a.i - b.i);
    const sciolte = withIdx.map((x) => x.t);
    const next = before.map((t) => (t.bloccata ? t : sciolte.shift()));
    const changed = next.some((t, i) => t !== before[i]);
    this.tabs = next;
    return changed;
  }

  // Riordino chiesto a mano: come §1.3 ma senza chiudere NIENTE. Ritorna
  // { reordered } così la dashboard può dire cos'è successo.
  reorderTabs() {
    const reordered = this.reorderTabsByColor();
    if (reordered) this._broadcast();
    return { reordered };
  }

  _showTriageToast(text, pulizia = null) {
    const actions = pulizia ? [{ label: 'Riapri', riapriPulizia: pulizia }] : undefined;
    try {
      this.win.webContents.send('shell:toast', { text, opts: { tipo: 'riordino_schede', unica: 'riordino-schede', actions } });
    } catch (_) {}
  }

  // §1.1 — solo se cambia davvero: i campioni arrivano di continuo durante lo
  // scroll e ridisegnerebbero la barra ogni volta.
  setTabColor(id, color) {
    const tab = this._perScheda(id);
    if (!tab) return;
    const next = color || null;
    if (tab.color === next) return;
    tab.color = next;
    if (this.tabs.includes(tab)) this._broadcast();
  }

  // L'icona la scarica il main con la sessione di questa scheda: la barra riceve solo byte già scaricati (#1083).
  // Fino all'arrivo resta quella di prima: un'icona che cambia nella stessa pagina (un contatore) non lampeggia.
  _aggiornaIcona(tab, wc, candidati) {
    const lista = (Array.isArray(candidati) ? candidati : []).filter((u) => typeof u === 'string' && u);
    const giro = (tab._giroIcona || 0) + 1;
    tab._giroIcona = giro;
    const vivo = () => tab._giroIcona === giro && !!tab.view && tab.view.webContents === wc && !wc.isDestroyed();
    let pagina = '';
    try { pagina = wc.getURL() || ''; } catch (_) {}
    // Se l'icona non arriva, una voce nata dalla scheda chiusa o salvata la chiede a questi indirizzi (iconeVecchie.js).
    tab._iconeDichiarate = { pagina, lista };
    const interna = /^filo:/i.test(pagina);
    // La pagina «senza rete» sta al posto del sito: resta l'ultima icona conosciuta.
    if (interna && /^https?:/i.test(this._urlUtente(pagina, wc) || '')) return;
    IconaScheda.iconaPer(wc.session, lista, { interna, vivo, pagina }).then(({ dato, passeggero }) => {
      if (!vivo()) return;
      try { tab._origineIcona = origineDi(wc.getURL()); } catch (_) {}
      // Un guasto passeggero non dice che l'icona non c'è: né si toglie quella di prima né si mette l'iniziale (#4472).
      if (!dato && passeggero) return;
      const senza = !dato;
      if (tab.favicon === dato && !!tab.senzaIcona === senza) return;
      const prima = tab.favicon;
      tab.favicon = dato;
      tab.senzaIcona = senza;
      this._broadcast();
      // La aspetta una riga della chat disegnata mentre la scheda si apriva (#848); un'icona che poi cambia (un contatore) no.
      if (dato && !prima) this._annunciaIcona(wc, dato);
    }, () => {});
  }

  _annunciaIcona(wc, dato) {
    try {
      const sito = require('../services/iconeSiti').sitoDi(wc.getURL());
      if (sito) require('../services/handlers').annunciaIconaScheda(this.win, sito.nome, dato);
    } catch (_) {}
  }

  // §1.2 — a differenza del colore campionato non cambia con lo scroll né si azzera a ogni
  // navigazione: vale finché la scheda resta sul dominio, e si calcola una volta per host.
  setTabIdentityColor(id, color) {
    const tab = this._perScheda(id);
    if (!tab) return;
    const next = color || null;
    const host = hostOf(tab.url);
    if (next && host) this._identityColorCache.set(host, next);
    // Anche «nessun colore» è una risposta: il riordino della riapertura aspetta di averla da ogni pagina.
    tab._identitaNota = true;
    for (const avvisa of [...(this._attesaColori || [])]) avvisa();
    if (tab.identityColor === next) return;
    tab.identityColor = next;
    if (this.tabs.includes(tab)) this._broadcast();
  }

  // Il riordino ordina per colore del sito (#349): parte quando ogni pagina web caricata ha detto il suo, o al tetto.
  _coloriPronti(tetto = COLORI_TETTO_MS) {
    const pronti = () => this.tabs.every((t) => t._identitaNota || t._rinviata || !/^https?:\/\//i.test(t.url || ''));
    if (pronti()) return Promise.resolve(true);
    return new Promise((resolve) => {
      let timer = null;
      const fine = (ok) => {
        clearTimeout(timer);
        this._attesaColori = this._attesaColori.filter((f) => f !== controlla);
        resolve(ok);
      };
      const controlla = () => { if (pronti()) fine(true); };
      timer = setTimeout(() => fine(false), tetto);
      this._attesaColori = [...(this._attesaColori || []), controlla];
    });
  }
}

module.exports = { RiordinoSchede };
