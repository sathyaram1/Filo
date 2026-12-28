// I conti dell'app Batteria della home (#2407): la storia dei livelli, quanto dura, la curva, chi consuma e in che parte.
// Logica pura: chi misura è src/main/services/batteria.js. Un dato che manca resta null e non si inventa.
// Prove: tests/unit/batteria.test.mjs.

(function (global) {
  'use strict';

  const MINUTO = 60 * 1000;
  const ORA = 60 * MINUTO;
  const LIMITI = Object.freeze({
    STORIA_MS: 48 * ORA,
    // A home chiusa Filo legge ogni dieci minuti: più di così fra due letture vuol dire computer spento o addormentato.
    VUOTO_MS: 25 * MINUTO,
    BATTITO_MS: 5 * MINUTO,
    // «Se continui così»: abbastanza per non saltare a ogni punto perso, non tanto da ricordare quello che facevi prima.
    FINESTRA_MS: 45 * MINUTO,
    MINIMO_MS: 8 * MINUTO,
    // Con un punto solo di differenza la velocità può essere sbagliata del doppio: serve più tempo.
    MINIMO_UN_PUNTO_MS: 20 * MINUTO,
    CURVA_MS: 8 * ORA,
    CURVA_MIN_MS: ORA,
    DURATA_MAX_MIN: 48 * 60,
    RIGHE: 6,
    RIGA_MIN: 2,
  });
  const MODALITA = Object.freeze([
    { id: 'risparmio', titolo: 'Risparmio' },
    { id: 'bilanciata', titolo: 'Bilanciata' },
    { id: 'prestazioni', titolo: 'Prestazioni' },
  ].map(Object.freeze));

  // ── La storia: punti [quando, livello, stato], stato 'b' a batteria, 'c' in carica, 'p' collegata e ferma ──

  const statoDi = (b) => (b.inCarica ? 'c' : b.collegata ? 'p' : 'b');

  function storiaValida(v) {
    return (Array.isArray(v) ? v : []).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])
      && p[1] >= 0 && p[1] <= 100 && ['b', 'c', 'p'].includes(p[2]));
  }

  // Torna la stessa lista se la lettura non dice niente di nuovo: chi salva guarda quello.
  function aggiungi(storia, b, quando) {
    if (!b || !Number.isFinite(b.livello)) return storia;
    let s = storia;
    // L'orologio tornato indietro lascerebbe punti nel futuro, e la velocità verrebbe al contrario.
    if (s.length && s[s.length - 1][0] > quando) s = s.filter((p) => p[0] <= quando);
    const stato = statoDi(b);
    const u = s[s.length - 1];
    if (u && u[1] === b.livello && u[2] === stato && quando - u[0] < LIMITI.VUOTO_MS) {
      if (quando - u[0] < LIMITI.BATTITO_MS) return s;
      const p = s[s.length - 2];
      const base = p && p[1] === u[1] && p[2] === u[2] && u[0] - p[0] < LIMITI.VUOTO_MS && quando - p[0] < LIMITI.VUOTO_MS ? s.slice(0, -1) : s.slice();
      base.push([quando, b.livello, stato]);
      return base;
    }
    return [...s.filter((p) => quando - p[0] <= LIMITI.STORIA_MS), [quando, b.livello, stato]];
  }

  // I tratti senza interruzioni nello stesso stato, dal più vecchio.
  function tratti(storia) {
    const out = [];
    for (const p of storia) {
      const t = out[out.length - 1];
      const u = t && t.punti[t.punti.length - 1];
      if (t && t.stato === p[2] && p[0] - u[0] < LIMITI.VUOTO_MS) t.punti.push(p);
      else out.push({ stato: p[2], punti: [p] });
    }
    return out;
  }

  // Punti l'ora (positivi) dai campioni al minuto del tratto, con una retta ai minimi quadrati: la percentuale arriva a
  // gradini interi, e fra primo e ultimo punto un gradino in più o in meno sposterebbe tutto.
  function velocitaDi(punti, da, a) {
    const inizio = Math.max(da, punti[0][0]);
    if (!(a > inizio)) return null;
    let i = 0;
    let n = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let sxy = 0;
    let primo = null;
    let ultimo = null;
    for (let t = inizio; t <= a; t += MINUTO) {
      while (i + 1 < punti.length && punti[i + 1][0] <= t) i += 1;
      const y = punti[i][1];
      const x = (t - inizio) / ORA;
      if (primo === null) primo = y;
      ultimo = y;
      n += 1; sx += x; sy += y; sxx += x * x; sxy += x * y;
    }
    const den = n * sxx - sx * sx;
    if (n < 3 || !(den > 0)) return null;
    return { velocita: (n * sxy - sx * sy) / den, salto: Math.abs(ultimo - primo), tempo: a - inizio };
  }

  const basta = (v) => !!v && ((v.salto >= 2 && v.tempo >= LIMITI.MINIMO_MS) || (v.salto >= 1 && v.tempo >= LIMITI.MINIMO_UN_PUNTO_MS));

  // Quanto si scarica (o si carica) di solito, dai tratti di prima: vale finché di adesso non se ne sa abbastanza.
  function velocitaSolita(storia, stato, finoA) {
    let punti = 0;
    let ore = 0;
    for (const t of tratti(storia)) {
      const a = t.punti[t.punti.length - 1];
      if (t.stato !== stato || a[0] > finoA) continue;
      const v = velocitaDi(t.punti, t.punti[0][0], a[0]);
      if (!basta(v) || v.tempo < LIMITI.MINIMO_UN_PUNTO_MS) continue;
      punti += v.velocita * (v.tempo / ORA);
      ore += v.tempo / ORA;
    }
    return ore > 0 ? punti / ore : null;
  }

  // Quanto dura, o fra quanto è piena. `base`: 'adesso' misurato, 'solito' dalle volte prima, null se non si sa ancora.
  function durata(storia, adesso) {
    const lista = storiaValida(storia).filter((p) => p[0] <= adesso);
    const u = lista[lista.length - 1];
    if (!u || adesso - u[0] >= LIMITI.VUOTO_MS) return null;
    const livello = u[1];
    const ignota = (tipo) => ({ tipo, livello, minuti: null, fine: null, velocita: null, base: null });
    if (u[2] !== 'b' && livello >= 100) return ignota('piena');
    if (u[2] === 'p') return ignota('ferma');
    const tipo = u[2] === 'b' ? 'scarica' : 'carica';
    const tt = tratti(lista);
    const t = tt[tt.length - 1];
    const v = velocitaDi(t.punti, adesso - LIMITI.FINESTRA_MS, adesso);
    const verso = tipo === 'scarica' ? -1 : 1;
    let velocita = basta(v) && v.velocita * verso > 0 ? v.velocita * verso : null;
    let base = velocita ? 'adesso' : null;
    if (!velocita) {
      const s = velocitaSolita(lista, u[2], t.punti[0][0] - 1);
      if (s !== null && s * verso > 0) { velocita = s * verso; base = 'solito'; }
    }
    if (!velocita) return ignota(tipo);
    // Oltre l'80% una batteria al litio si carica a circa metà velocità; chi misura già da lì la metà ce l'ha dentro.
    const ore = tipo === 'scarica' ? livello / velocita
      : livello >= 80 ? (100 - livello) / velocita : (80 - livello) / velocita + 20 / (velocita / 2);
    const minuti = Math.round(ore * 60);
    if (!(minuti > 0) || minuti > LIMITI.DURATA_MAX_MIN) return ignota(tipo);
    return { tipo, livello, minuti, fine: adesso + minuti * MINUTO, velocita, base };
  }

  const due = (n) => String(n).padStart(2, '0');
  // L'ora si arrotonda ai cinque minuti: una stima al minuto prometterebbe una precisione che non ha, e ballerebbe.
  function oraDi(quando, adesso) {
    const d = new Date(Math.round(quando / (5 * MINUTO)) * 5 * MINUTO);
    const giorno = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const giorni = Math.round((giorno(d) - giorno(new Date(adesso))) / (24 * ORA));
    const alle = `alle ${due(d.getHours())}:${due(d.getMinutes())}`;
    return { alle, quando: giorni <= 0 ? '' : giorni === 1 ? 'domani' : 'dopodomani' };
  }

  // `breve`: le ore senza i minuti, dove il posto è di poche parole.
  function durataAParole(minuti, { breve = false } = {}) {
    if (!Number.isFinite(minuti)) return '–';
    const m = minuti < 60 ? Math.max(1, Math.round(minuti)) : Math.round(minuti / 5) * 5;
    const h = Math.floor(m / 60);
    const r = breve && h ? 0 : m % 60;
    const ore = h ? (h === 1 ? "un'ora" : `${h} ore`) : '';
    const min = r ? (r === 1 ? 'un minuto' : `${r} minuti`) : '';
    return ore && min ? `${ore} e ${min}` : ore || min;
  }

  function fraseDurata(d, adesso) {
    if (!d) return null;
    if (d.tipo === 'piena') return 'Piena';
    if (d.tipo === 'ferma') return 'Collegata alla corrente, non in carica';
    if (!d.minuti) return d.tipo === 'carica' ? 'In carica: fra qualche minuto so quando è piena' : 'Fra qualche minuto so quanto dura';
    const o = oraDi(d.fine, adesso);
    if (d.tipo === 'carica') return `Piena ${o.quando ? `${o.quando} ` : ''}${o.alle}`;
    const fino = o.quando ? `Fino a ${o.quando} ${o.alle}` : `Fino ${o.alle}`;
    return `${fino}, ${d.base === 'solito' ? 'se la usi come al solito' : 'se continui così'}`;
  }

  // ── La curva: i tratti da disegnare e i vuoti in cui il computer dormiva ──

  function curva(storia, adesso) {
    const lista = storiaValida(storia).filter((p) => p[0] <= adesso);
    if (!lista.length) return null;
    const da = Math.min(adesso - LIMITI.CURVA_MIN_MS, Math.max(adesso - LIMITI.CURVA_MS, lista[0][0]));
    const out = [];
    const vuoti = [];
    let u = null;
    for (const p of lista) {
      const salto = u && p[0] - u[0] >= LIMITI.VUOTO_MS;
      if (salto && p[0] > da) vuoti.push({ da: Math.max(da, u[0]), a: p[0] });
      const carica = p[2] !== 'b';
      const t = out[out.length - 1];
      if (t && !salto && t.carica === carica) t.punti.push([p[0], p[1]]);
      // Il tratto nuovo parte da dove finiva quello prima: la riga non si interrompe quando si attacca la spina.
      else out.push({ carica, punti: !salto && u ? [[p[0], u[1]], [p[0], p[1]]] : [[p[0], p[1]]] });
      u = p;
    }
    if (adesso - u[0] < LIMITI.VUOTO_MS) { if (adesso > u[0]) out[out.length - 1].punti.push([adesso, u[1]]); }
    else vuoti.push({ da: Math.max(da, u[0]), a: adesso });
    return { da, a: adesso, tratti: out.map((t) => ({ carica: t.carica, punti: taglia(t.punti, da) })).filter((t) => t.punti.length), vuoti };
  }

  // I punti prima dell'inizio si portano sul bordo, col livello che c'era lì.
  function taglia(punti, da) {
    const dentro = punti.filter((p) => p[0] >= da);
    if (dentro.length === punti.length) return punti;
    if (!dentro.length) return [];
    const prima = punti[punti.length - dentro.length - 1];
    const dopo = dentro[0];
    const k = (da - prima[0]) / (dopo[0] - prima[0]);
    return [[da, prima[1] + (dopo[1] - prima[1]) * k], ...dentro];
  }

  // ── Chi consuma: watt stimati, poi parti di cento ──

  // I watt di un portatile medio. Contano i rapporti: la somma si riporta a cento, e i watt non si mostrano mai.
  const WATT = Object.freeze({ CPU_PIENA: 24, GPU_PIENA: 18, SCHERMO_MIN: 1.2, SCHERMO_PIENO: 6, GB_MEMORIA: 0.12, FISSO: 2.2 });
  // Se il sistema non dice la luminosità lo schermo pesa come a metà, e la riga lo dice.
  const LUMINOSITA_IGNOTA = 50;

  const wattSchermo = (l) => WATT.SCHERMO_MIN + (WATT.SCHERMO_PIENO - WATT.SCHERMO_MIN) * (l / 100);
  const n0 = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
  const wattDi = (x) => (n0(x.cpu) / 100) * WATT.CPU_PIENA + (n0(x.gpu) / 100) * WATT.GPU_PIENA + (n0(x.memoriaMB) / 1024) * WATT.GB_MEMORIA;

  // Parti intere che sommano sempre a cento: i punti avanzati vanno ai resti più grandi.
  function percentuali(pesi) {
    const tot = pesi.reduce((a, x) => a + x, 0);
    if (!(tot > 0)) return pesi.map(() => 0);
    const esatte = pesi.map((x) => (x / tot) * 100);
    const out = esatte.map(Math.floor);
    const resto = 100 - out.reduce((a, x) => a + x, 0);
    esatte.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0]).slice(0, resto).forEach(([, i]) => { out[i] += 1; });
    return out;
  }

  // `cpu` e `gpu` in centesimi di tutta la macchina. Torna tutte le voci dalla più pesante, col resto in fondo.
  function ripartisci({ programmi = [], schede = [], filo = null, luminosita = null, schermo = true } = {}) {
    const voci = [
      ...programmi.map((x) => ({ ...x, tipo: 'programma' })),
      ...schede.map((x) => ({ ...x, tipo: 'scheda' })),
      ...(filo ? [{ ...filo, tipo: 'filo', nome: 'Filo' }] : []),
    ].map((x) => ({ ...x, watt: wattDi(x) }));
    if (schermo) {
      const nota = Number.isFinite(luminosita);
      const l = nota ? Math.max(0, Math.min(100, luminosita)) : LUMINOSITA_IGNOTA;
      voci.push({ tipo: 'schermo', nome: 'Schermo', luminosita: nota ? l : null, watt: wattSchermo(l) });
    }
    voci.sort((a, b) => b.watt - a.watt);
    voci.push({ tipo: 'resto', nome: 'Tutto il resto', watt: WATT.FISSO });
    const pc = percentuali(voci.map((x) => x.watt));
    return voci.map((x, i) => ({ ...x, percento: pc[i] }));
  }

  // Le righe che si vedono: le più pesanti, e quelle piccole sommate al resto, così la colonna fa sempre cento.
  function righe(voci, quante = LIMITI.RIGHE) {
    const lista = Array.isArray(voci) ? voci : [];
    const vere = lista.filter((v) => v.tipo !== 'resto');
    const mostrate = vere.filter((v) => v.percento >= LIMITI.RIGA_MIN).slice(0, quante);
    const resto = lista.find((v) => v.tipo === 'resto');
    if (!resto) return mostrate;
    const altre = vere.filter((v) => !mostrate.includes(v)).reduce((a, v) => a + v.percento, 0);
    return [...mostrate, { ...resto, percento: resto.percento + altre }];
  }

  // I minuti che si guadagnano togliendo quella parte di consumo, a pari tutto il resto.
  function guadagno(minuti, percento) {
    if (!Number.isFinite(minuti) || !(percento > 0) || percento >= 100) return null;
    return Math.round((minuti * percento) / (100 - percento));
  }

  // Il risparmio energetico frena processore e grafica: di quello che consumano loro toglie circa un quarto.
  const QUOTA_RISPARMIO = 0.25;
  function percentoRisparmio(voci) {
    const lista = Array.isArray(voci) ? voci : [];
    const tot = lista.reduce((a, v) => a + n0(v.watt), 0);
    if (!(tot > 0)) return 0;
    const calcolo = lista.reduce((a, v) => a + (n0(v.cpu) / 100) * WATT.CPU_PIENA + (n0(v.gpu) / 100) * WATT.GPU_PIENA, 0);
    return (calcolo / tot) * QUOTA_RISPARMIO * 100;
  }

  // La parte di consumo che sparisce portando lo schermo a quella luminosità.
  function percentoLuce(voci, luminosita) {
    const lista = Array.isArray(voci) ? voci : [];
    const tot = lista.reduce((a, v) => a + n0(v.watt), 0);
    const s = lista.find((v) => v.tipo === 'schermo');
    return s && s.luminosita != null && tot > 0 ? Math.max(0, ((s.watt - wattSchermo(luminosita)) / tot) * 100) : 0;
  }

  // ── Salute ──

  function salute(s) {
    const piena = s && Number(s.piena);
    const progetto = s && Number(s.progetto);
    if (!(piena > 0) || !(progetto > 0)) return null;
    // Una batteria nuova può tenere più della targa: non è più che perfetta.
    const percento = Math.min(100, Math.round((piena / progetto) * 100));
    if (percento < 1) return null;
    const cicli = Number(s.cicli);
    return { percento, cicli: Number.isInteger(cicli) && cicli > 0 ? cicli : null };
  }

  const modalitaValida = (m) => MODALITA.some((x) => x.id === m);
  const nomeModalita = (m) => (MODALITA.find((x) => x.id === m) || {}).titolo || null;

  // Una modalità detta a parole: «metti il risparmio», «prestazioni massime», «normale».
  function modalitaDetta(testo) {
    const s = String(testo || '').toLowerCase();
    if (/risparmi|economi|low|saver|basso consumo/.test(s)) return 'risparmio';
    if (/prestazion|performance|potenz|massim|veloc/.test(s)) return 'prestazioni';
    if (/bilanciat|equilibrat|normal|standard|automatic|balanced/.test(s)) return 'bilanciata';
    return null;
  }

  global.SN_BATTERIA = {
    LIMITI, MODALITA, WATT, storiaValida, aggiungi, durata, fraseDurata, durataAParole, oraDi, curva, ripartisci, righe,
    percentuali, guadagno, percentoRisparmio, percentoLuce, wattSchermo, salute, modalitaValida, nomeModalita, modalitaDetta,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_BATTERIA;
})(typeof globalThis !== 'undefined' ? globalThis : self);
