// Handler di dominio: account "Accedi con Google". È anche l'entrata dei gestori della Gestione dell'owner (gestione/),
// che registra passando a ognuno ciò che condividono.

const auth = require('../../auth/google-auth');
const ProdottiGoogle = require('../../auth/prodottiGoogle');
const Defaults = require('../defaultsStore');
const { daFilo, soloFilo } = require('./origine');
const { spiegaErroreAccesso } = require('../../auth/esitoAccesso');
const { avvisoNellaFinestra, avvisoQuandoPronta, ritiraAvviso } = require('../avvisoFinestra');
const { consiglioPortachiavi } = require('../../portachiavi');

// Chi accede su un computer senza portachiavi di sistema scopriva solo alla
// riapertura di essere di nuovo fuori, e pensava a un guasto (#708.1).
const CHIAVE_AVVISO_NON_RICORDATO = 'accesso-non-ricordato';
function testoAccessoNonRicordato() {
  const base = 'Hai fatto l\'accesso, ma Filo non trova un portachiavi di sistema dove custodirlo: '
    + 'quando chiudi Filo dovrai accedere di nuovo.';
  let backend = '';
  try { backend = require('electron').safeStorage.getSelectedStorageBackend?.() || ''; } catch (_) {}
  const consiglio = consiglioPortachiavi({ platform: process.platform, backend });
  return consiglio ? `${base} ${consiglio}` : base;
}

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  const copie = require('./gestione/copie')();
  const vista = require('./gestione/vista')(copie);
  const { listaInMano, chiaroInMano } = copie;
  const { scheduleViewSync } = vista;
  let giudiciFermi = null;
  // L'avviso porta l'email di chi usa Filo: va alle superfici di Filo, mai a tutte le schede,
  // dove arrivano anche i content script dei siti visitati.
  // Mai due avvisi uguali di fila: l'accesso e l'uscita dal menu avvisano da sé, e li sente anche `suAccount`.
  let ultimoAvviso = '';
  const avvisaLeSuperficiDiFilo = () => {
    const m = { type: MSG.AUTH_CHANGED, signedIn: auth.isSignedIn(), isAdmin: auth.isAdmin(), profile: auth.getProfile(), remembered: auth.isRemembered() };
    const chiave = JSON.stringify(m);
    if (chiave === ultimoAvviso) return false;
    ultimoAvviso = chiave;
    if (typeof ctx.broadcastToFiloPages === 'function') ctx.broadcastToFiloPages(m);
    else ctx.broadcastToTabs(m);
    return true;
  };
  // La copia della foto del profilo arriva dopo l'accesso (#1273): barra, shell e home la ridisegnano da qui.
  if (typeof auth.suFoto === 'function') auth.suFoto(() => avvisaLeSuperficiDiFilo());
  // Le porte senza un avviso loro (rinnovo rifiutato, sessione ricaricata) arrivano alle pagine aperte (#991.2).
  // Al giro dopo: durante l'accesso `remembered` si scrive subito dopo il cambio di sessione.
  if (typeof auth.suAccount === 'function') {
    auth.suAccount(() => setImmediate(() => { if (avvisaLeSuperficiDiFilo()) giudiciFermi?.colpo('accesso'); }));
  }

  // I token restano nel main process: qui torniamo solo il profilo pubblico
  // + se l'utente è admin (può triagiare i feedback). `uid` è il claim
  // Firebase REALE (request.auth.uid nelle Firestore rules) — diverso
  // dall'email del profilo — usato dalla bacheca (DC2) per riconoscere i
  // propri voti nella mappa `votes` autorevole letta da Firestore.
  // `remembered` serve solo alla finestra (avviso «accesso non ricordato»): ai siti non va.
  // Da un sito visitato questa porta risponde, ma senza IDENTITÀ: niente
  // indirizzo email, niente nome, niente identificativo dell'account. Un
  // content script gira anche dentro le pagine dei siti, e di sé deve sapere
  // solo due cose: se c'è una sessione (il pannello del red-team invita ad
  // accedere) e se questa è l'installazione di chi gestisce i feedback (la
  // griglia del tasto destro mostra l'icona Feedback solo a lui, #583 giro 2).
  // Chi è, e con che indirizzo, lo chiede una superficie di Filo.
  on(MSG.AUTH_STATUS, async (msg, sender, origin) => {
    const signedIn = auth.isSignedIn();
    const isAdmin = auth.isAdmin();
    if (!daFilo(origin, sender)) return { ok: true, signedIn, isAdmin };
    // `senzaRete`: chi apre un menu non aspetta il rinnovo del token che serve all'uid.
    const conUid = !(msg && msg.senzaRete);
    const uid = signedIn && conUid ? await auth.getUid() : null;
    // Se una scheda nuova su Google troverebbe un account: il menu dell'account ne fa le sue voci (#1123).
    let googleNelleSchede = false;
    try { googleNelleSchede = await require('../accessoGoogle').collegatoNelleSchede(); } catch (_) {}
    const out = { ok: true, signedIn, isAdmin, profile: auth.getProfile(), remembered: auth.isRemembered(), googleNelleSchede };
    return conUid ? { ...out, uid } : out;
  });

  // YouTube, Gmail e Drive nelle schede per chi è dentro Filo (#1123). Solo da Filo: un sito non apre pagine d'accesso.
  on(MSG.AUTH_COLLEGA_GOOGLE, soloFilo(async (msg, sender) => {
    const win = sender && sender.win;
    let daUrl = '';
    // La scheda d'accesso sta nella finestra normale: da incognito l'arrivo è quello di sempre, mai la pagina che guardi (#1281).
    if (!(sender && sender.isIncognito)) try {
      const tabs = win && win._filoTabs;
      const attiva = tabs && tabs.tabs.find((t) => t.id === tabs.activeId);
      daUrl = (attiva && attiva.url) || '';
    } catch (_) {}
    try { return ProdottiGoogle.collega({ daUrl, finestra: win }); }
    catch (e) { return { ok: false, error: e?.message || String(e) }; }
  }));

  // Ai siti la porta dell'accesso è chiusa (#1132): il pannello del red-team che gira sopra di loro chiede con
  // AUTH_SIGNIN_CLIC, legato a un clic vero. A un sito torna solo l'esito, mai chi è entrato.
  on(MSG.AUTH_SIGNIN, soloFilo((msg, sender, origin) => accedi(origin, sender)));
  on(MSG.AUTH_SIGNIN_CLIC, async (msg, sender, origin) => {
    const Permessi = require('../permessiPagine');
    if (!daFilo(origin, sender) && !Permessi.gestoDellUtente(sender && sender.wc)) {
      return { ok: false, code: 'gesto', error: 'Premi di nuovo per accedere.' };
    }
    return accedi(origin, sender);
  });
  on(MSG.AUTH_SIGNIN_LASCIA, soloFilo(() => { auth.lasciaStare(); return { ok: true }; }));
  on(MSG.AUTH_SIGNIN_TORNA, soloFilo(() => ({ ok: true, riportata: auth.tornaAllaScheda() })));
  async function accedi(origin, sender) {
    try {
      const profile = await auth.signIn();
      const remembered = auth.isRemembered();
      avvisaLeSuperficiDiFilo();
      // Nel main e non nelle pagine: all'accesso si arriva da molte porte
      // (menu account, bacheca, posta, red-team, siti), e l'avviso vale per tutte.
      if (auth.isSignedIn() && !remembered) {
        avvisoNellaFinestra(testoAccessoNonRicordato(), { chiave: CHIAVE_AVVISO_NON_RICORDATO, tipo: 'accesso_non_ricordato' });
      }
      // Rinfresca la config condivisa in background. Le chiavi ruotate
      // dall'admin NON si leggono più qui (#581: config/secrets è admin-only e
      // le chiavi arrivano col build); resta utile per config/models.
      Defaults.refresh().catch(() => {});
      // Con l'owner dentro il main ha di nuovo il token: la vista pubblica si rimette in pari.
      if (auth.isAdmin()) scheduleViewSync({ delayMs: 4000, force: true });
      // I feedback dell'owner fermi ad aspettare la sua firma (#912) partono adesso, non al prossimo giro della coda.
      if (auth.isAdmin()) { try { globalThis.SN_FEEDBACK_OUTBOX?.accessoCambiato?.(); } catch (_) {} }
      giudiciFermi?.colpo('accesso');
      if (!daFilo(origin, sender)) return { ok: true, signedIn: auth.isSignedIn(), isAdmin: auth.isAdmin() };
      return { ok: true, profile, isAdmin: auth.isAdmin(), remembered };
    } catch (e) {
      return { ok: false, ...spiegaErroreAccesso(e) };
    }
  }

  // L'uscita dall'account la chiede solo Filo: da un sito era un modo per buttare fuori
  // chi lo sta usando, e da lì Gestione e bacheca si fermano.
  on(MSG.AUTH_SIGNOUT, soloFilo(async () => {
    try {
      auth.signOut();
      // La copia dei feedback, cifrata e in chiaro, non resta sul disco di chi è uscito.
      listaInMano.dimentica();
      chiaroInMano.dimentica();
      avvisaLeSuperficiDiFilo();
      giudiciFermi?.colpo('accesso');
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  require('./gestione/feedback')(on, ctx, { copie, vista });
  require('./gestione/fiducia')(on, ctx);
  require('./gestione/automazioni')(on, ctx);
  require('./gestione/fusioni')(on, ctx);
  require('./gestione/domande')(on, ctx);
  require('./gestione/compiti')(on, ctx);

  // I giudici fermi (#906): barra una volta per episodio e carta nella home, solo per l'owner. Vedi services/giudiciFermi.js.
  try {
    giudiciFermi = require('../giudiciFermi').start({
      isAdmin: () => auth.isAdmin(),
      leggi: async () => Defaults.getGiudiciFermi(await auth.getIdToken()),
      mem: () => globalThis.SN_FILO_MEMORY,
      storage: () => globalThis.SN_STORAGE,
      avvisa: (testo, opts) => avvisoQuandoPronta(testo, opts),
      ritira: (chiave) => ritiraAvviso(chiave),
      broadcast: () => ctx.broadcastLiveUpdate(),
    });
    // Le prove lo rileggono senza aspettare l'orologio.
    globalThis.SN_GIUDICI_FERMI = giudiciFermi;
  } catch (e) {
    console.warn('[Filo] giudici fermi non agganciati:', e?.message || e);
  }
};
