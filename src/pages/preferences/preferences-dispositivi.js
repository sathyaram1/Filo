// Preferenze: i dispositivi Bluetooth preferiti, le loro scelte all'accensione e i nomi dati a dispositivi e reti Wi-Fi
// (#2096, #2398, #2395, #2400). Si danno dalla home o chiedendolo a Filo; qui si vedono tutti, anche di un dispositivo
// dimenticato o di una rete lontana, e si tolgono. Gli aiuti della pagina (crocette, «Salvato») li passa preferences.js.
(function () {
  'use strict';

  let $ = null;
  let MSG = null;
  let righeConCrocetta = null;
  let flashSaved = null;

  // Ogni valore salvato si legge con la regola di tutti: quella che usa anche il main.
  const LETTO = {
    bluetoothPreferiti: (v) => window.SN_SISTEMA.preferitiBluetooth(v),
    bluetoothNomi: (v) => window.SN_SISTEMA.nomiDati(v),
    wifiNomi: (v) => window.SN_SISTEMA.nomiDati(v),
    bluetoothAccesiPer: (v) => window.SN_CONST.accesiPerDispositivo(v),
    avvisiCentroZittiti: (v) => window.SN_SISTEMA.nomiDati(v),
    wifiEscluse: (v) => window.SN_SISTEMA.nomiDati(v),
  };

  // Il nome vero di un indirizzo lo dice l'elenco degli abbinati, letto solo se serve; senza, resta l'indirizzo.
  const nomiBt = new Map();
  let nomiBtLetti = false;
  let preferitiBt = null;
  const nomiDati = { bluetoothNomi: null, wifiNomi: null };

  function disegnaPreferitiBt(elenco) {
    const box = $('bluetoothPreferiti');
    if (!box) return;
    preferitiBt = LETTO.bluetoothPreferiti(elenco);
    righeConCrocetta(box, preferitiBt, {
      vuoto: 'Nessuno. Li metti col tasto destro su un dispositivo, dal Bluetooth della home, o chiedendolo a Filo.',
      chiave: 'indirizzo',
      testo: (ind) => (nomiBt.has(ind) ? `${nomiBt.get(ind)} · ${ind}` : ind),
      aria: (t) => `Togli ${t} dai preferiti`,
      togli: (ind) => salva('bluetoothPreferiti', (preferitiBt || []).filter((x) => x !== ind)),
    });
    if (preferitiBt.length) leggiNomiBt();
  }

  function leggiNomiBt() {
    if (nomiBtLetti) return;
    nomiBtLetti = true;
    chrome.runtime.sendMessage({ type: MSG.SISTEMA_COMANDA, richiesta: { cosa: 'bluetooth', elenca: true } }).then((r) => {
      for (const d of (r && r.ok && Array.isArray(r.elenco) ? r.elenco : [])) if (d && d.indirizzo) nomiBt.set(d.indirizzo, String(d.nome || ''));
      if (!nomiBt.size) return;
      disegnaPreferitiBt(preferitiBt);
      disegnaNomi('bluetoothNomi', nomiDati.bluetoothNomi);
      disegnaAccesiBt(accesiBt);
    }).catch(() => {});
  }

  // Cosa fa Filo quando un dispositivo si accende, per uno solo (#2398): tolta una scelta, vale di nuovo quella per tutti.
  let accesiBt = null;
  function disegnaAccesiBt(per) {
    const box = $('bluetoothAccesiPer');
    if (!box) return;
    accesiBt = LETTO.bluetoothAccesiPer(per);
    const indirizzi = Object.keys(accesiBt);
    righeConCrocetta(box, indirizzi, {
      vuoto: 'Nessuno. La scegli col tasto destro su un dispositivo, dal Bluetooth della home, o chiedendolo a Filo.',
      chiave: 'indirizzo',
      testo: (ind) => `${nomiBt.get(ind) || ind} · ${window.SN_CONST.ACCESI_DETTI[accesiBt[ind]]}`,
      aria: (t) => `Togli la scelta di ${t}`,
      togli: (ind) => {
        const dopo = { ...accesiBt };
        delete dopo[ind];
        salva('bluetoothAccesiPer', dopo);
      },
    });
    if (indirizzi.length) leggiNomiBt();
  }

  // I nomi dati: dei dispositivi per indirizzo (accanto il nome vero, se letto), delle reti per nome vero della rete.
  // Tolto un nome, torna quello scelto da Filo.
  const NOMI = {
    bluetoothNomi: {
      vuoto: 'Nessuno. Li dai col tasto destro su un dispositivo, dal Bluetooth della home, o chiedendolo a Filo.',
      chiave: 'indirizzo',
      vero: (k) => nomiBt.get(k) || k,
    },
    wifiNomi: {
      vuoto: 'Nessuno. Li dai col tasto destro su una rete, dal Wi-Fi della home, o chiedendolo a Filo.',
      chiave: 'rete',
      vero: (k) => k,
    },
  };
  function disegnaNomi(chi, nomi) {
    const box = $(chi);
    if (!box) return;
    const dati = LETTO[chi](nomi);
    nomiDati[chi] = dati;
    const chiavi = Object.keys(dati);
    righeConCrocetta(box, chiavi, {
      vuoto: NOMI[chi].vuoto,
      chiave: NOMI[chi].chiave,
      testo: (k) => `${dati[k]} · ${NOMI[chi].vero(k)}`,
      aria: (t) => `Togli il nome dato ${t}`,
      togli: (k) => {
        const dopo = { ...nomiDati[chi] };
        delete dopo[k];
        salva(chi, dopo);
      },
    });
    if (chi === 'bluetoothNomi' && chiavi.length) leggiNomiBt();
  }

  // I dispositivi zittiti negli avvisi al centro (#4306): senza nessuno il riquadro non c'è.
  let zittiti = null;
  function disegnaZittiti(dati) {
    const box = $('avvisiCentroZittiti');
    if (!box) return;
    zittiti = LETTO.avvisiCentroZittiti(dati);
    const indirizzi = Object.keys(zittiti);
    $('centroZittiti').hidden = !indirizzi.length;
    righeConCrocetta(box, indirizzi, {
      vuoto: '', chiave: 'indirizzo', testo: (ind) => zittiti[ind] || ind, aria: (t) => `${t} avvisa di nuovo`, titolo: 'Avvisa di nuovo',
      togli: (ind) => {
        const dopo = { ...zittiti };
        delete dopo[ind];
        salva('avvisiCentroZittiti', dopo);
      },
    });
  }

  // Le reti a cui Filo non passa da solo (#4309): si aggiungono dall'app Wi-Fi, qui si vedono e si tolgono.
  let escluse = null;
  function disegnaEscluse(dati) {
    const box = $('wifiEscluse');
    if (!box) return;
    escluse = LETTO.wifiEscluse(dati);
    const reti = Object.keys(escluse);
    $('retiEscluse').hidden = !reti.length;
    righeConCrocetta(box, reti, {
      vuoto: '', chiave: 'rete', testo: (k) => (escluse[k] === k ? k : `${escluse[k]} · ${k}`), aria: (t) => `Filo può passare di nuovo a ${t}`, titolo: 'Filo può passarci di nuovo',
      togli: (k) => {
        const dopo = { ...escluse };
        delete dopo[k];
        salva('wifiEscluse', dopo);
      },
    });
  }

  const DISEGNA = {
    avvisiCentroZittiti: disegnaZittiti,
    wifiEscluse: disegnaEscluse,
    bluetoothPreferiti: disegnaPreferitiBt,
    bluetoothNomi: (v) => disegnaNomi('bluetoothNomi', v),
    wifiNomi: (v) => disegnaNomi('wifiNomi', v),
    bluetoothAccesiPer: disegnaAccesiBt,
  };
  const HINT = { bluetoothAccesiPer: 'bluetoothAccesiHint' };
  async function salva(chi, nuovo) {
    DISEGNA[chi](nuovo);
    await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { [chi]: nuovo } });
    flashSaved(HINT[chi] || `${chi}Hint`);
  }

  const salvati = {
    bluetoothPreferiti: () => preferitiBt || [], bluetoothNomi: () => nomiDati.bluetoothNomi || {}, wifiNomi: () => nomiDati.wifiNomi || {},
    bluetoothAccesiPer: () => accesiBt || {}, avvisiCentroZittiti: () => zittiti || {}, wifiEscluse: () => escluse || {},
  };
  // Le impostazioni cambiate altrove (la home, la chat): si ridisegna solo l'elenco che è cambiato.
  function aggiorna(settings, { tutto = false } = {}) {
    for (const chi of Object.keys(DISEGNA)) {
      if (tutto || JSON.stringify(LETTO[chi](settings[chi])) !== JSON.stringify(salvati[chi]())) DISEGNA[chi](settings[chi]);
    }
  }

  window.SN_PREF_DISPOSITIVI = {
    init(deps) { ({ $, MSG, righeConCrocetta, flashSaved } = deps); },
    disegna: (settings) => aggiorna(settings, { tutto: true }),
    aggiorna,
  };
})();
