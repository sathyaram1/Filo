// Ora, batteria, rete, Bluetooth e volume come Filo li dice: dalla lettura del sistema ai testi della home e al prompt.
// Logica pura: chi legge il computer è src/main/services/statoSistema.js; un dato che manca resta null e non si inventa.
// Prove: tests/unit/sistema.test.mjs.

(function (global) {
  'use strict';

  // Le voci del computer nella home, l'unico elenco (#2781.1): la griglia, le Preferenze, la pagina e la chat le prendono
  // da qui, nomi a parole compresi. L'ordine è quello in cui prendono posto nella griglia. `dalComputer`: la legge il main.
  // Nome e disegno sono quelli della barra laterale (appDiFilo.js, che nelle pagine si carica prima).
  if (!global.SN_APP_DI_FILO && typeof require === 'function') require('./appDiFilo.js');
  const CATALOGO = Object.freeze([
    { id: 'ora', detto: "l'ora", dalComputer: false, nomi: ['ora', 'orologio', 'data e ora'] },
    { id: 'rete', detto: 'il Wi-Fi', dalComputer: true, nomi: ['rete', 'wifi', 'wi-fi', 'internet', 'connessione'] },
    { id: 'bluetooth', detto: 'il Bluetooth', dalComputer: true, nomi: ['bluetooth'] },
    { id: 'volume', detto: 'il volume', dalComputer: true, nomi: ['volume', 'audio'] },
    { id: 'batteria', detto: 'la batteria', dalComputer: true, nomi: ['batteria'] },
  ].map((v) => Object.freeze({ ...v, ...global.SN_APP_DI_FILO[v.id], nomi: Object.freeze(v.nomi) })));
  const VOCI = Object.freeze(CATALOGO.map((v) => v.id));
  // Un SSID sta in 32 byte; un nome Bluetooth arriva a 248. Oltre, il taglio si vede.
  const NOME_MAX = 64;
  const DISPOSITIVI_MAX = 30;

  const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto',
    'settembre', 'ottobre', 'novembre', 'dicembre'];

  // «al 25%», ma «allo 0%» e «all'8%», «all'11%», «all'80%»: l'articolo si legge col numero detto a voce.
  function alPercento(n) {
    const s = String(n);
    if (s === '0') return 'allo 0%';
    return /^(1|8|11|8\d)$/.test(s) ? `all'${s}%` : `al ${s}%`;
  }

  // Il nome di una rete o di un dispositivo lo sceglie chi la gestisce: niente caratteri invisibili né a capo.
  function pulisciNome(v) {
    if (typeof v !== 'string') return null;
    const s = v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, ' ')
      .replace(/\s+/g, ' ').trim();
    if (!s) return null;
    const lettere = Array.from(s);
    return lettere.length > NOME_MAX ? `${lettere.slice(0, NOME_MAX - 1).join('')}…` : s;
  }

  function normalizzaBatteria(b) {
    if (!b || typeof b !== 'object') return null;
    const n = Number(b.livello);
    if (b.livello === null || b.livello === '' || !Number.isFinite(n)) return null;
    const inCarica = b.inCarica === true;
    return {
      livello: Math.max(0, Math.min(100, Math.round(n))),
      inCarica,
      collegata: inCarica || b.collegata === true,
    };
  }

  function normalizzaRete(r) {
    if (!r || typeof r !== 'object' || typeof r.online !== 'boolean') return null;
    if (!r.online) return { online: false, tipo: null, nome: null };
    const tipo = r.tipo === 'wifi' || r.tipo === 'cavo' ? r.tipo : null;
    return { online: true, tipo, nome: tipo === 'wifi' ? pulisciNome(r.nome) : null };
  }

  // `acceso: null`: c'è un Bluetooth ma il sistema non dice se è acceso («Unknown» di Windows): non è spento.
  function normalizzaBluetooth(b) {
    if (b && typeof b === 'object' && b.acceso === null) return { acceso: null, dispositivi: null };
    if (!b || typeof b !== 'object' || typeof b.acceso !== 'boolean') return null;
    if (!b.acceso) return { acceso: false, dispositivi: [] };
    let lista = b.dispositivi;
    if (typeof lista === 'string') lista = [lista];
    if (!Array.isArray(lista)) return { acceso: true, dispositivi: null };
    const visti = new Set();
    const dispositivi = [];
    for (const d of lista) {
      const nome = pulisciNome(d);
      if (!nome || visti.has(nome)) continue;
      visti.add(nome);
      dispositivi.push(nome);
    }
    return { acceso: true, dispositivi };
  }

  // Oltre 100 c'è l'amplificazione di PipeWire: si dice com'è.
  function normalizzaVolume(v) {
    if (!v || typeof v !== 'object') return null;
    const n = Number(v.livello);
    if (v.livello === null || v.livello === '' || !Number.isFinite(n)) return null;
    return { livello: Math.max(0, Math.min(150, Math.round(n))), muto: v.muto === true };
  }

  // La radio del Wi-Fi, accesa o spenta: è diversa da «collegato» (accesa e fuori portata è offline).
  function normalizzaWifi(w) {
    if (!w || typeof w !== 'object' || typeof w.acceso !== 'boolean') return null;
    return { acceso: w.acceso };
  }

  // Una lettura che arriva da fuori (un lettore di piattaforma, una prova) nella forma che il resto conosce.
  function normalizza(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    return {
      batteria: normalizzaBatteria(r.batteria),
      rete: normalizzaRete(r.rete),
      bluetooth: normalizzaBluetooth(r.bluetooth),
      volume: normalizzaVolume(r.volume),
      wifi: normalizzaWifi(r.wifi),
    };
  }

  const due = (n) => String(n).padStart(2, '0');

  function descriviOra(adesso) {
    const d = adesso instanceof Date ? adesso : new Date(adesso);
    const giorno = `${GIORNI[d.getDay()]} ${d.getDate()} ${MESI[d.getMonth()]}`;
    const ore = `${due(d.getHours())}:${due(d.getMinutes())}`;
    return {
      testo: ore,
      hover: giorno,
      // Sotto l'orologio della griglia (#2781): «dom 29».
      breve: `${GIORNI[d.getDay()].slice(0, 3)} ${d.getDate()}`,
      icona: null,
      dettaglio: [`${giorno.charAt(0).toUpperCase()}${giorno.slice(1)} ${d.getFullYear()}`, `Ore ${ore}`],
      copia: `${giorno} ${d.getFullYear()}, ore ${ore}`,
    };
  }

  function descriviBatteria(b) {
    if (!b) return null;
    const stato = b.inCarica ? 'In carica' : b.collegata ? 'Collegata' : 'A batteria';
    const frase = b.inCarica ? 'in carica'
      : b.collegata ? 'collegata alla corrente, non in carica' : 'non collegata alla corrente';
    return {
      testo: `${b.livello}%`,
      hover: stato,
      // Tre icone per tre stati: staccare il caricatore a batteria piena deve cambiare quello che si vede.
      icona: b.inCarica ? 'batteryCharging' : b.collegata ? 'batteryPlugged' : 'battery',
      livello: b.livello,
      // Per la pila disegnata (src/shared/pila.js), la stessa nella home e nella barra laterale.
      pila: { livello: b.livello, carica: !!b.inCarica, collegata: !!b.collegata },
      dettaglio: [`Batteria ${alPercento(b.livello)}`, `${frase.charAt(0).toUpperCase()}${frase.slice(1)}`],
      copia: `Batteria ${alPercento(b.livello)}, ${frase}`,
    };
  }

  function descriviRete(r, w) {
    // Senza lettura della rete, la radio spenta basta a dirlo: il tasto per riaccenderla deve restare raggiungibile. Lo
    // stesso col Wi-Fi spento dopo la rete letta (un comando): collegati al Wi-Fi non si è più (#1696.1).
    if (!r || (r.online && r.tipo === 'wifi' && w && w.acceso === false)) {
      if (w && w.acceso === false) return { testo: '', hover: 'Wi-Fi spento', icona: 'wifiOff', offline: false, spento: true, wifi: false, dettaglio: ['Wi-Fi spento'], copia: 'Wi-Fi spento' };
      return null;
    }
    if (!r.online) {
      const spento = !!w && w.acceso === false;
      return {
        testo: 'offline',
        hover: spento ? 'Wi-Fi spento' : 'Offline',
        icona: 'wifiOff',
        offline: true,
        wifi: w ? w.acceso : null,
        dettaglio: spento ? ['Offline', 'Il Wi-Fi è spento'] : ['Offline', 'Il computer non è collegato a nessuna rete'],
        copia: spento ? 'Offline: il Wi-Fi è spento' : 'Offline: il computer non è collegato a nessuna rete',
      };
    }
    if (r.tipo === 'wifi') {
      const dove = r.nome ? `Wi-Fi «${r.nome}»` : 'Wi-Fi';
      return {
        testo: r.nome || '',
        hover: 'Wi-Fi',
        icona: 'wifi',
        offline: false,
        wifi: true,
        dettaglio: [`Collegato al ${dove}`],
        copia: `Collegato al ${dove}`,
      };
    }
    const wifi = w ? w.acceso : null;
    const nota = wifi === false ? ['Wi-Fi spento'] : [];
    if (r.tipo === 'cavo') {
      return { testo: '', hover: 'Cavo', icona: 'ethernet', offline: false, wifi, dettaglio: ['Collegato via cavo', ...nota], copia: 'Collegato via cavo' };
    }
    return { testo: '', hover: 'Collegato', icona: 'globe', offline: false, wifi, dettaglio: ['Collegato alla rete', ...nota], copia: 'Collegato alla rete' };
  }

  function descriviVolume(v) {
    if (!v) return null;
    return {
      testo: `${v.livello}%`,
      hover: v.muto ? 'Muto' : 'Volume',
      icona: v.muto ? 'volumeMute' : 'volume',
      livello: v.livello,
      muto: v.muto,
      spento: v.muto,
      dettaglio: v.muto ? [`Volume ${alPercento(v.livello)}`, 'Muto'] : [`Volume ${alPercento(v.livello)}`],
      copia: v.muto ? `Volume ${alPercento(v.livello)}, muto` : `Volume ${alPercento(v.livello)}`,
    };
  }

  // `vecchio`: l'ultima lettura ha più di due giri e il lettore la sta rifacendo; né acceso né spento finché non arriva.
  function descriviBluetooth(b, vecchio = false) {
    if (!b) return null;
    if (vecchio || b.acceso === null) {
      const riga = vecchio ? 'Leggo lo stato del Bluetooth…' : 'Il sistema non dice se il Bluetooth è acceso';
      return { testo: '', hover: vecchio ? 'Bluetooth: leggo lo stato' : 'Bluetooth', breve: 'Bluetooth', icona: 'bluetooth', spento: false, ignoto: true, leggendo: vecchio, dettaglio: [riga], copia: riga };
    }
    if (!b.acceso) {
      return { testo: '', hover: 'Bluetooth spento', breve: 'Spento', icona: 'bluetoothOff', spento: true, dettaglio: ['Bluetooth spento'], copia: 'Bluetooth spento' };
    }
    const lista = b.dispositivi;
    let righe;
    let copia;
    if (lista === null) {
      righe = ['Bluetooth acceso'];
      copia = 'Bluetooth acceso';
    } else if (!lista.length) {
      righe = ['Bluetooth acceso', 'Nessun dispositivo collegato'];
      copia = 'Bluetooth acceso, nessun dispositivo collegato';
    } else {
      righe = ['Bluetooth acceso', `Collegati: ${lista.join(', ')}`];
      copia = `Bluetooth acceso, collegati: ${lista.join(', ')}`;
    }
    return {
      testo: lista && lista.length ? String(lista.length) : '',
      hover: 'Bluetooth acceso',
      breve: lista && lista.length ? `${lista.length} ${lista.length === 1 ? 'collegato' : 'collegati'}` : 'Acceso',
      icona: 'bluetooth',
      spento: false,
      dettaglio: righe,
      copia,
    };
  }

  // Le radio che il main dà come lette più di due giri fa (`stato.vecchio`, statoSistema.js): non si dicono accese né spente.
  const vecchie = (stato) => (stato && Array.isArray(stato.vecchio) ? stato.vecchio : []);

  // Le voci della home: null dove il dato manca, e la voce non compare.
  function descrivi(stato, adesso = new Date()) {
    const s = normalizza(stato);
    const v = vecchie(stato);
    return {
      ora: descriviOra(adesso),
      batteria: descriviBatteria(s.batteria),
      rete: descriviRete(s.rete, v.includes('wifi') ? null : s.wifi),
      bluetooth: descriviBluetooth(s.bluetooth, v.includes('bluetooth')),
      volume: descriviVolume(s.volume),
    };
  }

  // Le righe del prompt: `righe` sono parole di Filo, `nomi` li sceglie chi gestisce la rete o il dispositivo e
  // vanno recintati da chi compone il prompt. `solo`: la sola 'batteria', 'rete' o 'bluetooth', così una domanda sulla
  // batteria non fa entrare nomi scelti da altri.
  function righePrompt(stato, { solo = '' } = {}) {
    const s = normalizza(stato);
    const righe = [];
    const nomi = [];
    const con = (voce) => !solo || solo === voce;
    if (con('batteria')) righe.push(rigaBatteria(s.batteria));
    // #2407 — quanto dura, stimato dal main: «quanto mi dura?» si risponde da qui, senza un'azione.
    if (s.batteria && con('batteria') && typeof stato.batteriaDurata === 'string' && stato.batteriaDurata) righe.push(`Durata: ${stato.batteriaDurata}.`);
    if (con('rete')) righeRete(s, righe, nomi);
    if (con('bluetooth')) righeBluetooth(s.bluetooth, righe, nomi);
    if (s.wifi && con('rete')) righe.push(`Wi-Fi: ${s.wifi.acceso ? 'acceso' : 'spento'}.`);
    if (!solo) righe.push(s.volume ? `Volume: ${s.volume.livello}%${s.volume.muto ? ', in muto' : ''}.` : 'Volume: il sistema non lo dice.');
    return { righe, nomi };
  }

  function rigaBatteria(b) {
    if (!b) return 'Batteria: nessuna (computer fisso, o il sistema non la dice).';
    if (b.inCarica) return `Batteria: ${b.livello}%, in carica.`;
    if (b.collegata) return `Batteria: ${b.livello}%, collegata alla corrente (non in carica).`;
    return `Batteria: ${b.livello}%, non collegata alla corrente.`;
  }

  function righeRete({ rete: r }, righe, nomi) {
    if (!r) righe.push('Rete: il sistema non lo dice.');
    else if (!r.online) righe.push('Rete: OFFLINE, il computer non è collegato a nessuna rete.');
    else if (r.tipo === 'wifi') {
      righe.push(`Rete: collegato via Wi-Fi${r.nome ? ' (nome della rete qui sotto)' : ''}.`);
      if (r.nome) nomi.push(`Rete Wi-Fi: ${r.nome}`);
    } else if (r.tipo === 'cavo') righe.push('Rete: collegato via cavo.');
    else righe.push('Rete: collegato.');
  }

  function righeBluetooth(bt, righe, nomi) {
    if (!bt) righe.push('Bluetooth: nessun adattatore (o il sistema non lo dice).');
    else if (bt.acceso === null) righe.push('Bluetooth: c\'è, ma il sistema non dice se è acceso.');
    else if (!bt.acceso) righe.push('Bluetooth: spento.');
    else if (bt.dispositivi === null) righe.push('Bluetooth: acceso (quali dispositivi sono collegati il sistema non lo dice).');
    else if (!bt.dispositivi.length) righe.push('Bluetooth: acceso, nessun dispositivo collegato.');
    else {
      const n = bt.dispositivi.length;
      righe.push(`Bluetooth: acceso, ${n === 1 ? '1 dispositivo collegato' : `${n} dispositivi collegati`} (nomi qui sotto).`);
      const elenco = bt.dispositivi.slice(0, DISPOSITIVI_MAX).join(', ');
      const resto = n > DISPOSITIVI_MAX ? ` e altri ${n - DISPOSITIVI_MAX}` : '';
      nomi.push(`Dispositivi Bluetooth collegati: ${elenco}${resto}`);
    }
  }

  // Le voci che l'utente tiene nella home (Preferenze, chat, tasto destro): senza scelta, tutte.
  function vociVisibili(settings) {
    const scelte = (settings && settings.homeSistema) || {};
    const out = {};
    for (const v of VOCI) out[v] = scelte[v] !== false;
    return out;
  }

  // I nomi che un esito di VOLUME, BLUETOOTH, WIFI o LEGGI_COMPUTER fa leggere al modello senza che li abbia chiesti
  // (l'elenco, i candidati di un nome ambiguo, i dispositivi nuovi e le reti nuove in vista, chi suona di #2406, chi è
  // collegato): una regola per le uscite e per l'autonomia (#2305). Il nome di un collegamento è quello chiesto.
  function nomiLetti(out) {
    const o = out && typeof out === 'object' ? out : {};
    const di = (l) => (Array.isArray(l) ? l.map((x) => x && (x.alModello || x.nome)) : []);
    const nudi = (l) => (Array.isArray(l) ? l : []);
    const audio = o.audio || {};
    const consuma = o.consumi && Array.isArray(o.consumi.righe) ? o.consumi.righe.filter((x) => x && (x.tipo === 'programma' || x.tipo === 'scheda')) : [];
    return [...di(o.elenco), ...di(o.nuovi), ...di(o.nuove), ...di(audio.uscite), ...di(audio.ingressi), ...di(audio.programmi), ...di(consuma),
      ...nudi(o.candidati), ...nudi(o.trovati), ...nudi(o.nomi)]
      .filter((n) => typeof n === 'string' && n.trim());
  }

  // Fra i nomi letti ce n'è uno in vista e mai usato: lo sceglie chiunque sia vicino. Da dove vengono i candidati lo
  // segna il main (`candidatiNuovi`), perché lì arrivano come soli nomi (#3782). `nuova` e `nuovo`: l'esito parla proprio
  // di una rete o di un dispositivo mai usati prima di questo comando.
  function nomiDiSconosciuti(out) {
    const o = out && typeof out === 'object' ? out : {};
    return o.nuova === true || o.nuovo === true || nomiLetti({ nuove: o.nuove, nuovi: o.nuovi, candidati: o.candidatiNuovi === true ? o.candidati : null }).length > 0;
  }

  // #3234 — la lettura di un elenco, a parole: la stessa frase nella ricevuta della conferma, nel diario e per il modello.
  const FRASI_LETTO =Object.freeze({
    wifi: 'Lette le reti Wi-Fi conosciute e quelle in vista',
    bluetooth: 'Letti i dispositivi Bluetooth abbinati',
    cerca: 'Cercati i dispositivi Bluetooth nuovi',
  });

  // Le scelte dell'utente sui dispositivi e sulle reti, dal valore salvato: `bluetoothPreferiti` (indirizzi), e
  // `bluetoothNomi` o `wifiNomi` (indirizzo o rete → nome dato). Chi le usa, main o pagine, le legge da qui (#2395.1).
  function preferitiBluetooth(v) {
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : [];
  }
  function nomiDati(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter(([k, n]) => k && typeof n === 'string' && n.trim()));
  }

  // Il codice di abbinamento Bluetooth (#2396.1): quali richieste del dispositivo si mostrano nella home (confermare,
  // scrivere, mostrare) e che forma ha un codice scritto. Lo stesso per chi parla col sistema e per chi lo chiede.
  const CODICE_BT = Object.freeze({ CONFERMA: 'ConfirmPinMatch', SCRIVI: 'ProvidePin', MOSTRA: 'DisplayPin', MAX: 16 });
  const codiceDaMostrare = (tipo) => [CODICE_BT.CONFERMA, CODICE_BT.SCRIVI, CODICE_BT.MOSTRA].includes(tipo);
  // → il codice ripulito, o null se non può essere un codice.
  function codiceScritto(v) {
    const pin = String(v == null ? '' : v).trim();
    return pin.length <= CODICE_BT.MAX && /^[0-9A-Za-z]+$/.test(pin) ? pin : null;
  }

  // Da dove vengono quei nomi, come lo dicono le uscite; null per un'azione che non è del computer.
  const FONTI_NOMI = Object.freeze({
    VOLUME: 'dai nomi di chi suona e delle uscite audio', BLUETOOTH: 'dai nomi di reti e dispositivi', WIFI: 'dai nomi di reti e dispositivi',
    BATTERIA: 'dai nomi di programmi e schede',
    LEGGI_COMPUTER: 'dai nomi di reti e dispositivi',
  });
  const fonteNomi = (tipo) => FONTI_NOMI[String(tipo || '').toUpperCase()] || null;

  global.SN_SISTEMA = {
    CATALOGO, VOCI, NOME_MAX, normalizza, descrivi, righePrompt, vociVisibili, pulisciNome, alPercento, nomiLetti, nomiDiSconosciuti, fonteNomi,
    FRASI_LETTO, preferitiBluetooth, nomiDati, CODICE_BT, codiceDaMostrare, codiceScritto,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
