// computer(stato): la lettura fresca di batteria, rete, Bluetooth o uso della settimana, per una domanda proprio su quel
// dato (#3271). Gli altri messaggi hanno l'ultima lettura nel CONTESTO e non aspettano. Prove: tests/unit/letturaComputer.test.mjs.

'use strict';

const COSE = Object.freeze(['batteria', 'rete', 'bluetooth', 'settimana']);
const FS = () => globalThis.SN_FILO_STATE;

// Il modello può dirlo in altri modi («wi-fi»): quello che non si riconosce legge tutto il computer.
function cosaDi(action) {
  const c = String((action && (action.cosa ?? action.dato)) || '').trim().toLowerCase().replace(/[^a-z]/g, '');
  if (c === 'wifi' || c === 'internet') return 'rete';
  return COSE.includes(c) ? c : '';
}

async function leggi(action) {
  const cosa = cosaDi(action);
  const chiesto = Date.now();
  if (cosa === 'settimana') {
    const s = await FS().readSettimana({ fresco: true });
    const letto = (s && s.lettoIl) || null;
    return { cosa, letto, fresco: !s || !s.personale || (!!letto && letto >= chiesto), righe: s ? FS().righeSettimana(s) : [], nomi: [] };
  }
  const M = globalThis.SN_SISTEMA_MAIN;
  const fresca = M ? await M.statoFresco() : null;
  const stato = fresca || (M ? M.stato() : null);
  const { righe, nomi } = stato ? globalThis.SN_SISTEMA.righePrompt(stato, { solo: cosa }) : { righe: [], nomi: [] };
  // #4309 — com'è andata ogni rete e perché Filo ha cambiato: al modello solo con una domanda sulla rete.
  const va = cosa === 'rete' ? await require('./reteMiglioreChat').leggi() : { righe: [], nomi: [] };
  return { cosa, letto: (stato && stato.letto) || null, fresco: !!fresca, righe: [...righe, ...va.righe], nomi: [...nomi, ...va.nomi] };
}

// I nomi di reti e dispositivi li sceglie chi li gestisce: nella stessa busta della sezione SISTEMA.
function perModello(o) {
  const E = globalThis.SN_ESTERNO;
  const righe = Array.isArray(o && o.righe) ? o.righe : [];
  if (!righe.length) return 'Il computer non ha risposto e non c\'è una lettura di prima: è sconosciuto, dillo così.';
  const testa = o.fresco ? 'Letto adesso:'
    : `La lettura nuova non è arrivata. ${o.letto ? `Questa è di prima, del ${FS().oraAssoluta(o.letto)}: di' l'ora.` : 'È sconosciuto: dillo così.'}`;
  const nomi = (Array.isArray(o.nomi) ? o.nomi : []).map((n) => E.neutralizza(n, { unaRiga: true }));
  return [testa, ...righe, ...(nomi.length ? [E.imbusta({ tipo: 'NOMI_DISPOSITIVI', conIntestazione: true, testo: nomi.join('\n') })] : [])].join('\n');
}

module.exports = { leggi, perModello, cosaDi, COSE };
