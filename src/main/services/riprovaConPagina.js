// «Riprova» che presenta la pagina (#1684.1, #1886.1): un sito che ha rifiutato il nuovo tentativo di Chromium, o un
// «Salva immagine come…». I byte li prende il main, e la voce di prima li segue. Anche i pezzi comuni ai byte presi
// dal main (nome dalle intestazioni, spostamento fra dischi), che usa pure handlers/misc.js.

const fs = require('node:fs');
const path = require('node:path');
const { sorveglia } = require('./scaricoSorvegliato');
const PrimoClic = require('./primoClicDelFile');

const MAX_RIMANDI = 10;

// Stesso volume: rinomina istantanea. Altro disco: copia a blocchi, mai passando dalla memoria.
async function moveInto(from, to) {
  try {
    await fs.promises.rename(from, to);
    return;
  } catch (e) {
    if (!e || (e.code !== 'EXDEV' && e.code !== 'EPERM' && e.code !== 'EACCES')) throw e;
  }
  await fs.promises.copyFile(from, to);
  try { await fs.promises.unlink(from); } catch (_) {}
}

// Nome file dal Content-Disposition se c'è, altrimenti dal path dell'URL.
function filenameFromHeaders(hdrs, url) {
  try {
    const cd = hdrs && hdrs['content-disposition'];
    if (cd) {
      // filename*=UTF-8''… (RFC 5987) ha priorità su filename=…
      let m = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(cd);
      if (m) { try { return decodeURIComponent(m[1].trim().replace(/^["']|["']$/g, '')); } catch (_) { return m[1]; } }
      m = /filename=("?)([^";]+)\1/i.exec(cd);
      if (m) return m[2].trim();
    }
  } catch (_) {}
  return filenameFromUrl(url);
}

function filenameFromUrl(url) {
  try {
    const u = new URL(url);
    const base = decodeURIComponent((u.pathname || '').split('/').filter(Boolean).pop() || '');
    return base || '';
  } catch (_) { return ''; }
}

// Un sito che rifiuta può rispondere con una pagina invece che con un errore. Vero se lo scaricamento da rifare era già
// una pagina, falso se no, null se non si sa: un tentativo rifiutato ha il tipo della pagina d'errore, e resta il nome.
const HTML = /^(text\/html|application\/xhtml\+xml)\b/i;
const NOME_DI_PAGINA = /\.(x?html?|shtml|php\d?|aspx?|jsp|cgi|do)$/i;
function eraPagina(rec) {
  if (rec.state === 'completed' && rec.mime) return HTML.test(rec.mime);
  if (typeof rec._eraPagina === 'boolean') return rec._eraPagina;
  const nome = String(rec.filename || '');
  if (rec.state === 'completed' && /\.x?html?$/i.test(nome)) return true;
  return NOME_DI_PAGINA.test(nome) || !/\.[a-z0-9]{1,8}$/i.test(nome) ? null : false;
}

// Vero se la risposta è una pagina al posto del file, da trattare come un rifiuto. Un allegato dichiarato è il file,
// qualunque tipo dica il sito. `puoPresentarla`: c'è ancora il tentativo che presenta la pagina, e nel dubbio decide lui.
function paginaAlPosto({ tipo = '', disposizione = '', eraPagina: era = null, puoPresentarla = false } = {}) {
  if (!HTML.test(String(tipo || '')) || /^\s*attachment/i.test(String(disposizione || '')) || era === true) return false;
  return era === false || puoPresentarla;
}

// Come il clic sul link: a ogni sito la provenienza che quel clic aveva presentato, e i rimandi vagliati come quelli di
// un «Salva immagine come…» (verso la rete di casa solo per una pagina che ci sta).
async function rispostaConPagina(ses, indirizzo, pagina, presentata, signal) {
  let ua = '';
  try { ua = typeof ses.getUserAgent === 'function' ? ses.getUserAgent() : ''; } catch (_) {}
  const risposta = await require('./perContoDellaScheda').perConto({ ses, pagina, ua }, indirizzo, {
    credenziali: 'include', lanSeLaPaginaCiSta: true, maxRedirect: MAX_RIMANDI, signal,
    refererDelClic: (verso) => PrimoClic.refererPer(presentata, verso),
  });
  return { risposta, servito: risposta.url || indirizzo };
}

// Un «Salva immagine come…» si rifà dalla stessa porta del primo tentativo, col contesto che quello aveva letto: Referer,
// politiche della pagina, rete di casa e rimandi vagliati allo stesso modo.
async function rispostaPerConto(ses, indirizzo, perConto, signal) {
  const P = require('./perContoDellaScheda');
  const risposta = await P.perConto({ ...perConto, ses }, indirizzo, {
    ...P.opzioniPerByte({ kind: perConto.kind, politiche: perConto.politiche }), signal,
  });
  return { risposta, servito: risposta.url || indirizzo };
}

// `perConto`: il contesto di un «Salva immagine/video come…» (downloads.beginManual), che la voce nuova si tiene.
// `presentata`: per un link, la provenienza che il primo clic aveva detto a ogni sito (primoClicDelFile.js).
async function riprova({ id, scope = '', ses, indirizzo, pagina, nome, paese = null, perConto = null, presentata = null, eraPagina: era = null }) {
  const D = require('./downloads');
  const entry = D.beginManual({ url: indirizzo, filename: nome, scope, riusa: id, pagina, sessione: ses, annuncia: true, paese, perConto, presentata });
  let perche = '';
  const sorveglianza = sorveglia();
  let parte = '';
  const togliParte = async () => { if (parte) { try { await fs.promises.unlink(parte); } catch (_) {} } };
  try {
    const { risposta, servito } = perConto
      ? await rispostaPerConto(ses, indirizzo, perConto, sorveglianza.signal)
      : await rispostaConPagina(ses, indirizzo, pagina, presentata, sorveglianza.signal);
    if (!risposta.ok || !risposta.body) {
      perche = PrimoClic.percheRifiutato(risposta.status);
      try { await risposta.body?.cancel?.(); } catch (_) {}
      throw new Error(`HTTP ${risposta.status}`);
    }
    const disposizione = risposta.headers.get('content-disposition') || '';
    if (paginaAlPosto({ tipo: risposta.headers.get('content-type'), disposizione, eraPagina: era })) {
      try { await risposta.body.cancel(); } catch (_) {}
      throw new Error('una pagina al posto del file');
    }
    if (entry.cancelled()) { try { await risposta.body.cancel(); } catch (_) {} return; }
    entry.servito(servito);
    const atteso = parseInt(risposta.headers.get('content-length'), 10);
    const totale = Number.isFinite(atteso) && atteso > 0 ? atteso : 0;
    let arrivato = filenameFromHeaders({ 'content-disposition': disposizione }, servito);
    // Una pagina accettata si chiama da pagina anche se l'indirizzo finisce in «.pdf», come fa Chromium.
    if (!disposizione && HTML.test(risposta.headers.get('content-type') || '')) arrivato = `${path.basename(arrivato, path.extname(arrivato)) || 'pagina'}.html`;
    const scelto = D.safeName(PrimoClic.nomeDelRifatto(nome, arrivato, { dalSito: PrimoClic.nomeDettoDalSito(disposizione) }), nome);
    entry.nomina(scelto);
    // Un programma passa dalla domanda di Filo come al primo tentativo (#588): i byte crescono in quarantena.
    const via = entry.permesso(scelto);
    parte = D.uniquePath(entry.cartella(), `${scelto}.filo-part`);
    entry.progress(0, totale);
    let ricevuti = 0;
    const out = fs.createWriteStream(parte);
    const lettore = risposta.body.getReader();
    try {
      for (;;) {
        const { done, value } = await lettore.read();
        if (done) break;
        sorveglianza.vivo();
        if (entry.cancelled()) throw new Error('annullato');
        ricevuti += value.length;
        if (!out.write(value)) await new Promise((r) => out.once('drain', r));
        entry.progress(ricevuti, totale);
      }
    } finally {
      await new Promise((r) => out.end(r));
    }
    // Un Content-Length dichiarato e non raggiunto è una risposta troncata, non un file valido.
    if ((totale && ricevuti < totale) || !ricevuti) throw new Error('scaricamento interrotto');
    sorveglianza.chiudi();
    if (!(await via) || entry.cancelled()) { await togliParte(); return; }
    const finale = D.uniquePath(D.downloadsDir(), scelto);
    await moveInto(parte, finale);
    parte = '';
    await entry.done(finale);
  } catch (_) {
    await togliParte();
    if (!entry.cancelled()) entry.fail(perche);
  } finally {
    sorveglianza.chiudi();
  }
}

module.exports = { riprova, eraPagina, paginaAlPosto, moveInto, filenameFromHeaders, filenameFromUrl };
