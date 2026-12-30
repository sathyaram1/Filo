// Le copie in mano della Gestione: schede pubbliche, lista dei feedback e il suo chiaro. Nascono una volta, in
// handlers/auth.js, e le condividono feedback.js, vista.js e l'uscita dall'account.

const auth = require('../../../auth/google-auth');
const { getPrivateKey } = require('../../chiaveFeedback');
const { emailOwner } = require('./porta');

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
  const fileGestione = (nome) => {
    try { return require('node:path').join(require('electron').app.getPath('userData'), nome); } catch (_) { return ''; }
  };
  const { creaCopiaRighe } = require('../../copiaRighe');
  const copieGestione = [];
  const discoDi = (nome, daVecchio = ListaGestione.daVecchio) => {
    const c = creaCopiaRighe({ percorso: () => fileGestione(nome), daVecchio });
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
    disco: discoDi('gestione-schede.json'),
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

  // La lista della Gestione fra un'apertura e l'altra: la copia di quell'account, i cambiati e il conto (#2470).
  const listaInMano = ListaGestione.creaLista({
    leggiTutti: async ({ fields }) => FEEDBACK().listAllPaged({ idToken: await liveToken(), fields }),
    leggiCambiati: async ({ since, fields }) => FEEDBACK().listChangedSince({ since, timeoutMs: 20000, idToken: await liveToken(), fields }),
    conta: async () => FEEDBACK().countAll({ timeoutMs: 20000, idToken: await liveToken() }),
    leggiVersioni: async () => {
      const { rows, complete, readTime } = await FEEDBACK().listAllPaged({ timeoutMs: 20000, idToken: await liveToken(), fields: ['__name__'] });
      return { versions: rows.map((r) => ({ _id: r._id, _updateTime: r._updateTime })), complete, readTime };
    },
    leggiRighe: async (ids, { fields }) => FEEDBACK().getMany(ids, { timeoutMs: 20000, idToken: await liveToken(), fields }),
    disco: discoDi('gestione-lista.json'),
  });

  // Il chiaro di quelle righe (#3129): all'apertura si aprono le sole buste nuove o cambiate.
  const Chiaro = require('../../chiaroGestione');
  const chiaroInMano = Chiaro.creaChiaro({ disco: discoDi('gestione-chiaro.json', Chiaro.daVecchio) });
  if (process.env.NODE_ENV === 'test') globalThis.__filoChiaroGestione = chiaroInMano;
  const campiLista = () => (Array.isArray(FEEDBACK()?.CAMPI_LISTA) ? FEEDBACK().CAMPI_LISTA : null);
  async function inChiaro(rows, { campi = campiLista(), progresso = null, ricorda = true } = {}) {
    return chiaroInMano.decifra(rows, { chi: emailOwner(), campi, priv: await getPrivateKey(), progresso, ricorda });
  }
  // Due Gestioni aperte insieme ricevono le stesse righe da `listaInMano.carica`: le buste si aprono una volta.
  let chiaroInVolo = null;
  function listaInChiaro(rows, { campi, complete, progresso }) {
    if (chiaroInVolo && chiaroInVolo.rows === rows) return chiaroInVolo.promessa;
    const promessa = inChiaro(rows, { campi, progresso }).then((out) => {
      if (complete) chiaroInMano.pota(rows.map((r) => r && r._id).filter(Boolean));
      return out;
    });
    chiaroInVolo = { rows, promessa };
    promessa.catch(() => {}).finally(() => { if (chiaroInVolo && chiaroInVolo.promessa === promessa) chiaroInVolo = null; });
    return promessa;
  }
  const aspettaChiaroInVolo = async () => { if (chiaroInVolo) await chiaroInVolo.promessa.catch(() => {}); };

  return { PUBLIC_VIEW, FEEDBACK, schedeInMano, publicCards, liveToken, listaInMano, chiaroInMano, inChiaro, listaInChiaro, aspettaChiaroInVolo };
};
