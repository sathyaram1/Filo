// La memoria dello zoom per sito tenuta da Filo (#2767): host → livello, finché Filo resta aperto.
// Non zooma: il livello lo scrive il preload della scheda (src/preload/wheel-zoom.js), che è anche chi lo annota qui.
// Regole: patterns/lo-zoom-lo-tiene-filo-non-la-pagina.md.

// La chiave dello zoom di una pagina, anche per il registro dei cambi: l'host, e per le pagine di Filo il loro indirizzo.
function ospiteDelloZoom(url) {
  try {
    const u = new URL(String(url || ''));
    return u.protocol === 'filo:' ? `filo://${u.hostname}` : u.hostname.replace(/^www\./, '');
  } catch (_) { return ''; }
}

// L'unico punto che decide quali pagine hanno la memoria (solo i siti): chi la annota e chi la rimette passano da qui,
// se no una delle due strade annoterebbe livelli che l'altra non cerca mai (#2815.2).
function ospiteDelSito(url) {
  return /^https?:\/\//i.test(String(url || '')) ? ospiteDelloZoom(url) : '';
}

// Lo zoom salvato con una scheda riaperta o duplicata vale solo dove la memoria non conosce il sito (#2815.3): se no la
// scheda resterebbe diversa dalle altre del sito e ci salterebbe al primo collegamento. null = vale quello del sito.
function livelloDaRimettere(memoria, url, salvato) {
  const n = Number(salvato);
  if (salvato == null || !Number.isFinite(n)) return null;
  const ospite = ospiteDelSito(url);
  return ospite && memoria && memoria.livello(ospite) != null ? null : n;
}

function crea() {
  const livelli = new Map();
  return {
    // Anche il 100% si ricorda: chi riporta un sito alla dimensione reale lo ritrova così.
    ricorda(ospite, livello) {
      const n = Number(livello);
      if (!ospite || typeof ospite !== 'string' || !Number.isFinite(n)) return;
      livelli.set(ospite, n);
    },
    livello(ospite) {
      return ospite && livelli.has(ospite) ? livelli.get(ospite) : null;
    },
  };
}

// Le finestre normali ne hanno una sola; ogni finestra incognito se ne crea una, che muore con lei.
const normale = crea();

module.exports = { crea, normale, ospiteDelloZoom, ospiteDelSito, livelloDaRimettere };
