// Le azioni di Filo sulle immagini: trovarle sul web, crearle, cercarle fra le foto dell'utente, farle girare sullo sfondo
// (#2272, #3498). Esporta la tabella tipo -> funzione che eseguiAzioneFilo consulta; il lavoro vero sta in
// ../immaginiDelleRisposte.js, ../fotoDelPc.js, ../sfondoHome.js e ../caroselloSfondo.js.

const path = require('node:path');
const ImmaginiChat = require('../immaginiDelleRisposte');
const { getEffectiveSettings, Gate, doveSiSceglieIlModello } = require('../impostazioniEffettive');

const S = () => globalThis.SN_SFONDO_HOME;
const Sfondo = () => require('../sfondoHome');
const Carosello = () => require('../caroselloSfondo');
// Un carosello di due o tre foto si ripete subito: quelle cercate per girare sono di più di quelle da scegliere.
const QUANTE_NEL_GIRO = 8;
const CREATE_NEL_GIRO = 3;
const ALTRE_CREATE = 3;

// La prima immagine pronta diventa lo sfondo mentre le altre arrivano; dopo, cosa ne è stato lo dice `esito`.
function perLoSfondo(modo) {
  let messo = null;
  return {
    prima: modo === 'metti' ? async (v) => { messo = await Sfondo().metti(v.src, v).catch((e) => ({ ok: false, frase: (e && e.message) || String(e) })); } : null,
    async esito(immagini, ogni) {
      if (!modo) return {};
      if (modo === 'metti') return { sfondo: modo, messo: !!(messo && messo.ok), ...(messo && !messo.ok ? { nonMesso: messo.frase } : {}) };
      if (modo === 'carosello' && immagini.length) return { sfondo: modo, carosello: conta(await Carosello().metti(immagini, { ogni })) };
      return { sfondo: modo };
    },
  };
}

const conta = (r) => (r.ok ? { quante: r.immagini.length, ogni: r.ogni, inMoto: r.inMoto } : { errore: r.frase });

async function azioneImmaginiWeb(action) {
  const query = globalThis.SN_ACTION_LEVELS.ricercaImmaginiDi(action);
  if (!query) return { executed: false, kept: true, output: { cerca: '', immagini: [], error: 'ricerca vuota' } };
  const modo = S().modo(action);
  const giro = perLoSfondo(modo);
  try {
    const settings = await getEffectiveSettings();
    const tavilyKey = (settings.apiKeys && settings.apiKeys.tavily) || '';
    const r = modo
      ? await ImmaginiChat.cercaSfondi(query, { tavilyKey, prima: giro.prima, ...(modo === 'carosello' ? { quante: QUANTE_NEL_GIRO } : {}) })
      : await ImmaginiChat.cerca(query, { tavilyKey });
    return {
      executed: r.ok, kept: true,
      output: { cerca: query, immagini: r.immagini, provider: r.provider || '', ...(r.reason ? { reason: r.reason } : {}), ...(r.guasto ? { guasto: true } : {}), ...await giro.esito(r.immagini, action.ogni) },
    };
  } catch (e) {
    return { executed: false, kept: true, output: { cerca: query, immagini: [], ...(modo ? { sfondo: modo } : {}), error: (e && e.message) || String(e) } };
  }
}

// Quanti disegni: uno, salvo che l'utente ne chieda altri o abbia acceso «crea subito 4 proposte». Il tetto lo tiene `genera`.
function quantiDisegni(action, modo, settings) {
  const chiesti = Math.round(Number(action.quante)) || 0;
  if (chiesti > 0) return modo === 'carosello' ? Math.max(2, chiesti) : chiesti;
  if (!modo) return 1;
  if (modo === 'carosello') return CREATE_NEL_GIRO;
  if (modo === 'alternative') return ALTRE_CREATE;
  return settings.creaImmagini && settings.creaImmagini.quattroProposte === true ? 4 : 1;
}

