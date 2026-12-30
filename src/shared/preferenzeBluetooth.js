// Le voci del Bluetooth, a parole: i dispositivi preferiti, il controllo di quelli vicini, cosa fare quando se ne accende
// uno. Le usa preferences.js.

(function (global) {
  'use strict';

  const { parsePrefBool } = global.SN_PREFERENZE_COMUNI;
  const { SVUOTA, opElenco } = global.SN_PREFERENZE_ELENCHI;

  // Le voci del sondaggio Bluetooth: solo Windows sa chiamare un dispositivo abbinato, altrove cambiarle non fa niente.
  function fuoriDaWindows() {
    if (!global.SN_TASTI && typeof require === 'function') require('./tasti.js');
    return global.SN_TASTI.piattaforma() !== 'win32';
  }

  const VOCI_PREFERITI = [
    // #2096 — i dispositivi Bluetooth in cima all'elenco della home, per indirizzo. Metterne uno detto per nome lo fa
    // BLUETOOTH con `preferito`, che trova l'indirizzo vero: qui si tolgono, si svuotano o si scrivono gli indirizzi.
    {
      keys: ['bluetooth_preferiti', 'dispositivi bluetooth preferiti', 'preferiti bluetooth'],
      scrive: ['bluetoothPreferiti'],
      aiuto: '"togli <indirizzi>" | "aggiungi <indirizzi>" | "solo <indirizzi>" | "svuota" (indirizzi Bluetooth in qualunque forma, '
        + 'con o senza separatori, separati da virgole; per metterne uno detto per nome usa computer(bluetooth) con dispositivo e preferito)',
      costo: 1,
      risk: 'Cambia quali dispositivi Bluetooth stanno in cima all\'elenco della home.',
      build(v) {
        // Si salva nella forma dell'elenco dei dispositivi di questo sistema, l'unica che i preferiti confrontano: la regola
        // la tiene src/main/services/comandiSistema.js (normalizzaIndirizzo).
        if (!global.SN_COMANDI_SISTEMA && typeof require === 'function') {
          try { require('../main/services/comandiSistema.js'); } catch (_) {}
        }
        const N = global.SN_COMANDI_SISTEMA && global.SN_COMANDI_SISTEMA.normalizzaIndirizzo;
        const indirizzo = (p) => (N ? N(String(p).trim()) : null);
        const s = String(v == null ? '' : v).trim();
        const pezzi = s.replace(/^(aggiungi|togli|solo)\s+/i, '').split(/\s*,\s*|\s+e\s+/).filter(Boolean);
        if (!SVUOTA.test(s) && pezzi.some((p) => !indirizzo(p))) {
          return { rifiuto: 'qui vanno gli indirizzi Bluetooth (come 00:11:22:33:44:55): un dispositivo detto per nome si mette fra i preferiti con computer(bluetooth)' };
        }
        const o = opElenco(v, null, indirizzo);
        if (!o || o.rifiuto) return o;
        const nome = 'Dispositivi Bluetooth preferiti';
        const lista = o.voci.join(', ');
        const label = o.op === 'aggiungi' ? `${nome} → aggiungi ${lista}` : o.op === 'togli' ? `${nome} → togli ${lista}`
          : (o.voci.length ? `${nome} → solo ${lista}` : `${nome} → svuota l'elenco`);
        return { partial: { bluetoothPreferiti: o.voci }, label, elenco: { percorso: 'bluetoothPreferiti', op: o.op, voci: o.voci, nome } };
      },
    },
  ];

  const VOCI_VICINI = [
    // #2395 — quanto spesso la home chiama i dispositivi Bluetooth abbinati per sapere chi è vicino.
    {
      nascosta: fuoriDaWindows,
      scrive: ['bluetoothSondaggio'],
      aiuto: '"spesso" | "di rado" | "spento" (con la home aperta Filo chiama a turno i dispositivi Bluetooth abbinati per mostrare solo quelli vicini: spesso aggiorna l\'elenco in circa 2 minuti, di rado in circa 8, spento usa l\'ultima volta che il computer li ha visti; nessun costo)',
      costo: 1,
      keys: ['sondaggio_bluetooth', 'controllo dei dispositivi bluetooth vicini', 'dispositivi bluetooth vicini',
        'controlla i dispositivi bluetooth', 'bluetoothsondaggio'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
        const { NORMALE, LENTO, SPENTO } = global.SN_CONST.SONDAGGIO_BT;
        const parole = {
          [NORMALE]: ['spesso', 'normale', 'di serie', 'predefinito', 'sempre'],
          [LENTO]: ['di rado', 'raramente', 'lento', 'meno spesso', 'piano'],
          [SPENTO]: ['spento', 'mai', 'non controllare', 'niente'],
        };
        const b = parsePrefBool(v);
        const modo = Object.keys(parole).find((k) => parole[k].includes(s)) || (b === null ? null : (b ? NORMALE : SPENTO));
        if (!modo) return null;
        const detto = { [NORMALE]: 'controllati spesso', [LENTO]: 'controllati di rado', [SPENTO]: 'non controllati' }[modo];
        return { partial: { bluetoothSondaggio: modo }, label: `Dispositivi Bluetooth vicini → ${detto}` };
      },
    },
    // #2398 — lo stesso controllo con la home chiusa: serve ad accorgersi dei dispositivi accesi.
    {
      nascosta: fuoriDaWindows,
      scrive: ['bluetoothSondaggioFuori'],
      aiuto: '"ogni 2 minuti" | "ogni 10 minuti" | "spento" (a home chiusa, per accorgersi dei dispositivi accesi)',
      costo: 1,
      keys: ['sondaggio_bluetooth_fuori', 'dispositivi bluetooth con la home chiusa', 'bluetoothsondaggiofuori'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
        const { NORMALE, LENTO, SPENTO } = global.SN_CONST.SONDAGGIO_BT;
        const parole = {
          [NORMALE]: ['ogni 2 minuti', 'spesso', 'normale', 'di serie', 'predefinito', 'sempre'],
          [LENTO]: ['ogni 10 minuti', 'di rado', 'raramente', 'lento', 'meno spesso'],
          [SPENTO]: ['spento', 'mai', 'non controllare', 'niente'],
        };
        const b = parsePrefBool(v);
        const modo = Object.keys(parole).find((k) => parole[k].includes(s)) || (b === null ? null : (b ? NORMALE : SPENTO));
        if (!modo) return null;
        const detto = { [NORMALE]: 'controllati ogni 2 minuti', [LENTO]: 'controllati ogni 10 minuti', [SPENTO]: 'non controllati' }[modo];
        return { partial: { bluetoothSondaggioFuori: modo }, label: `Dispositivi Bluetooth con la home chiusa → ${detto}` };
      },
    },
    // #2398 — cosa fa Filo quando l'utente accende cuffie o casse abbinate (per uno solo: computer(bluetooth), accensione).
    {
      nascosta: fuoriDaWindows,
      scrive: ['bluetoothAccesi'],
      aiuto: '"collega" | "chiedi" | "niente" (cuffie o casse abbinate appena accese; per una sola: computer(bluetooth) con accensione)',
      costo: 1,
      keys: ['bluetooth_acceso', 'dispositivo bluetooth acceso', 'bluetoothaccesi'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
        const { COLLEGA, CHIEDI, NIENTE } = global.SN_CONST.ACCESI_BT;
        const parole = {
          [COLLEGA]: ['collega', 'collegale', 'collegalo', 'da solo', 'automatico', 'di serie', 'predefinito'],
          [CHIEDI]: ['chiedi', 'chiedimelo', 'chiedi prima', 'chiedi sempre', 'domanda'],
          [NIENTE]: ['niente', 'nulla', 'non fare niente', 'mai', 'spento'],
        };
        const b = parsePrefBool(v);
        const modo = Object.keys(parole).find((k) => parole[k].includes(s)) || (b === null ? null : (b ? COLLEGA : NIENTE));
        if (!modo) return null;
        return { partial: { bluetoothAccesi: modo }, label: `Dispositivo Bluetooth acceso → ${global.SN_CONST.ACCESI_DETTI[modo]}` };
      },
    },
  ];

  global.SN_PREFERENZE_BLUETOOTH = { VOCI_PREFERITI, VOCI_VICINI };
})(typeof globalThis !== 'undefined' ? globalThis : self);
