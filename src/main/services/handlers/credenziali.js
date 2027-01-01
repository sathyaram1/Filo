// Password, indirizzi e carte (#1762): i moduli inviati nei siti, il tasto destro sui loro campi e la pagina filo://password.
// Un segreto esce solo di qui e solo verso quella pagina, una voce alla volta e a richiesta; da un sito si sa solo quante sono.
// Regole: patterns/i-segreti-salvati-escono-solo-nel-campo-scelto.md; prove: tests/unit/cassaforteConfine.test.mjs.

const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { daFilo, paginaPassword } = require('./origine');
const { cassaforte, TIPI, CESTINO_MS } = require('../cassaforte');
const Righe = require('../../proposteCredenziali');
const Email = require('../../propostaEmail');
const Salvataggio = require('../../proposteSalvataggio');
const Porta = require('../portaPassword');

const K = globalThis.SN_CAMPO_CREDENZIALI;
const VIETATO = { ok: false, code: 'forbidden', error: 'forbidden' };
const COPIA_MS = 60 * 1000;

const { nomeDelSito: nomeDi, troppoPesante } = globalThis.SN_CSV_PASSWORD;

// Quello che la pagina mostra senza che nessuno chieda un segreto.
function riga(tipo, x) {
  const base = { id: x.id, usato: x.usato || 0, conNote: !!x.note };
  if (tipo === 'accessi') return { ...base, origine: x.origine, sito: nomeDi(x.origine), utente: x.utente, altre: (x.altre || []).map((a) => ({ id: a.id, da: a.da, scambi: a.scambi || 0 })) };
  if (tipo === 'indirizzi') return { ...base, ...Object.fromEntries(K.INDIRIZZO.map((k) => [k, x[k] || ''])) };
  return { ...base, nome: x.nome, circuito: K.circuito(x.numero), ultime: Righe.ultime(x.numero), scadenza: Righe.scadenza(x) };
}

function elenco() {
  const c = cassaforte();
  const stato = c.stato();
  const d = c.leggi();
  return {
    ok: true, stato, browser: Porta.offerta(), portate: Porta.ultimoGiro(),
    ...Object.fromEntries(TIPI.map((t) => [t, d[t].map((x) => riga(t, x))])),
    mai: d.mai.map((origine) => ({ origine, sito: nomeDi(origine) })),
    cestino: d.cestino.map((v) => ({ tipo: v.tipo, tolto: v.tolto, scade: v.tolto + CESTINO_MS, ...riga(v.tipo, v.voce) })),
  };
}

let daSvuotare = null;

// Fuori dalla cronologia appunti, e via dagli appunti dopo un minuto se c'è ancora.
async function copia(valore, segreto) {
  const { clipboard } = require('electron');
  try { await clipboard.writeText(valore); } catch (_) { return { ok: false, error: 'Non sono riuscito a copiarla. Riprova.' }; }
  clearTimeout(daSvuotare);
  return segreto ? daDimenticare(valore) : { ok: true };
}

async function daDimenticare(valore) {
  const { clipboard } = require('electron');
  clearTimeout(daSvuotare);
  await require('../appuntiTolti').perFilo().voceTolta({ type: 'text', text: valore }).catch(() => {});
  daSvuotare = setTimeout(async () => {
    try { if ((await clipboard.readText()) === valore) clipboard.clear(); } catch (_) {}
  }, COPIA_MS);
  if (daSvuotare.unref) daSvuotare.unref();
  return { ok: true, secondi: COPIA_MS / 1000 };
}

let inArrivo = null; // { gettone, file, voci, scartate }

async function scegliCsv(win) {
  const { dialog } = require('electron');
  const r = await dialog.showOpenDialog(win || undefined, {
    title: 'Il file CSV delle password', properties: ['openFile'], filters: [{ name: 'CSV', extensions: ['csv'] }, { name: 'Tutti i file', extensions: ['*'] }],
  });
  const file = r && !r.canceled && r.filePaths && r.filePaths[0];
  return file ? leggiCsv(file) : { ok: false, annullato: true };
}

async function leggiCsv(file) {
  let testo = '';
  try {
    const troppo = troppoPesante((await fsp.stat(file)).size);
    if (troppo) return { ok: false, error: troppo };
    testo = await fsp.readFile(file, 'utf8');
  } catch (_) { return { ok: false, error: 'Non riesco a leggere quel file. Controlla che ci sia ancora e riprova.' }; }
  const l = globalThis.SN_CSV_PASSWORD.leggi(testo);
  if (!l.ok) return { ok: false, error: 'In quel file non trovo un elenco di password. Serve il CSV che Chrome salva da Impostazioni, Password, Esporta.' };
  const p = cassaforte().importa(l.voci, { prova: true });
  if (!p.ok) return p;
  inArrivo = { gettone: crypto.randomUUID(), file, voci: l.voci };
  return {
    ok: true, gettone: inArrivo.gettone, nome: path.basename(file), nuove: p.nuove, uguali: p.uguali, diverse: p.diverse,
    senzaSito: l.scartate.senzaSito, senzaPassword: l.scartate.senzaPassword, scartate: p.scartate || 0,
  };
}