async function azioneGeneraImmagine(action, { avanzamento = null } = {}) {
  const descrizione = globalThis.SN_ACTION_LEVELS.descrizioneImmagineDi(action);
  if (!descrizione) return { executed: false, kept: true, output: { descrizione: '', immagini: [], error: 'descrizione vuota' } };
  // Lo strumento si chiama «web», e per tutto il disegno la riga d'attesa direbbe «Cerco sul web…» (#3497).
  try { if (avanzamento) avanzamento(0, 1); } catch (_) {}
  const modo = S().modo(action);
  const giro = perLoSfondo(modo);
  try {
    const settings = await getEffectiveSettings();
    const proporzioni = globalThis.SN_IMMAGINI_MODELLI.PROPORZIONI.find((p) => p === String(action.proporzioni || '').replace(/\s/g, '')) || '';
    const r = await ImmaginiChat.genera(descrizione, {
      // Uno sfondo ha la forma dello schermo, qualunque proporzione abbia scritto il modello.
      settings, gate: Gate, proporzioni: modo ? '' : proporzioni, sfondo: !!modo, quante: quantiDisegni(action, modo, settings), prima: giro.prima,
    });
    return {
      executed: r.ok, kept: true,
      output: {
        descrizione, ...(proporzioni && !modo ? { proporzioni } : {}), immagini: r.immagini, ...(r.riprova ? { riprova: true } : {}), ...(r.spenta ? { spenta: true } : {}),
        ...(r.reason ? { reason: r.reason } : {}), ...(r.testo ? { testo: r.testo } : {}), ...(r.mancate ? { mancate: r.mancate } : {}), ...(r.chieste ? { chieste: r.chieste, massimo: r.massimo } : {}),
        // Dove si rimedia: coi modelli predefiniti la scelta non c'è, e mandarci l'utente lo lascerebbe senza strada.
        ...(r.senzaModello ? { senzaModello: true, dove: doveSiSceglieIlModello(settings, globalThis.SN_CONST.ACTIONS.IMAGE_GEN) } : {}),
        ...await giro.esito(r.immagini, action.ogni),
      },
    };
  } catch (e) {
    return { executed: false, kept: true, output: { descrizione, immagini: [], ...(modo ? { sfondo: modo } : {}), error: (e && e.message) || String(e) } };
  }
}

// ── Le foto dell'utente ─────────────────────────────────────────────────────

const Foto = () => require('../fotoDelPc');
const cosaCercata = (a) => String((a && (a.cosa ?? a.query ?? a.descrizione ?? a.testo)) || '').trim();
const inizio = (a) => Math.max(0, Math.round(Number(a && a.da)) || 0);
// Le candidate trovate da `prepara`, per la stessa azione: fra la domanda e lo sguardo l'elenco non si rifà.
const elenchi = new WeakMap();

// Quante foto ha già guardato il modello per la stessa richiesta: rifare la ricerca con altre parole non aggira il tetto.
const DIECI_MINUTI = 600000;
const guardatePer = new Map();
const chiaveRichiesta = ({ chatId, richiesta, parole }) => `${chatId || ''}|${String(richiesta || (Array.isArray(parole) ? parole.join('\n') : parole) || '').slice(-2000)}`;
function giaGuardate(chiave) {
  for (const [k, v] of guardatePer) if (Date.now() - v.ora > DIECI_MINUTI) guardatePer.delete(k);
  return (guardatePer.get(chiave) || { n: 0 }).n;
}

// Da sola, senza la domanda all'utente: autonomia Automatico o più, privacy che non chiede sempre, cartelle sue, sotto il tetto.
function partedaSola(settings, { fuori, oltre }) {
  const A = globalThis.SN_AUTONOMIA;
  const autonomia = A.livelloAttivo(settings && settings.autonomia && settings.autonomia.livello);
  if (!(A.indice(autonomia) >= A.indice('automatico')) || fuori || oltre) return false;
  const r = globalThis.SN_LIVELLI_PRIVACY.regola(settings);
  return (require('../../shim/storage').inIncognito() ? r.incognito : r.livello) !== 'sempre';
}

async function cartellaDaGuardare(action, { sender }, tipo) {
  const { perimetroLettura } = require('../porteUscita');
  const DatiFilo = require('../datiFilo');
  action._perimetro = perimetroLettura(sender);
  const luogo = await Foto().dove(action.cartella);
  if (luogo.rete) return { fine: { executed: false, kept: true, output: { ...require('../autonomiaFonti').ricercaSuAltroComputer(action), immagini: [] } } };
  if (DatiFilo.dentro(luogo.percorso || '') || DatiFilo.dentro(String(action.cartella ?? ''))) return { fine: DatiFilo.fermo(tipo, { immagini: [] }) };
  action._cartella = luogo.percorso;
  return { luogo, fuori: globalThis.SN_ACTION_LEVELS.cartellaFotoFuori(action) };
}

