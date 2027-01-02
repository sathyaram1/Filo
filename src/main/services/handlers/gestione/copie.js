// Le copie in mano della Gestione: schede pubbliche, lista dei feedback e il suo chiaro. Nascono una volta, in
// handlers/auth.js, e le condividono feedback.js, vista.js e l'uscita dall'account.

const auth = require('../../../auth/google-auth');
const { getPrivateKey } = require('../../chiaveFeedback');
const { callSecurityFunction, emailOwner } = require('./porta');
const { creaCopiaRighe, togliSeInChiaro } = require('../../copiaRighe');
const { togliTemporanei } = require('../../scritturaAtomica');
const { portachiaviVero } = require('../../segretiLetti');

const fileGestione = (nome) => {
  try { return require('node:path').join(require('electron').app.getPath('userData'), nome); } catch (_) { return ''; }
};

// Le copie coi testi e i titoli dei feedback: cifrate con una chiave del portachiavi, e solo finché c'è l'owner (#3790).
// Senza un portachiavi vero restano in memoria. Le schede no: sono già pubbliche.
const LISTA = 'gestione-lista.json';
const CHIARO = 'gestione-chiaro.json';
// I risultati delle app (#4302): dentro possono esserci titoli di feedback, quindi valgono le stesse regole.
const RISULTATI = 'gestione-app-risultati.json';
// I giudizi comprati: solo id e nomi di categoria. Restano anche senza l'owner, o si ripagherebbero a ogni accesso.
const GIUDIZI = 'gestione-giudizi.json';
const portachiavi = {
  disponibile: () => auth.isAdmin() && portachiaviVero(require('electron').safeStorage),
  custodisci: (chiave) => require('electron').safeStorage.encryptString(chiave.toString('base64')).toString('base64'),
  apri: (testo) => Buffer.from(require('electron').safeStorage.decryptString(Buffer.from(testo, 'base64')), 'base64'),
};

/** All'avvio, dopo la sessione: senza l'owner le copie non restano, e con lui se ne va quella in chiaro di prima. */
function copieAllAvvio() {
  for (const nome of [LISTA, CHIARO, RISULTATI]) {
    const f = fileGestione(nome);
    if (!f) continue;
    if (auth.isAdmin()) togliSeInChiaro(f);
    else { try { require('node:fs').rmSync(f, { force: true }); } catch (_) {} }
    togliTemporanei(f).catch(() => {});
  }
}

