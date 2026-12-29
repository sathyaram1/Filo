// I nomi dei file scaricati: quello sicuro da scrivere sul disco e quello corto da mostrare negli avvisi. Li usa e li
// esporta downloads.js.
'use strict';

const path = require('node:path');

// Nome file sicuro: niente separatori, caratteri di controllo o traversal. Chromium ha già
// cambiato le barre in `_`, quindi ogni fila di due o più punti si comprime a uno, ovunque.
// Regola unica per i due cammini: anche «Salva immagine come…» propone nel dialogo questo nome (#1510).
function safeName(name, ripiego = 'download') {
  // I caratteri di direzione (U+202E & co.) non cambiano l'estensione vera ma
  // capovolgono come si LEGGE il nome: «fattura<RLO>txt.exe» si mostra come
  // «fatturaexe.txt». Il file su disco non deve poterlo fare (#588).
  let s = String(name || '');
  try { s = globalThis.SN_ESEGUIBILI.nomeVisibile(s); } catch (_) {}
  s = s.trim().replace(/[\x00-\x1f]/g, '');
  s = s.split(/[\\/]/).pop() || '';
  s = s.replace(/[<>:"|?*]/g, '_').replace(/\.{2,}/g, '.').replace(/^\.+/, '').trim();
  if (!s || s === '.' || s === '..') s = ripiego;
  return s.slice(0, 180);
}

// Un nome lunghissimo farebbe dell'avviso un riquadro enorme: si taglia in MEZZO, così
// restano leggibili sia l'inizio sia l'estensione.
function shortName(name, max = 44) {
  const s = String(name || '');
  if (s.length <= max) return s;
  const ext = path.extname(s).slice(0, 12);
  const head = s.slice(0, Math.max(4, max - ext.length - 4));
  return `${head}…${ext}`;
}

module.exports = { safeName, shortName };
