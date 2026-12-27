// Un documento Word o LibreOffice scaricato (#3494): ricorda da quale pagina viene, e se chi l'ha chiesto è ancora lì si
// apre da solo, come un PDF. L'avviso di fine download resta per chi intanto è andato altrove.
'use strict';

const D = require('./documentiAperti');

const web = (u) => /^https?:\/\//i.test(String(u || ''));

/** La pagina da cui è stato chiesto. La scheda-ponte che porta solo il file non è una pagina a cui rimandarlo. */
function provenienza(rec) {
  const ponte = rec._pagina === rec.url || rec._pagina === rec._primo;
  const url = web(rec._pagina) && !ponte ? rec._pagina : rec._apertaDa;
  if (!web(url)) return null;
  let titolo = '';
  try {
    for (const w of require('electron').BrowserWindow.getAllWindows()) {
      const t = w._filoTabs && w._filoTabs.tabs.find((x) => x.url === url);
      if (t) { titolo = t.title || ''; break; }
    }
  } catch (_) {}
  return { url, titolo };
}

function finestra(rec, scope) {
  const l = require('electron').BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && w._filoTabs && (require('./downloads').scopeOfWindow(w) || '') === (scope || ''));
  return l.find((w) => w.isFocused()) || l[0] || null;
}

/** La scheda davanti quando parte il download, per sapere se alla fine l'utente è ancora lì. */
function davanti(scope) {
  try { const w = finestra(null, scope); return w && w._filoTabs.activeId ? { w: w.id, tab: w._filoTabs.activeId } : null; } catch (_) { return null; }
}

async function acceso() {
  try { const s = await globalThis.SN_STORAGE.getSettings(); return !(s && s.documenti && (s.documenti.apriScaricati === false || s.documenti.apriQui === false)); } catch (_) { return true; }
}

/** Alla fine di un download. true se si è aperto da sé, e l'avviso non serve. */
async function arrivato(rec, scope) {
  if (!rec || rec.exe || !rec.savePath || !D.eDocumento(rec.savePath)) return false;
  const da = provenienza(rec);
  const win = finestra(rec, scope);
  const registrato = await D.registra(rec.savePath, { da, pri: !!scope });
  if (!registrato.ok || !rec._gesto || !win || !rec._davanti || win.id !== rec._davanti.w) return false;
  // Chi ha aperto la scheda-ponte e se l'è vista chiudere è tornato alla pagina di prima: vale anche quella.
  const qui = win._filoTabs.tabs.find((t) => t.id === win._filoTabs.activeId);
  if (!qui || (qui.id !== rec._davanti.tab && !(da && qui.url === da.url))) return false;
  if (!(await acceso())) return false;
  const r = await D.apriDaBottone(rec.savePath, win, { da });
  return !!r.ok;
}

const apri = (rec, scope) => D.apriDaBottone(rec.savePath, finestra(rec, scope), { da: provenienza(rec) });

module.exports = { provenienza, arrivato, apri, davanti };
