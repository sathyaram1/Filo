// Il dizionario del correttore, chiesto parola per parola (#1446): i segni li disegna Filo, il dizionario dice solo quali
// parole non conosce e cosa propone. Risponde quello di Filo, uguale su ogni sistema (#1585); finché non è pronto, quello
// del browser. Senza nessuno dei due ogni parola risulta giusta, mai un errore finto.

'use strict';

// `lingua` ('it', 'en'): solo quella (#2756); senza, le parole sbagliate in ogni lingua e le proposte delle lingue di
// serie. Il browser non la sa: risponde con le sue, e `diFilo()` dice se l'ultima risposta era di Filo.
module.exports = function dizionario(ipcRenderer, webFrame) {
  let diFilo = false;
  const chiedi = (canale, dato, lingua) => {
    let r = null;
    try { r = typeof lingua === 'string' && lingua ? ipcRenderer.sendSync(canale, dato, lingua) : ipcRenderer.sendSync(canale, dato); } catch (_) {}
    diFilo = Array.isArray(r);
    return r;
  };
  const delBrowser = (p) => { try { return Boolean(webFrame && webFrame.isWordMisspelled(p)); } catch (_) { return false; } };
  function sbagliate(parole, lingua) {
    const lista = (Array.isArray(parole) ? parole : []).map((p) => String(p ?? ''));
    if (!lista.length) return [];
    const r = chiedi('filo:dizionario-sbagliate', lista, lingua);
    return lista.map((p, i) => (Array.isArray(r) && typeof r[i] === 'boolean' ? r[i] : delBrowser(p)));
  }
  return Object.freeze({
    sbagliate,
    sbagliata(parola, lingua) { return sbagliate([parola], lingua)[0]; },
    proposte(parola, lingua) {
      const p = String(parola ?? '');
      const r = chiedi('filo:dizionario-proposte', p, lingua);
      if (Array.isArray(r)) return r.filter((x) => typeof x === 'string');
      try { return (webFrame && webFrame.getWordSuggestions(p)) || []; } catch (_) { return []; }
    },
    // Quali «nome.parola» sono uno spazio dimenticato e non un indirizzo (puntoAttaccato.js); `null` finché non si sa.
    nonIndirizzi(nomi, lingua) {
      let r = null;
      try { r = ipcRenderer.sendSync('filo:dizionario-non-indirizzi', nomi, lingua); } catch (_) {}
      return Array.isArray(r) ? r : null;
    },
    diFilo: () => diFilo,
  });
};