let altraTolta = null; // { id, altra, posto }: l'ultima tolta, per «Annulla». La pagina non la vede.

const altraDi = (id, quale) => {
  const x = cassaforte().trova('accessi', id);
  const a = x && (x.altre || []).find((v) => v.id === quale);
  return a ? a.password : '';
};
const SPARITA = { ok: false, code: 'assente', error: 'Quella password non c’è più.' };

const OPERAZIONI = {
  elenco: () => elenco(),
  mostra: ({ tipo, id }) => {
    const x = cassaforte().trova(tipo, id);
    if (!x) return { ok: false, code: 'assente', error: 'Questa voce non c’è più.' };
    const { altre: _altre, ...dati } = x;
    return { ok: true, dati };
  },
  mostraAltra: ({ id, quale }) => { const v = altraDi(id, quale); return v ? { ok: true, password: v } : SPARITA; },
  copiaAltra: ({ id, quale }) => { const v = altraDi(id, quale); return v ? copia(v, true) : SPARITA; },
  usaAltra: ({ id, quale }) => cassaforte().usaAltra(id, quale),
  togliAltra: ({ id, quale }) => {
    const r = cassaforte().togliAltra(id, quale);
    if (r.ok) altraTolta = { id, altra: r.tolta, posto: r.posto };
    return { ok: r.ok, error: r.error };
  },
  rimettiAltra: ({ id, quale }) => {
    if (!altraTolta || altraTolta.id !== id || altraTolta.altra.id !== quale) return SPARITA;
    const r = cassaforte().rimettiAltra(id, altraTolta.altra, altraTolta.posto);
    if (r.ok) altraTolta = null;
    return { ok: r.ok, error: r.error };
  },
  // Apre la scheda del sì e basta: l'esito lo dice lei, e qui arriva l'avviso che l'elenco è cambiato.
  porta: (_m, win) => { Email.portaQui(win); return { ok: true }; },
  copia: ({ tipo, id, campo }) => {
    const x = cassaforte().trova(tipo, id);
    const v = x && Object.hasOwn(x, campo) ? String(x[campo] || '') : '';
    return v ? copia(v, campo === 'password' || campo === 'numero' || campo === 'note') : { ok: false, error: 'Non c’è niente da copiare.' };
  },
  // Copiata a mano, da un campo scoperto: vale come il pulsante.
  copiata: async () => {
    const t = await Promise.resolve(require('electron').clipboard.readText()).catch(() => '');
    return t ? daDimenticare(t) : { ok: false };
  },
  scrivi: ({ tipo, id, dati }) => {
    const c = cassaforte();
    const prima = id ? c.trova(tipo, id) : null;
    if (id && !prima) return { ok: false, code: 'assente', error: 'Questa voce non c’è più.' };
    return c.salva(tipo, { ...(prima || {}), ...(dati && typeof dati === 'object' ? dati : {}) }, id ? { id } : {});
  },
  togli: ({ tipo, id }) => cassaforte().togli(tipo, id),
  ripristina: ({ id }) => cassaforte().ripristina(id),
  // Senza id svuota: la pagina lo dice a parte, un id perso per strada non deve svuotare tutto.
  elimina: ({ id, tutte }) => (id || tutte === true ? cassaforte().elimina(tutte === true ? '' : String(id)) : { ok: false, code: 'assente' }),
  mai: ({ origine, mai }) => (mai ? cassaforte().escludi(origine) : cassaforte().riammetti(origine)),
  importaScegli: (_m, win) => scegliCsv(win),
  // Un file lasciato sulla pagina: solo se è un CSV, e di ciò che c'è dentro tornano solo i conti.
  importaFile: ({ file }) => (typeof file === 'string' && path.isAbsolute(file) && /\.csv$/i.test(file) ? leggiCsv(file)
    : { ok: false, error: 'Qui puoi lasciare il file con le password esportate da un browser.' }),
  // Il file che Filo ha trovato guardando il computer: la pagina ne dice l'id, il percorso resta qui.
  importaTrovato: async ({ id }) => {
    const Salute = require('../salute');
    const file = await Salute.dove({ id: String(id || '') }).catch(() => '');
    return file && await Salute.esportato(String(id)) ? OPERAZIONI.importaFile({ file }) : { ok: false, error: 'Quel file non c\'è più.' };
  },
  importa: ({ gettone, usaFile }) => {
    if (!inArrivo || inArrivo.gettone !== gettone) return { ok: false, error: 'Scegli di nuovo il file.' };
    const r = cassaforte().importa(inArrivo.voci, { aggiorna: usaFile === true });
    if (r.ok) inArrivo.voci = [];
    return r;
  },
  cestinaCsv: async ({ gettone }) => {
    if (!inArrivo || inArrivo.gettone !== gettone) return { ok: false, error: 'Quel file non lo trovo più.' };
    try { await require('../cestino').cestina(inArrivo.file); } catch (_) { return { ok: false, error: 'Non sono riuscito a spostarlo nel cestino: cancellalo tu, dentro ci sono le password in chiaro.' }; }
    inArrivo = null;
    await require('../salute').buttato().catch(() => {});
    return { ok: true };
  },
};
const SCRIVONO = new Set(['scrivi', 'togli', 'ripristina', 'elimina', 'mai', 'importaScegli', 'importaFile', 'importaTrovato', 'importa', 'usaAltra', 'togliAltra', 'rimettiAltra', 'porta']);
const IN_INCOGNITO = 'In incognito non si salva e non si cambia niente. Fallo da una finestra normale.';

