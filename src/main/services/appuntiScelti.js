// Quali voci della cronologia appunti intende chi chiede a Filo di toglierle o rimetterle (#1257), e come si nominano
// senza dirne il contenuto: dentro ci sono password, e la riga dell'azione la leggono il modello e il registro.
// Prove: tests/unit/appuntiScelti.test.mjs.
'use strict';

require('../../shared/clipboardHistory.js');
require('../../shared/guardianoStatico.js');
require('../../shared/riservatiNelTesto.js');

const testoDi = (v) => globalThis.SN_CLIPBOARD.normalizza(v && v.text);
const unaParola = (t) => t !== '' && !/\s/.test(t);
const eIndirizzo = (t) => unaParola(t) && globalThis.SN_GUARDIANO_STATICO.indirizzoOEmail(t);
const DICE_PASSWORD = /(?:^|[^\p{L}])(?:password|passwd|pwd|passphrase|pin)(?![\p{L}])/iu;

function ePassword(v) {
  if (!v || v.type !== 'text') return false;
  const t = testoDi(v);
  if (unaParola(t)) return globalThis.SN_RISERVATI_TESTO.formaDiPassword(t);
  return t.length <= 200 && DICE_PASSWORD.test(t);
}

function tipoChiesto(a) {
  const t = String((a && a.tipo) || '').toLowerCase();
  if (/immag|foto|screenshot|schermat|image/.test(t)) return 'immagine';
  if (/password|pin|codic|segret/.test(t)) return 'password';
  if (/indirizz|link|url|mail/.test(t)) return 'indirizzo';
  return /test|text/.test(t) ? 'testo' : '';
}

const DEL_TIPO = {
  immagine: (v) => v.type === 'image',
  testo: (v) => v.type === 'text',
  indirizzo: (v) => v.type === 'text' && eIndirizzo(testoDi(v)),
  password: ePassword,
};

function conLeParole(v, parole) {
  const t = (v.type === 'image' ? String(v.description || '') : testoDi(v)).toLowerCase();
  return parole.every((p) => t.includes(p));
}

/**
 * PURA. `voci` dalla più recente, `azione` coi campi del modello e i sì già normalizzati. Senza `tutto` né `quante` è una
 * voce sola, l'ultima che corrisponde: chi dice «la password che ho copiato» ne intende una. Torna { voci, altre, incerta }.
 */
function scegli(voci, azione, { rimette = false } = {}) {
  const a = azione || {};
  const perSempre = !rimette && a.per_sempre === true;
  const soloNascoste = rimette || (perSempre && a.nascoste === true);
  let fra = (Array.isArray(voci) ? voci : []).filter((v) => v && (soloNascoste ? v.nascosta : perSempre || !v.nascosta));
  if (rimette) fra = [...fra].sort((x, y) => (Number(y.nascosta) || 0) - (Number(x.nascosta) || 0));
  const parole = String(a.query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (parole.length) fra = fra.filter((v) => conLeParole(v, parole));
  const tipo = tipoChiesto(a);
  let incerta = false;
  if (tipo) {
    const del = fra.filter(DEL_TIPO[tipo]);
    // Una password fatta di una parola sola («gattonero») non ha la forma di una password: si nasconde l'ultima parola
    // copiata e lo si dice, tanto si rimette. Per sempre no.
    if (!del.length && tipo === 'password' && !perSempre) {
      const parola = fra.find((v) => v.type === 'text' && unaParola(testoDi(v)) && !eIndirizzo(testoDi(v)) && testoDi(v).length <= 64);
      return { voci: parola ? [parola] : [], altre: 0, incerta: !!parola };
    }
    fra = del;
  }
  if (a.tutto === true) return { voci: fra, altre: 0, incerta };
  const n = Math.floor(Number(a.quante));
  // «Rimettila» senza dire quale: quelle nascoste con l'ultima richiesta, tutte insieme.
  const ultime = rimette && !tipo && !parole.length && !(n >= 1) && fra.length
    ? fra.filter((v) => v.nascosta === fra[0].nascosta) : fra.slice(0, n >= 1 ? n : 1);
  return { voci: ultime, altre: fra.length - ultime.length, incerta };
}

const NOMI = {
  immagine: ['un\'immagine', 'immagini', 'copiata'],
  password: ['una password', 'password', 'copiata'],
  indirizzo: ['un indirizzo', 'indirizzi', 'copiato'],
  testo: ['un testo', 'testi', 'copiato'],
};
const cose = (v) => (v.type === 'image' ? 'immagine' : ePassword(v) ? 'password' : eIndirizzo(testoDi(v)) ? 'indirizzo' : 'testo');

function quando(ts, adesso) {
  const d = new Date(Number(ts));
  if (!Number(ts) || Number.isNaN(d.getTime())) return '';
  const ora = `alle ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const giorno = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const fa = Math.round((giorno(new Date(adesso)) - giorno(d)) / 86400000);
  if (fa === 0) return ora;
  return fa === 1 ? `ieri ${ora}` : `il ${d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })} ${ora}`;
}

// «una password copiata alle 14:32», «3 voci (2 testi e un'immagine)».
function nomina(voci, adesso = Date.now()) {
  if (!voci.length) return '';
  if (voci.length === 1) {
    const [uno, , copiata] = NOMI[cose(voci[0])];
    const q = quando(voci[0].ts, adesso);
    return q ? `${uno} ${copiata} ${q}` : uno;
  }
  const conti = new Map();
  for (const v of voci) conti.set(cose(v), (conti.get(cose(v)) || 0) + 1);
  if (conti.size === 1) {
    const [, plurale, copiata] = NOMI[[...conti.keys()][0]];
    return `${voci.length} voci (${copiata === 'copiato' ? 'tutti' : 'tutte'} ${plurale})`;
  }
  const pezzi = [...conti].map(([k, n]) => (n === 1 ? NOMI[k][0] : `${n} ${NOMI[k][1]}`));
  return `${voci.length} voci (${pezzi.slice(0, -1).join(', ')} e ${pezzi[pezzi.length - 1]})`;
}

module.exports = { scegli, nomina, ePassword };
