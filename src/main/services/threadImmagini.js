// Le parti comuni dei thread che aprono immagini per il nome sensato (immagineHeic.js, tiffIsolato.js): un modulo come
// testo per il sorgente di un thread, e la riduzione dei pixel fatta lì, così al thread principale torna poco.

'use strict';

const fs = require('node:fs');

// Entra nei thread anche come testo (toString): usa solo i suoi argomenti.
// La media dei quadrati k×k, perché un tratto sottile di una scansione non sparisca.
function rimpicciolisci(w, h, canali, data, lato) {
  const k = Math.max(1, Math.ceil(Math.max(w, h) / lato));
  if (k === 1) return { width: w, height: h, channels: canali, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) };
  const W = Math.max(1, Math.floor(w / k));
  const H = Math.max(1, Math.floor(h / k));
  // Un'immagine più stretta di k ha meno di k punti da mediare.
  const kx = Math.min(k, w);
  const ky = Math.min(k, h);
  const out = new Uint8Array(W * H * canali);
  const n = kx * ky;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      for (let c = 0; c < canali; c++) {
        let somma = 0;
        for (let dy = 0; dy < ky; dy++) {
          for (let dx = 0, i = ((y * k + dy) * w + x * k) * canali + c; dx < kx; dx++, i += canali) somma += data[i];
        }
        out[(y * W + x) * canali + c] = somma / n;
      }
    }
  }
  return { width: W, height: H, channels: canali, data: out };
}

// Il sorgente di un thread si passa come testo: uno che legge un percorso dentro l'archivio dell'app non è garantito.
// `moduli`: il testo di chi quel file richiede, per nome.
function comeTesto(file, moduli = {}) {
  const elenco = Object.entries(moduli).map(([nome, t]) => `${JSON.stringify(nome)}: ${t}`).join(',\n');
  return `(function () { const m = { exports: {} }; const interni = {${elenco}}; const fuori = require;
(function (module, exports, require, __dirname, __filename) {\n${fs.readFileSync(file, 'utf8')}
})(m, m.exports, (n) => (n in interni ? interni[n] : fuori(n)), '', ''); return m.exports; })()`;
}

module.exports = { rimpicciolisci, comeTesto };
