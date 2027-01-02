// Una richiesta a volume, Bluetooth o Wi-Fi (dalla chat o da un tasto) nella forma unica che comandiSistema.js esegue,
// o { errore } con cosa non va. Le regole su nomi e indirizzi gliele passa lui.
'use strict';

const ComandiAudio = require('./audioComandi');
if (!globalThis.SN_CONST) require('../../shared/constants.js');
const NOME_DATO_MAX = globalThis.SN_CONST.NOME_DISPOSITIVO_MAX;

const vero = (v) => v === true || v === 1 || /^(true|1|si|sì|yes|on|acceso|accendi)$/i.test(String(v ?? '').trim());
const falso = (v) => v === false || v === 0 || /^(false|0|no|off|spento|spegni)$/i.test(String(v ?? '').trim());
const booleano = (v) => (vero(v) ? true : falso(v) ? false : null);
const testo = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());

function normalizza(r, { nomeValido, normalizzaIndirizzo, passoVolume }) {
  const q = r && typeof r === 'object' ? r : {};
  const cosa = String(q.cosa || '').toLowerCase();
  if (cosa === 'volume') return ComandiAudio.normalizza(q, { booleano, vero, nomeValido, passoVolume });
  if (cosa === 'bluetooth' || cosa === 'wifi') {
    const out = { cosa };
    if (vero(q.elenca)) { out.elenca = true; if (q.precarica === true) out.precarica = true; return out; }
    // #2396 — i dispositivi mai abbinati che il computer vede adesso.
    if (cosa === 'bluetooth' && vero(q.cerca)) { out.cerca = true; return out; }
    const nome = testo(cosa === 'wifi' ? (q.rete ?? q.nome ?? q.ssid) : (q.dispositivo ?? q.nome));
    const cancellaStorico = vero(q.cancellaStorico ?? q.cancella_storico);
    // #4309 — lo storico: rimettere quello appena cancellato, o cancellarlo di tutte le reti.
    if (cosa === 'wifi' && q.rimettiStorico != null) { out.rimettiStorico = testo(q.rimettiStorico); return out; }
    if (cosa === 'wifi' && !nome && vero(q.cancellaStorico)) { out.cancellaStorico = true; return out; }
    // Riquadro e tasto destro passano anche l'indirizzo: trova il dispositivo anche senza nome, e fra due nomi uguali.
    const indirizzo = cosa === 'bluetooth' && normalizzaIndirizzo(q.indirizzo, 'win32') ? String(q.indirizzo).trim() : null;
    if (nome || indirizzo) {
      if (nome) {
        const errore = nomeValido(nome);
        if (errore) return { errore: `nome ${errore}` };
      }
      out.nome = nome;
      if (indirizzo) out.indirizzo = indirizzo;
      // #2096 — dimenticare il dispositivo abbinato o la rete conosciuta: chi la chiede la conferma prima.
      if (vero(q.dimentica)) { out.dimentica = true; return out; }
      if (cosa === 'wifi') {
        if (vero(q.comeVa)) { out.comeVa = true; return out; }
        if (vero(q.cancellaStorico)) { out.cancellaStorico = true; return out; }
        if (q.evita != null && q.evita !== '') {
          const b = booleano(q.evita);
          if (b === null) return { errore: 'evita non capito: true o false' };
          out.evita = b;
          return out;
        }
      }
      // #2396 — abbinare (e collegare) uno dei dispositivi nuovi in vista.
      if (cosa === 'bluetooth' && vero(q.abbina)) { out.abbina = true; return out; }
      // #2096 — fra i preferiti (in cima all'elenco della home) o fuori.
      if (cosa === 'bluetooth' && q.preferito != null && q.preferito !== '') {
        const b = booleano(q.preferito);
        if (b === null) return { errore: 'preferito non capito: true o false' };
        out.preferito = b;
        return out;
      }
      // #2395, #2400 — il nome con cui la home lo mostra; vuoto ridà quello scelto da Filo.
      if (q.rinomina != null) {
        const n = testo(q.rinomina).replace(/\s+/g, ' ');
        if (n.length > NOME_DATO_MAX) return { errore: `rinomina troppo lungo: al più ${NOME_DATO_MAX} caratteri` };
        if (/[\u0000-\u001f\u007f]/.test(n)) return { errore: 'rinomina non valido: niente caratteri di controllo' };
        out.rinomina = n;
        return out;
      }
      // #2398 — cosa fa Filo quando il dispositivo si accende; «predefinita» torna alla scelta per tutti.
      if (cosa === 'bluetooth' && q.accensione != null && q.accensione !== '') {
        const v = testo(q.accensione).toLowerCase();
        const scelte = Object.values(globalThis.SN_CONST.ACCESI_BT);
        if (v === 'predefinita') out.accensione = null;
        else if (scelte.includes(v)) out.accensione = v;
        else return { errore: `accensione non capita: ${scelte.join(', ')} o predefinita` };
        return out;
      }
      if (cosa === 'bluetooth') {
        // «Spegni le cuffie» arriva come acceso:false col nome: vuol dire scollegarle, non collegarle.
        const c = q.collega == null || q.collega === '' ? booleano(q.acceso) !== false : booleano(q.collega);
        if (c === null) return { errore: 'collega non capito: true o false' };
        out.collega = c;
      }
      // #2400 — la password di una rete nuova, scritta nell'app Wi-Fi: com'è, spazi compresi; la regola (lunghezza,
      // caratteri) è una sola, in wifiSistema.js, e dice il motivo all'utente.
      if (cosa === 'wifi' && typeof q.password === 'string' && q.password !== '') out.password = q.password;
      return out;
    }
    if (q.acceso != null && q.acceso !== '') {
      const b = booleano(q.acceso);
      if (b === null) return { errore: 'acceso non capito: true o false' };
      out.acceso = b;
      return out;
    }
    return { errore: cosa === 'wifi' ? 'niente da fare: passa acceso, rete o elenca' : 'niente da fare: passa acceso, dispositivo o elenca' };
  }
  return { errore: 'comando del sistema sconosciuto' };
}

module.exports = { normalizza, NOME_DATO_MAX };
