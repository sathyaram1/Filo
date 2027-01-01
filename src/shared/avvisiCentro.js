// Gli avvisi al centro dello schermo (#4306): quando una lettura del computer diventa una notizia, con che peso, in che
// ordine. Solo regole: la finestra è src/main/avvisoCentro.js, le letture src/main/services/avvisiCentro.js. Quando si usa:
// filo_design.txt § AVVISI AL CENTRO. Prove: tests/unit/avvisiCentro.test.mjs.

(function (global) {
  'use strict';
  if (global.SN_AVVISI_CENTRO) return;
  if (!global.SN_CONST && typeof require === 'function') require('./constants.js');

  // Quanto è pieno il simbolo secondo la carica: i punti approvati, in linea retta fra l'uno e l'altro.
  const CURVA = [[40, 40], [30, 50], [20, 60], [15, 70], [10, 85], [5, 100]];
  const OP_NOTIZIA = 70;
  const OP_CADUTA = 85;
  const SUONI = [10, 6];
  const SOGLIE_DISPOSITIVO = [40, 20, 10];
  const AMBRA = 20;
  const ROSSO = 10;
  // Di quanto la carica deve risalire perché una soglia torni a valere: meno, e una lettura che balla la ripeterebbe.
  const RIARMO = 3;
  const RIARMO_DISPOSITIVO = 10;
  const CADUTA_MS = 5000;
  // Il nome della rete arriva dopo la connessione: oltre questo tempo «tornata» esce senza.
  const NOME_RETE_MS = 7000;
  const CAMBIO_MS = 2400;
  const SOGLIE_MAX = 20;

  // `avvisiCentro` nelle impostazioni. `avvisoWindows`: resta anche quello di Windows al 10%. `soglie`, più ogni punto da
  // `ogniUno` in giù (0 = nessuno). `opacita`, `grandezza` e `suonoVolume` in percento di quelle di serie, `altezza` in
  // percento dello schermo dall'alto. `avvisiCentroZittiti`, accanto: i dispositivi che tacciono, indirizzo → nome.
  const LIMITI = {
    ogniUno: [0, 20], opacita: [50, 200], comparsaMs: [0, 1000], restaMs: [0, 10000], restaTestoMs: [0, 10000],
    svanisceMs: [200, 10000], altezza: [10, 90], grandezza: [40, 200], suonoVolume: [10, 300],
  };
  const SINO = ['batteria', 'dispositivi', 'rete', 'download', 'avvisoWindows', 'suono'];

  const partenza = () => global.SN_CONST.DEFAULT_SETTINGS.avvisiCentro;
  const numero = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  function soglieValide(v) {
    if (!Array.isArray(v)) return null;
    return [...new Set(v.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 99))].sort((a, b) => b - a).slice(0, SOGLIE_MAX);
  }
  function normalizza(v) {
    const d = partenza();
    const c = v && typeof v === 'object' ? v : {};
    const out = {};
    for (const k of SINO) out[k] = typeof c[k] === 'boolean' ? c[k] : d[k];
    for (const [k, [min, max]] of Object.entries(LIMITI)) {
      const n = numero(c[k]);
      out[k] = n === null ? d[k] : Math.min(max, Math.max(min, n));
    }
    out.soglie = soglieValide(c.soglie) || d.soglie;
    return out;
  }

  // Le soglie scelte più ogni punto da `ogniUno` in giù.
  function soglieDi(cfg) {
    const s = new Set(cfg.soglie);
    for (let n = cfg.ogniUno; n >= 1; n--) s.add(n);
    return [...s].sort((a, b) => b - a);
  }
  // Filo copre il momento in cui avviserebbe Windows? Solo allora quello di Windows può tacere.
  const copreWindows = (cfg) => cfg.batteria && soglieDi(cfg).some((t) => t <= 10 && t >= 6);

  function opacitaDi(livello) {
    if (livello >= CURVA[0][0]) return CURVA[0][1];
    for (let i = 1; i < CURVA.length; i++) {
      const [a, oa] = CURVA[i - 1];
      const [b, ob] = CURVA[i];
      if (livello >= b) return oa + ((a - livello) / (a - b)) * (ob - oa);
    }
    return 100;
  }
  const tonoDi = (livello) => (livello <= ROSSO ? 'rosso' : livello <= AMBRA ? 'ambra' : '');

  // ── Le soglie, una volta per scarica ──
  // `base` è la più bassa già detta: quelle sopra lo sono per forza.
  const passata = (soglie, livello) => soglie.filter((t) => t >= livello).pop() ?? null;
  function riarma(base, soglie, livello, margine) {
    if (livello < base + margine) return base;
    return soglie.filter((t) => t >= base && t > livello - margine).pop() ?? Infinity;
  }

  const nuovaBatteria = () => ({ livello: null, collegata: null, base: Infinity, suono: Infinity });
  // `ritorno`: il PC si è svegliato o lo schermo si è sbloccato. Come all'avvio, una carica bassa si dice una volta.
  function passoBatteria(st, lettura, cfg, { ritorno = false } = {}) {
    const livello = numero(lettura && lettura.livello);
    if (livello === null) return null;
    const n = Math.min(100, Math.max(0, Math.round(livello)));
    const collegata = lettura.collegata === true;
    const prima = st.livello === null;
    const attaccata = !prima && collegata && !st.collegata;
    const staccata = !prima && !collegata && st.collegata;
    const soglie = soglieDi(cfg);
    const margine = staccata ? 1 : RIARMO;
    st.base = riarma(st.base, soglie, n, margine);
    st.suono = riarma(st.suono, SUONI, n, margine);
    st.livello = n;
    st.collegata = collegata;
    const t = passata(soglie, n);
    const scatta = t !== null && t < st.base;
    if (scatta) st.base = t;
    const bassa = (prima || ritorno) && !collegata && n <= AMBRA;
    const fischio = passata(SUONI, n);
    const nuovoFischio = fischio !== null && fischio < st.suono;
    if (prima && nuovoFischio) st.suono = fischio;
    if (!cfg.batteria) return null;
    const notizia = (tipo, op, o) => ({ chiave: 'batteria', tipo, livello: n, collegata, carica: false, tono: tonoDi(n), op, suona: false, ...o });
    if (attaccata) return notizia('attaccata', OP_NOTIZIA, { carica: true, tono: 'carica' });
    if (!staccata && !bassa && (!scatta || prima)) return null;
    // La soglia saltata dà il suo aspetto al livello vero: da 16 a 12 esce «12», pieno come il 15.
    const op = scatta && !prima ? opacitaDi(t) : opacitaDi(n);
    const suona = cfg.suono && !prima && (nuovoFischio || (staccata && n <= ROSSO));
    if (nuovoFischio) st.suono = fischio;
    if (staccata) return notizia('staccata', Math.max(OP_NOTIZIA, op), { suona });
    return notizia(scatta && !prima ? 'soglia' : 'bassa', op, { suona, soglia: t ?? n });
  }

  // ── La rete ──
  const nuovaRete = () => ({ base: null, giuDa: null, mostrata: false, voluta: false, suDa: null });
  // `l`: { online, tipo, nome, mostrato, wifiSpento }. `zitto`: il PC si è appena svegliato, la rete di adesso è la base.
  function passoRete(st, l, ora, cfg, { zitto = false } = {}) {
    if (!l || typeof l.online !== 'boolean') return null;
    if (!l.online) {
      st.suDa = null;
      if (zitto || !st.base) { st.giuDa = null; if (zitto) st.base = null; return null; }
      if (l.wifiSpento && st.base.tipo === 'wifi') st.voluta = true;
      if (st.giuDa === null) st.giuDa = ora;
      if (st.mostrata || st.voluta || ora - st.giuDa < CADUTA_MS) return null;
      st.mostrata = true;
      return cfg.rete ? { chiave: 'rete', tipo: 'caduta', op: OP_CADUTA } : null;
    }
    const nuova = { tipo: l.tipo || null, nome: l.tipo === 'cavo' ? 'Cavo' : l.nome || null, mostrato: l.tipo === 'cavo' ? 'Cavo' : l.mostrato || l.nome || null };
    if (st.suDa === null) st.suDa = ora;
    const era = st.base;
    if (!nuova.nome && st.mostrata && !zitto && ora - st.suDa < NOME_RETE_MS) return null;
    const tornata = st.mostrata;
    st.giuDa = null; st.mostrata = false; st.voluta = false;
    // Un nome che stavolta il sistema non ha detto non cancella quello che si sapeva.
    st.base = !nuova.nome && era && era.tipo === nuova.tipo ? era : nuova;
    if (zitto || !cfg.rete) return null;
    if (tornata) return { chiave: 'rete', tipo: 'tornata', testo: nuova.mostrato || '', op: OP_NOTIZIA };
    if (era && era.nome && nuova.nome && era.nome !== nuova.nome) {
      return { chiave: 'rete', tipo: 'cambiata', testo: era.mostrato, poi: nuova.mostrato, op: OP_NOTIZIA };
    }
    return null;
  }

  // ── I dispositivi ──
  const nuoviDispositivi = () => ({ visti: null, cariche: new Map(), arrivati: new Set() });
  // `elenco`: i collegati adesso, { id, nome, icona }. La prima lettura, e quelle `zitte` dopo un risveglio, fanno da base.
  function passoDispositivi(st, elenco, cfg, { zitto = false, radioSpenta = false, zittiti = {} } = {}) {
    const adesso = new Map((elenco || []).filter((d) => d && d.id).map((d) => [d.id, d]));
    const prima = st.visti;
    st.visti = adesso;
    if (!prima || zitto) return [];
    const nuovi = [...adesso.values()].filter((d) => !prima.has(d.id));
    const via = [...prima.values()].filter((d) => !adesso.has(d.id));
    for (const d of nuovi) st.arrivati.add(d.id);
    for (const d of via) st.arrivati.delete(d.id);
    if (!cfg.dispositivi) return [];
    const voce = (d, tipo) => ({ chiave: `disp:${d.id}`, tipo, id: d.id, nome: d.nome || '', icona: d.icona || 'altro', op: OP_NOTIZIA });
    const sente = (d) => !zittiti[d.id];
    if (radioSpenta && via.length > 1) return via.some(sente) ? [{ chiave: 'disp:radio', tipo: 'radio', op: OP_NOTIZIA }] : [];
    return [
      ...via.filter(sente).map((d) => voce(d, 'staccato')),
      ...nuovi.filter(sente).map((d) => ({ ...voce(d, 'collegato'), testo: d.nome || '' })),
    ];
  }
  // La carica letta di un collegato. `collegato`: la sua notizia di arrivo, che porta la carica invece di farne una seconda.
  function passoCarica(st, d, livello, cfg, { zittiti = {}, collegato = null } = {}) {
    const n = numero(livello);
    if (!d || n === null || n < 0 || n > 100) return collegato;
    const c = st.cariche.get(d.id);
    const base = riarma(c ? c.base : Infinity, SOGLIE_DISPOSITIVO, n, RIARMO_DISPOSITIVO);
    const t = passata(SOGLIE_DISPOSITIVO, n);
    st.cariche.set(d.id, { base: t === null ? base : Math.min(base, t), livello: n });
    if (collegato) return { ...collegato, nota: `${n}%`, carica: n, tono: tonoDi(n), op: n <= AMBRA ? Math.max(OP_NOTIZIA, opacitaDi(t)) : OP_NOTIZIA };
    const scatta = t !== null && t < base && (c || (n <= AMBRA && st.arrivati.has(d.id)));
    if (!scatta || !cfg.dispositivi || zittiti[d.id]) return null;
    return { chiave: `disp:${d.id}`, tipo: 'carica', id: d.id, nome: d.nome || '', icona: d.icona || 'altro', testo: `${n}%`, carica: n, tono: tonoDi(n), op: opacitaDi(t) };
  }

  // ── La coda ──
  // Una notizia che smentisce quella ancora in attesa la cancella: staccato e ricollegato durante un film non esce.
  const SMENTISCE = { staccato: 'collegato', collegato: 'staccato', tornata: 'caduta' };
  function accoda(coda, v) {
    const vecchia = coda.find((x) => x.chiave === v.chiave);
    const resto = coda.filter((x) => x.chiave !== v.chiave);
    return vecchia && SMENTISCE[v.tipo] === vecchia.tipo ? resto : [...resto, v];
  }
  const passaSempre = (v) => v.chiave === 'batteria' || v.chiave === 'rete';
  function prossima(coda, { intero = false } = {}) {
    const ok = coda.filter((v) => !intero || passaSempre(v));
    return ok.find((v) => v.chiave === 'batteria') || ok[0] || null;
  }
  // Prima di uscire la notizia si guarda com'è adesso: null se non è più vera.
  function ricontrolla(v, { batteria = null } = {}) {
    if (v.chiave !== 'batteria' || v.esempio || !batteria || batteria.livello === null) return v;
    if (batteria.collegata !== v.collegata) return null;
    if ((v.tipo === 'soglia' || v.tipo === 'bassa') && batteria.livello >= v.soglia + RIARMO) return null;
    return { ...v, livello: batteria.livello, tono: v.carica ? v.tono : tonoDi(batteria.livello) };
  }

  // Cosa disegna la finestra: opacità di corpo e numero, tempi, posto.
  function perLaFinestra(v, cfg, { riduciMovimento = false } = {}) {
    const op = Math.min(100, Math.max(5, v.op * cfg.opacita / 100)) / 100;
    const pieno = Math.min(1, op + 0.35);
    const notizia = v.chiave !== 'batteria';
    const cambio = v.tipo === 'cambiata' && !riduciMovimento;
    return {
      tipo: v.tipo, batteria: !notizia, livello: v.livello ?? null, conFulmine: !!v.carica && !notizia, tono: v.tono || '',
      icona: v.icona || '', testo: riduciMovimento && v.poi ? v.poi : v.testo || '', poi: cambio ? v.poi || '' : '', nota: v.nota || '', carica: notizia && v.carica ? v.carica : 0,
      pieno, corpo: op / pieno, suona: v.suona ? cfg.suonoVolume / 100 : 0, grandezza: cfg.grandezza / 100,
      comparsaMs: cfg.comparsaMs, svanisceMs: cfg.svanisceMs, restaMs: (v.testo ? cfg.restaTestoMs : cfg.restaMs) + (cambio ? CAMBIO_MS : 0),
    };
  }

  // Cosa ha detto un avviso, in una riga: per chi chiede in chat «cos'era quell'avviso?».
  function descrivi(v) {
    const chi = v.nome || v.testo || 'un dispositivo';
    switch (v.tipo) {
      case 'soglia': case 'bassa': return `batteria del computer al ${v.livello}%`;
      case 'staccata': return `caricatore staccato, batteria al ${v.livello}%`;
      case 'attaccata': return `caricatore attaccato, batteria al ${v.livello}%`;
      case 'caduta': return 'la rete è caduta';
      case 'tornata': return v.testo ? `la rete è tornata: ${v.testo}` : 'la rete è tornata';
      case 'cambiata': return `la rete è cambiata da ${v.testo} a ${v.poi}`;
      case 'collegato': return `dispositivo collegato: ${chi}${v.nota ? `, carica ${v.nota}` : ''}`;
      case 'staccato': return `dispositivo scollegato: ${chi}`;
      case 'carica': return `carica di ${chi} al ${v.carica}%`;
      case 'radio': return 'il Bluetooth si è spento';
      case 'download': return v.quanti > 1 ? `${v.quanti} file scaricati` : `download finito: ${v.testo}`;
      default: return '';
    }
  }

  // Di chi è il nome che quella riga porta (le chiavi di `fonteDeiNomi`, filoTrattoVivo.js); '' se è tutta di Filo.
  function nomiDi(v) {
    if (v.tipo === 'download') return v.quanti > 1 ? '' : 'scaricati';
    if (v.tipo === 'tornata' || v.tipo === 'cambiata') return 'wifi';
    return ['collegato', 'staccato', 'carica'].includes(v.tipo) ? 'bluetooth' : '';
  }

  // I simboli di prova di ogni voce: l'interruttore acceso e i cursori delle avanzate li mostrano dal vero.
  const ESEMPI = {
    batteria: { chiave: 'batteria', tipo: 'soglia', livello: 20, soglia: 20, tono: 'ambra', op: 60 },
    dispositivi: { chiave: 'disp:esempio', tipo: 'collegato', icona: 'cuffie', testo: 'Cuffie', nota: '80%', carica: 80, op: OP_NOTIZIA },
    rete: { chiave: 'rete', tipo: 'tornata', testo: 'Casa', op: OP_NOTIZIA },
    download: { chiave: 'download', tipo: 'download', testo: 'Documento.pdf', op: OP_NOTIZIA },
  };
  const esempio = (voce, o = {}) => (Object.prototype.hasOwnProperty.call(ESEMPI, voce) ? { ...ESEMPI[voce], esempio: true, suona: voce === 'batteria' && o.suona === true } : null);

  global.SN_AVVISI_CENTRO = {
    LIMITI, CADUTA_MS, OP_NOTIZIA, normalizza, soglieValide, soglieDi, copreWindows, opacitaDi, tonoDi,
    nuovaBatteria, passoBatteria, nuovaRete, passoRete, nuoviDispositivi, passoDispositivi, passoCarica,
    accoda, prossima, ricontrolla, passaSempre, perLaFinestra, descrivi, nomiDi, esempio,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
