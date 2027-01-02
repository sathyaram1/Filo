// La batteria come si vede (#4318): la pila piena in proporzione, il colore, il fulmine o la spina, e la frase dell'hover.
// La usano la barra laterale e la home. I dati vengono da src/shared/sistema.js.

(function (global) {
  'use strict';

  const AMBRA = 20;
  const ROSSO = 10;
  const COLORI = Object.freeze({ verde: '#7fb877', ambra: '#e0a23c', rosso: '#e8623f' });

  const FULMINE = 'M14.5 .8L8 9h4.2L10.8 15.2 17.5 6.8H13.2z';
  const SPINA = 'M9.8 5.4h5.4v1.9a2.7 2.7 0 0 1-5.4 0zM11.2 5.4V3M13.8 5.4V3M12.5 10v3';

  const conosciuto = (n) => n !== null && n !== undefined && n !== '' && Number.isFinite(Number(n));
  const tono = (n) => (!conosciuto(n) ? '' : n <= ROSSO ? 'rosso' : n <= AMBRA ? 'ambra' : 'verde');

  // `livello` null: la pila vuota, col trattino al posto del numero. `carta`: il colore che sta sotto, per il contorno.
  function svg({ livello = null, carica = false, collegata = false } = {}, { carta = 'var(--pila-sotto, transparent)' } = {}) {
    const t = tono(livello);
    const pieno = t ? `<rect x="3.25" y="4.25" width="${(18.5 * Math.min(100, Math.max(Number(livello), 6)) / 100).toFixed(1)}" height="7.5" rx="1.75" fill="${COLORI[t]}"/>` : '';
    const contorno = `stroke="${carta}" stroke-linecap="round" stroke-linejoin="round" paint-order="stroke"`;
    // Del colore della pila: una tinta chiara fissa, a pila quasi vuota su un tema chiaro, non si vedrebbe.
    const segno = carica ? `<path d="${FULMINE}" fill="currentColor" stroke-width="1.5" ${contorno}/>`
      : collegata ? `<path d="${SPINA}" fill="none" stroke-width="3.6" ${contorno}/><path d="${SPINA}" fill="currentColor" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>` : '';
    return `<svg class="pila" width="28" height="16" viewBox="0 0 28 16" aria-hidden="true"><rect x="1" y="2" width="23" height="12" rx="3.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M26.5 6.5v3" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>${pieno}${segno}</svg>`;
  }

  // `durata`: quella dell'app Batteria ({ tipo, fine, … }), o null. Senza stima niente orario.
  function frase({ carica = false, collegata = false } = {}, durata = null, oraDi = null) {
    const o = durata && durata.minuti && oraDi ? oraDi(durata.fine) : null;
    const quando = o ? `${o.quando ? `${o.quando} ` : ''}${o.alle}` : '';
    if (carica) return quando && durata.tipo === 'carica' ? `In carica, piena ${quando}` : 'In carica';
    if (collegata) return 'Collegata, non in carica';
    return quando && durata.tipo !== 'carica' ? `Dura fino ${o.quando ? `a ${quando}` : quando}` : 'A batteria';
  }

  global.SN_PILA = Object.freeze({ svg, tono, frase, COLORI, conosciuto });
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_PILA;
})(typeof globalThis !== 'undefined' ? globalThis : self);