async function preparaCercaFoto(action, opzioni) {
  for (const k of ['_cartella', '_foto', '_costoFoto', '_daSola', '_giaGuardate']) delete action[k];
  const cosa = cosaCercata(action);
  const modo = S().modo(action);
  const vuoto = (extra) => ({ executed: false, kept: true, output: { cosa, immagini: [], ...(modo ? { sfondo: modo } : {}), ...extra } });
  if (!cosa) return vuoto({ error: 'cosa cercare è vuoto' });
  const { fine, luogo, fuori } = await cartellaDaGuardare(action, opzioni, 'CERCA_FOTO');
  if (fine) return fine;
  if (luogo.manca) return vuoto({ cartellaMancante: String(action.cartella || '') });
  const trovate = await Foto().candidate({ parole: action.parole, dal: action.dal, al: action.al }, luogo);
  const da = inizio(action);
  const restano = Math.max(0, trovate.voci.length - da);
  if (!restano) return vuoto({ foto: { totale: trovate.voci.length, guardate: 0, saltate: Foto().fraseSaltate(trovate) } });
  const chiave = chiaveRichiesta(opzioni);
  const prima = Math.max(giaGuardate(chiave), da);
  // Fino al tetto della richiesta si va senza richiedere: chiede solo il pezzo che lo supera, una volta.
  const tetto = S().FOTO_AL_MASSIMO;
  const oltre = tetto - prima < Math.min(S().FOTO_A_GRUPPO, restano);
  const n = Math.min(oltre ? tetto : tetto - prima, restano);
  elenchi.set(action, { ...trovate, da, n, chiave });
  action._foto = { n, totale: trovate.voci.length };
  action._giaGuardate = prima;
  action._costoFoto = await Foto().stimaCosto(n);
  let settings = {};
  try { settings = await globalThis.SN_STORAGE.getSettings(); } catch (_) {}
  // Oltre il tetto la domanda «continuo?» la fa il codice, col costo: anche in Automatico, e anche se il modello riparte da sé.
  action._daSola = partedaSola(settings, { fuori, oltre });
  return null;
}

async function azioneCercaFoto(action, { avanzamento = null, segnale = null } = {}) {
  const cosa = cosaCercata(action);
  const modo = S().modo(action);
  const giro = perLoSfondo(modo);
  const elenco = elenchi.get(action);
  if (!elenco) return { executed: false, kept: true, output: { cosa, immagini: [], error: 'le foto non sono più in elenco' } };
  const { da, n, chiave } = elenco;
  const immagini = [];
  const m = modo ? require('../sfondiDalWeb').schermo() : { larghezza: 1280, altezza: 1280 };
  const r = await Foto().guarda(elenco.voci.slice(da, da + n), {
    cosa, sfondo: !!modo, gate: Gate, segnale, avanzamento,
    trovata: async (v, riduci) => {
      const grande = await riduci({ file: v.file }, { lato: Math.max(m.larghezza, m.altezza), qualita: 0.88 });
      const src = grande ? await ImmaginiChat.copiaGrande(Buffer.from(grande.dato.replace(/^data:[^,]*,/, ''), 'base64')) : '';
      if (!src) return false;
      const voce = ImmaginiChat.ricorda([{
        id: ImmaginiChat.nuovoId('f'), src, titolo: path.basename(v.file), sito: '', file: v.file, larghezza: grande.larghezza, altezza: grande.altezza, ...(modo ? { sfondo: true } : {}),
      }])[0];
      immagini.push(voce);
      if (immagini.length === 1 && giro.prima) await giro.prima(voce);
      return true;
    },
  });
  guardatePer.set(chiave, { n: Math.max(giaGuardate(chiave), da) + r.guardate, ora: Date.now() });
  const totale = elenco.voci.length;
  // Il seguito parte dopo quelle passate, comprese le foto che non si sono aperte.
  const seguito = da + r.passate;
  const resto = Math.max(0, totale - seguito);
  const saltate = Foto().fraseSaltate({ ...elenco, delicate: r.delicate, mancate: r.mancate });
  return {
    executed: immagini.length > 0, kept: true,
    output: {
      cosa, immagini,
      foto: {
        guardate: r.guardate, totale, ...(saltate ? { saltate } : {}), ...(r.fermata ? { fermata: true } : {}),
        ...(resto && !r.errore ? { resto, seguito } : {}),
      },
      ...(r.errore ? { error: ImmaginiChat.fraseErrore(r.errore, 'non sono riuscito a guardare le foto') } : {}),
      ...await giro.esito(immagini, action.ogni),
    },
  };
}

