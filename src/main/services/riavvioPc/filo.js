// La parte di Filo nel riavvio del computer (#4308): cosa sta facendo, cosa non tornerebbe, e il salvataggio prima di spegnere.
// Windows che si spegne non fa passare Filo dalla sua uscita normale: ciò che quella scrive si scrive qui, e si controlla.
'use strict';

const fs = require('node:fs');

const Storage = () => require('../../shim/storage');
const finestre = () => require('electron').BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && w._filoTabs);
const schede = () => finestre().flatMap((w) => w._filoTabs.tabs.map((t) => ({ w, t })));
const prova = (fn, altrimenti) => { try { return fn(); } catch (_) { return altrimenti; } };

// Un controllo che si rompe conta come «sta lavorando»: nel dubbio non si riavvia.
const LAVORI = [
  ['uno scaricamento', () => require('../downloads').scaricaInCorso()],
  ['una registrazione', () => require('../../registrazione').inCorso()],
  ['un lavoro in un’altra applicazione', () => !!require('../altreApp/lavoroFuori').stato()],
  ['un compito', () => require('../compitiRicorrenti').occupato()],
  ['una risposta', () => require('../turniInCorso').occupato(), 'turno'],
  ['un lavoro', () => require('../lavoriInCorso').quanti() > 0, 'turno'],
  // Un caricamento da una scheda non si riconosce da fuori: lo ferma la rete occupata.
];
/** Cosa sta facendo Filo, a parole. `conTurno` false: la richiesta arriva dalla chat, e il turno in corso è il suo. */
const lavori = ({ conTurno = true } = {}) => LAVORI.filter(([, si, che]) => (conTurno || che !== 'turno') && prova(si, true)).map(([nome]) => nome);

/** Ciò che dopo il riavvio non ci sarebbe più, e cosa si sente o si vede nelle schede. */
function fatti() {
  const tutte = schede();
  const Campi = require('../testoDeiCampi');
  const Permessi = require('../permessiPagine');
  const normali = tutte.filter((x) => !x.w._filoIncognito);
  // Il testo torna se Filo lo conserva; le scelte di un questionario accanto a quel testo no (`_soloQui`, per frame). Nelle
  // pagine di Filo lo dice la pagina: quasi tutte salvano da sole.
  const soloQui = (t) => [...(t._soloQui || [])].some((k) => t._moduli && t._moduli.has(k));
  const siPerde = (w, t) => (/^filo:/i.test(t.url) ? soloQui(t) || w._filoTabs.casellaPersa(t)
    : w._filoTabs._testoNonInviato(t) && (!Campi.tiene(t.view.webContents.id) || soloQui(t)));
  return {
    incognito: finestre().filter((w) => w._filoIncognito).length,
    testi: [
      ...normali.filter(({ w, t }) => prova(() => siPerde(w, t), true)).map(({ t }) => String(t.title || t.url || '')),
      ...finestre().filter((w) => !w._filoIncognito && w._filoTabs.chatAccanto && w._filoTabs.chatAccanto.aperta && w._filoTabs.chatAccanto.piena).map(() => 'Chat accanto alla pagina'),
    ],
    suona: tutte.some(({ t }) => !!t.audible || t._mediaInCorso > 0),
    ascolta: tutte.some(({ t }) => prova(() => (Permessi.segniDi(t.view.webContents) || { usati: [] }).usati.some((p) => p !== 'posizione'), true)),
  };
}

const principale = () => finestre().find((w) => !w._filoIncognito) || null;
const quanteSchede = () => { const w = principale(); return w ? w._filoTabs.tabs.length : 0; };

const TETTO_MS = 10000;
const conTetto = (p) => { let t; return Promise.race([Promise.resolve(p).then(() => true), new Promise((ok) => { t = setTimeout(() => ok(false), TETTO_MS); })]).finally(() => clearTimeout(t)); };
/** Tutto sul disco, con `altro` (lo stato del riavvio). Falso se qualcosa non c'è arrivato: allora non si riavvia. */
async function salva(altro) {
  const disco = Storage();
  const { congedaSchede } = require('../../tabs/chiusuraConCaselle');
  // Il congedo toglie l'audio alle pagine che aspetta: se poi il riavvio non parte, lo riprendono.
  const muti = schede().map(({ t }) => t.view && t.view.webContents).filter((wc) => wc && prova(() => !wc.isDestroyed() && !wc.isAudioMuted(), false));
  for (const w of finestre()) prova(() => w._filoTabs.visite.scriviTutte());
  const attese = [...finestre().map((w) => prova(() => congedaSchede(w._filoTabs), null)), Promise.resolve().then(() => globalThis.SN_IL_FILO.quandoFermo())].filter(Boolean);
  const tutto = await conTetto(Promise.all(attese)).catch(() => false);
  for (const wc of muti) prova(() => wc.setAudioMuted(false));
  if (!tutto) return false;
  require('../testoDeiCampi').scriviSubito();
  const w = principale();
  const aperte = w && w._filoTabs.statoPerLUscita();
  const chiave = globalThis.SN_CONST.STORAGE_KEYS.OPEN_TABS;
  disco.setSync({ ...(aperte ? { [chiave]: aperte } : {}), ...altro });
  // setSync non dice se il disco ha rifiutato: si rilegge il file.
  const scritto = prova(() => JSON.parse(fs.readFileSync(disco.percorso(), 'utf8')), null);
  return !!scritto && Object.entries({ ...(aperte ? { [chiave]: aperte } : {}), ...altro }).every(([k, v]) => JSON.stringify(scritto[k]) === JSON.stringify(v));
}

module.exports = { lavori, fatti, quanteSchede, salva };
