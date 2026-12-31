// La memoria della pagina prima dei suoi script (page-preload.js, solo nel frame principale): via la risposta al banner
// dei cookie quando il sito cambia elenco, e dentro quella che «Resta connesso» porta nel jar nuovo. Regola e chiavi
// le decide il main (tabs/tabCookies.js, tabs/tabRestaConnesso.js); i database li semina semina-database.js.

function sistemaMemoria(finestra, w) {
  if (!w) return;
  if (typeof w.pattern === 'string') {
    const re = new RegExp(w.pattern, 'i');
    const extra = new Set(Array.isArray(w.keys) ? w.keys : []);
    for (const st of [finestra.localStorage, finestra.sessionStorage]) {
      try { for (const k of Object.keys(st)) if (re.test(k) || extra.has(k)) st.removeItem(k); } catch (_) {}
    }
  }
  for (const [chiave, st] of [['semina', 'localStorage'], ['seminaSessione', 'sessionStorage']]) {
    if (!Array.isArray(w[chiave])) continue;
    for (const voce of w[chiave]) {
      try { if (Array.isArray(voce)) finestra[st].setItem(String(voce[0]), String(voce[1])); } catch (_) {}
    }
  }
  if (Array.isArray(w.seminaDb) && w.seminaDb.length) require('./semina-database.js').semina(finestra.indexedDB, w.seminaDb);
}

module.exports = { sistemaMemoria };