// ── Il carosello ────────────────────────────────────────────────────────────

async function preparaCarosello(action, opzioni) {
  delete action._cartella;
  delete action._daLeggere;
  if (!String(action.cartella || '').trim()) return null;
  const { fine, luogo } = await cartellaDaGuardare(action, opzioni, 'CAROSELLO');
  if (fine) return fine;
  action._daLeggere = luogo.manca ? '' : luogo.cartelle[0] || '';
  if (!action._daLeggere) return { executed: false, kept: true, output: { carosello: { errore: `la cartella «${String(action.cartella)}» non c'è` } } };
  return null;
}

async function azioneCarosello(action) {
  const C = Carosello();
  const ogni = S().ogniValido(action.ogni);
  if (action.ogni && !ogni) return { executed: false, kept: true, output: { carosello: { errore: `ogni quanto può essere: ${S().OGNI.map((o) => o.id).join(', ')}` } } };
  const chiudi = (r, extra = {}) => ({ executed: r.ok === true, kept: true, output: { carosello: { ...conta(r), ...extra } } });
  if (action.spegni === true) return chiudi(await C.spegni(), { spento: true });
  if (action._daLeggere) {
    const { voci, trovate, saltate } = await C.dallaCartella(action._daLeggere);
    const resto = { ...(trovate > voci.length && voci.length >= S().MAX_CAROSELLO ? { trovate, massimo: S().MAX_CAROSELLO } : {}), ...(saltate ? { saltate } : {}) };
    const servono = action.aggiungi === true ? 1 : 2;
    if (voci.length < servono) {
      const quante = voci.length ? 'c\'è una foto sola, e per un carosello ne servono almeno due' : 'non c\'è nessuna foto da usare';
      return { executed: false, kept: true, output: { carosello: { errore: `in quella cartella, sottocartelle comprese, ${quante}`, ...resto } } };
    }
    return chiudi(await (action.aggiungi === true ? C.aggiungi(voci, { ogni }) : C.metti(voci, { ogni })), resto);
  }
  const ids = Array.isArray(action.immagini) ? action.immagini : String(action.immagini || '').split(/[\s,;]+/);
  const viste = ImmaginiChat.giaViste();
  const voci = ids.map((i) => viste.get(String(i).trim().toLowerCase())).filter(Boolean);
  if (voci.length) return chiudi(await (action.aggiungi === true ? C.aggiungi(voci, { ogni }) : C.metti(voci, { ogni })));
  if (ids.some((i) => String(i).trim())) return { executed: false, kept: true, output: { carosello: { errore: 'quelle immagini non ci sono più: cercale di nuovo' } } };
  if (ogni) {
    const r = await C.ogni(ogni);
    // «Cambiala ogni giorno» con una foto sola: l'intervallo è preso, ma non gira niente finché non ce ne sono altre.
    return chiudi(r, r.ok && !r.inMoto ? { servonoAltre: true } : {});
  }
  return { executed: false, kept: true, output: { carosello: { errore: 'servono le immagini, una cartella, ogni quanto cambiare o spegni' } } };
}

module.exports = {
  IMMAGINI_WEB: azioneImmaginiWeb,
  GENERA_IMMAGINE: azioneGeneraImmagine,
  CERCA_FOTO: azioneCercaFoto,
  CAROSELLO: azioneCarosello,
  prepara: { CERCA_FOTO: preparaCercaFoto, CAROSELLO: preparaCarosello },
};