module.exports = function register(on, ctx) {
  const { MSG, winOf } = ctx;

  cassaforte().quandoCambia(() => { try { ctx.broadcastToFiloPages({ type: MSG.PASSWORD_CAMBIATE }); } catch (_) {} });

  on(MSG.CREDENZIALI_INVIATE, (msg, sender) => Salvataggio.daContenuto(msg, sender));

  on(MSG.CREDENZIALI_PROPOSTA, async (msg, sender) => {
    if (!sender || sender.isShell !== true) return VIETATO;
    const r = Salvataggio.rispondi(String((msg && msg.id) || ''), msg && msg.fai === 'mai' ? 'mai' : 'salva');
    const win = winOf(sender);
    if (win && !win.isDestroyed()) win.webContents.send('shell:toast', { text: r.text, opts: { ...r.opts, tipo: 'dati_salvati' } });
    return { ok: r.ok };
  });

  on(MSG.CREDENZIALI_STATO, async (msg, sender) => {
    const tipo = String((msg && msg.tipo) || '');
    const genere = K.genereDi(tipo);
    const origine = sender && sender.frame ? Righe.origineAmmessa(sender.frame) : '';
    if (!genere || !origine || !Email.paginaWeb(sender)) return { ok: false };
    const c = cassaforte();
    const o = Righe.opzioni(await globalThis.SN_STORAGE.getSettings().catch(() => ({})));
    if (!o[genere] || (genere === 'carte' && !Righe.sicura(origine))) return { ok: false };
    const incognito = Email.inIncognito(sender);
    const quante = await Email.quante(sender, tipo);
    return {
      ok: true, genere, quante, escluso: c.escluso(origine), salva: o.salva && !incognito && c.stato().disponibile,
      porta: genere === 'password' && !quante ? Email.offertaPorta({ wc: sender.wc, incognito }) : '',
    };
  });

  on(MSG.CREDENZIALI_SITO, async (msg, sender) => {
    const origine = sender && sender.frame ? Righe.origineAmmessa(sender.frame) : '';
    if (!origine || !Email.paginaWeb(sender)) return VIETATO;
    const fai = msg && msg.fai;
    if (fai === 'mai' || fai === 'riammetti') {
      if (Email.inIncognito(sender)) return { ok: false, error: IN_INCOGNITO };
      const r = fai === 'mai' ? cassaforte().escludi(origine) : cassaforte().riammetti(origine);
      const win = winOf(sender);
      const text = !r.ok ? (r.error || 'Non ci sono riuscito. Riprova.') : fai === 'mai' ? `Su ${nomeDi(origine)} non te lo chiedo più.` : `Su ${nomeDi(origine)} ti chiedo di nuovo se salvare.`;
      try { win.webContents.send('shell:toast', { text, opts: { tipo: 'dati_salvati', key: 'credenziali-sito' } }); } catch (_) {}
      return r;
    }
    // Apre solo la scheda: il sì resta un clic lì sopra, che la pagina non può dare.
    if (fai === 'porta') {
      if (!Email.offertaPorta({ wc: sender.wc, incognito: Email.inIncognito(sender) })) return VIETATO;
      Email.portaQui(winOf(sender));
      return { ok: true };
    }
    if (fai !== 'apri' && fai !== 'aggiungi') return VIETATO;
    const genere = K.genereDi(String((msg && msg.tipo) || ''));
    const tipo = genere === 'password' || !genere ? 'accessi' : genere;
    Email.apriPassword(winOf(sender), fai === 'aggiungi' ? `nuova=${tipo}&sito=${encodeURIComponent(origine)}` : tipo);
    return { ok: true };
  });

  on(MSG.PASSWORD_PAGINA, async (msg, sender, origin) => {
    if (!daFilo(origin, sender) || !paginaPassword(origin)) return VIETATO;
    const op = String((msg && msg.op) || '');
    if (!Object.hasOwn(OPERAZIONI, op)) return VIETATO;
    if (SCRIVONO.has(op) && Email.inIncognito(sender)) return { ok: false, code: 'incognito', error: IN_INCOGNITO };
    const r = await OPERAZIONI[op](msg, winOf(sender));
    return op === 'elenco' ? { ...r, incognito: Email.inIncognito(sender) } : r;
  });
};
