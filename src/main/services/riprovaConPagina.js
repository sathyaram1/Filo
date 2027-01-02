// I pezzi comuni a chi prende i byte dal main al posto di Chromium (handlers/misc.js, ripresaScaricamenti.js): il nome dalle
// intestazioni, lo spostamento fra dischi, e se la risposta è una pagina al posto del file (#1684.1).

const fs = require('node:fs');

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

module.exports = { eraPagina, paginaAlPosto, moveInto, filenameFromHeaders, filenameFromUrl };