module.exports = function creaCopie() {
  // La collezione `feedback` non si legge senza credenziali e in una pagina filo:// l'ID token
  // non deve arrivare: si legge qui, col token e con gli stessi due cancelli (#583).
  const PUBLIC_VIEW = () => globalThis.SN_FEEDBACK_PUBLIC_VIEW;
  const FEEDBACK = () => globalThis.SN_FEEDBACK;

  // Voti e riaperture stanno sulla SCHEDA pubblica, l'unico documento che chi vota può aprire:
  // si riuniscono qui, e la scheda vince solo dove ha qualcosa da dire.
  // TUTTE le schede: una finestra sui più recenti lascerebbe in bacheca come risolti i fix vecchi tornati in
  // lavorazione. Tutte una volta, poi le cambiate dal segnalibro (#2470: ogni apertura le rileggeva tutte).
  const ListaGestione = require('../../listaGestione');
  const copieGestione = [];
  const discoDi = (nome, opts) => {
    const c = creaCopiaRighe({ percorso: () => fileGestione(nome), ...opts });
    copieGestione.push(c);
    return c;
  };
  // Le copie si leggono mentre la pagina della Gestione si carica (#3413): quando chiede la lista sono già in memoria.
  // Gli unit registrano questo file senza Electron.
  require('electron').app?.on?.('web-contents-created', (_e, wc) => {
    wc.on('did-start-navigation', (d) => {
      if (!d.isMainFrame || d.isSameDocument || !/^filo:\/\/manage\//i.test(d.url)) return;
      for (const c of copieGestione) c.scalda().catch(() => {});
    });
  });
  const schedeInMano = ListaGestione.creaSchede({
    leggiTutte: async () => {
      const FB = FEEDBACK();
      return FB.listAllPublic
        ? FB.listAllPublic({ timeoutMs: 20000, fresh: true })
        : FB.listPublic({ pageSize: FB.LIST_PAGE_SIZE, timeoutMs: 20000 });
    },
    leggiCambiate: async ({ since }) => FEEDBACK().listPublicChangedSince({ since, pageSize: FEEDBACK().LIST_PAGE_SIZE, timeoutMs: 20000 }),
    conta: async () => FEEDBACK().countAll({ schede: true, timeoutMs: 20000 }),
    disco: discoDi('gestione-schede.json', { daVecchio: ListaGestione.daVecchio }),
  });

  async function publicCards({ fresh = false } = {}) {
    if (!FEEDBACK()) return [];
    return schedeInMano.tutte({ fresh });
  }

  function liveToken() {
    return auth.getIdToken().then((t) => {
      if (!t) throw new Error('sessione scaduta');
      return t;
    });
  }

  // Le versioni di tutti i feedback. Le dà il server dal suo riassunto, poche letture (#4272); un server di prima o
  // guasto non le ha, e allora si leggono dal database, una lettura per feedback.
  async function versioniDiTutti() {
    try {
      const r = await callSecurityFunction('ownerVersioni', {}, { timeoutMs: 30000 });
      const v = r && r.ok && r.readTime && Array.isArray(r.versioni) ? r.versioni : [];
      if (v.length && v.every((x) => Array.isArray(x) && x[0] && typeof x[0] === 'string')) {
        return { versions: v.map(([id, ora, inviato]) => ({ _id: id, _updateTime: ora || null, createdAt: inviato || '' })), complete: true, readTime: String(r.readTime) };
      }
    } catch (e) { console.warn('[feedback] versioni dal server:', e?.message || e); }
    // La data d'invio costa pochi byte e serve a chi tiene solo i più recenti (nellaFinestra).
    const { rows, complete, readTime } = await FEEDBACK().listAllPaged({ timeoutMs: 20000, idToken: await liveToken(), fields: ['createdAt'] });
    return { versions: rows.map((r) => ({ _id: r._id, _updateTime: r._updateTime, createdAt: r.createdAt })), complete, readTime };
  }

  // La lista della Gestione fra un'apertura e l'altra: la copia di quell'account, i cambiati e il conto (#2470).
  const listaInMano = ListaGestione.creaLista({
    leggiTutti: async ({ fields }) => FEEDBACK().listAllPaged({ idToken: await liveToken(), fields }),
    leggiCambiati: async ({ since, fields }) => FEEDBACK().listChangedSince({ since, timeoutMs: 20000, idToken: await liveToken(), fields }),
    conta: async () => FEEDBACK().countAll({ timeoutMs: 20000, idToken: await liveToken() }),
    leggiVersioni: versioniDiTutti,
    leggiRighe: async (ids, { fields }) => FEEDBACK().getMany(ids, { timeoutMs: 20000, idToken: await liveToken(), fields }),
    disco: discoDi(LISTA, { portachiavi }),
  });

  // Il chiaro di quelle righe (#3129): all'apertura si aprono le sole buste nuove o cambiate.
  const Chiaro = require('../../chiaroGestione');
  const chiaroInMano = Chiaro.creaChiaro({ disco: discoDi(CHIARO, { portachiavi }) });
  const risultatiApp = discoDi(RISULTATI, { portachiavi });
  const giudiziApp = discoDi(GIUDIZI, {});

  /** Quanti feedback sono sul computer e quanto spazio occupano: { n, byte }. */
  async function misura() {
    const { stat } = require('node:fs/promises');
    const pesi = await Promise.all([LISTA, CHIARO, RISULTATI, GIUDIZI].map((f) => stat(fileGestione(f)).then((s) => s.size, () => 0)));
    return { n: listaInMano.quante(), byte: pesi.reduce((a, b) => a + b, 0) };
  }

  // La sessione che finisce o cambia account, da qualunque porta, si porta via le copie. L'accesso e il ripristino no: le
  // copie di prima sono sue, e un guasto di rete non chiude la sessione.
  let chiEra = auth.getProfile?.()?.email || '';
  auth.suAccount?.(() => {
    const chi = auth.getProfile()?.email || '';
    if (chiEra && chi !== chiEra) { listaInMano.dimentica(); chiaroInMano.dimentica(); require('../../appGestione').attuale()?.dimentica(); }
    chiEra = chi;
  });
  if (process.env.NODE_ENV === 'test') globalThis.__filoChiaroGestione = chiaroInMano;
  const campiLista = () => (Array.isArray(FEEDBACK()?.CAMPI_LISTA) ? FEEDBACK().CAMPI_LISTA : null);
  async function inChiaro(rows, { campi = campiLista(), progresso = null, ricorda = true } = {}) {
    return chiaroInMano.decifra(rows, { chi: emailOwner(), campi, priv: await getPrivateKey(), progresso, ricorda });
  }
  // Due Gestioni aperte insieme ricevono le stesse righe da `listaInMano.carica`: le buste si aprono una volta.
  // Righe diverse (la copia e la lettura vera, all'apertura) sono quasi le stesse buste: la seconda aspetta la prima e ne
  // trova il chiaro già in mano.
  let chiaroInVolo = null;
  function listaInChiaro(rows, { campi, complete, progresso }) {
    if (chiaroInVolo && chiaroInVolo.rows === rows) return chiaroInVolo.promessa;
    const promessa = aspettaChiaroInVolo().then(() => inChiaro(rows, { campi, progresso })).then((out) => {
      if (complete) chiaroInMano.pota(rows.map((r) => r && r._id).filter(Boolean));
      return out;
    });
    chiaroInVolo = { rows, promessa };
    promessa.catch(() => {}).finally(() => { if (chiaroInVolo && chiaroInVolo.promessa === promessa) chiaroInVolo = null; });
    return promessa;
  }
  const aspettaChiaroInVolo = async () => { if (chiaroInVolo) await chiaroInVolo.promessa.catch(() => {}); };

  return { PUBLIC_VIEW, FEEDBACK, schedeInMano, publicCards, liveToken, versioniDiTutti, listaInMano, chiaroInMano, inChiaro, listaInChiaro, aspettaChiaroInVolo, risultatiApp, giudiziApp, misura };
};
module.exports.copieAllAvvio = copieAllAvvio;
