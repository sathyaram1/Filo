// I compiti ricorrenti (SPEC-DOMANDE.md §4.1): la cadenza in ora italiana, la prossima istanza e il controllo di un
// ricorrente scritto dall'owner. Logica pura, fonte unica: il server la incorpora al deploy (filo-security
// tools/bake-shared.js), la scheda Routine → Compiti ricorrenti la usa. Prove: tests/unit/ricorrenti.test.mjs.

(function (global) {
  'use strict';

  const TZ = 'Europe/Rome';
  const GIORNI = Object.freeze(['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato']);
  // Abbondanti e rifiutati col numero: il testo di un ricorrente è un ruolo intero (il più lungo di oggi ne ha 13.000).
  const TETTI = Object.freeze({ nome: 120, testo: 40000, domandaFineTurno: 4000 });
  const ORA_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
  // Il tetto di costo di una corsa (#2303): scritto dall'owner, o `perMediana` volte la mediana delle ultime `corse`.
  // Largo apposta: ferma una corsa impazzita, non una che costa un po' più del solito. `minimo`: le corse fermate non
  // contano, quindi una settimana da 0,40 $ lascerebbe un tetto da 1 $ che nessuna corsa vera passa più (#2303.1).
  const TETTO_COSTO = Object.freeze({ max: 10000, corse: 10, perMediana: 2, minimo: 5 });

  const no = (errore, dettaglio) => ({ ok: false, errore, dettaglio });
  const testo = (v) => (typeof v === 'string' ? v : '');

  let formato = null;
  function partiRoma(ms) {
    if (!formato) {
      formato = new Intl.DateTimeFormat('en-US', {
        timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short',
      });
    }
    const p = {};
    for (const x of formato.formatToParts(new Date(ms))) p[x.type] = x.value;
    const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
    return { anno: Number(p.year), mese: Number(p.month), giorno: Number(p.day), ora: Number(p.hour), minuto: Number(p.minute), secondo: Number(p.second), settimana: wd };
  }

  /**
   * L'istante (ms) di un'ora italiana. Roma sta a +2 o a +1: nell'ora che col cambio d'orario si ripete vale la
   * prima, in quella che salta vale l'ora dopo (02:30 → 03:30).
   */
  function daOraRoma(anno, mese, giorno, ora, minuto) {
    const voluto = Date.UTC(anno, mese - 1, giorno, ora, minuto);
    for (const scarto of [2, 1]) {
      const ms = voluto - scarto * 60 * 60 * 1000;
      const p = partiRoma(ms);
      if (Date.UTC(p.anno, p.mese - 1, p.giorno, p.ora, p.minuto) === voluto) return ms;
    }
    return voluto - 60 * 60 * 1000;
  }

  /** Le ore scritte in `ora` («06:30», o «6:30, 18:30» per più volte al giorno), ordinate; [] se una non vale. */
  function oreDi(ora) {
    const ore = testo(ora).split(/[\s,;]+/).filter((x) => x && x !== 'e').map((x) => (/^\d:/.test(x) ? `0${x}` : x));
    return ore.every((x) => ORA_RE.test(x)) ? Array.from(new Set(ore)).sort() : [];
  }

  /** La cadenza ripulita: giorni 0 (domenica) … 6, in ordine e senza doppioni, e ora «HH:MM», o più d'una con la virgola. */
  function validaCadenza(raw) {
    const c = raw && typeof raw === 'object' ? raw : {};
    const giorni = Array.isArray(c.giorni) ? c.giorni : null;
    if (!giorni || !giorni.length) return no('giorni_mancanti', 'la cadenza ha almeno un giorno');
    if (giorni.some((g) => !Number.isInteger(g) || g < 0 || g > 6)) return no('giorni_non_validi', 'i giorni vanno da 0 (domenica) a 6 (sabato)');
    const ore = oreDi(c.ora);
    if (!ore.length) return no('ora_non_valida', 'l’ora è nella forma 06:30, in ora italiana; più ore si separano con la virgola');
    return { ok: true, cadenza: { giorni: Array.from(new Set(giorni)).sort((a, b) => a - b), ora: ore.join(', ') } };
  }

  /** La prossima istanza dopo `dopoMs`, strettamente dopo; 0 se la cadenza non vale. */
  function prossimaIl(cadenza, dopoMs) {
    const v = validaCadenza(cadenza);
    if (!v.ok || !Number.isFinite(Number(dopoMs))) return 0;
    const ore = oreDi(v.cadenza.ora).map((o) => o.split(':').map(Number));
    const da = Number(dopoMs);
    // Si conta per date del calendario di Roma, non per 24 ore: la domenica dell'ora legale ne dura 23.
    const oggi = partiRoma(da);
    for (let d = 0; d <= 8; d++) {
      const g = new Date(Date.UTC(oggi.anno, oggi.mese - 1, oggi.giorno + d));
      if (!v.cadenza.giorni.includes(g.getUTCDay())) continue;
      // Il minimo e non la prima: quando l'ora salta, 02:30 cade dopo 03:00.
      const dopo = ore.map(([hh, mm]) => daOraRoma(g.getUTCFullYear(), g.getUTCMonth() + 1, g.getUTCDate(), hh, mm)).filter((ms) => ms > da);
      if (dopo.length) return Math.min(...dopo);
    }
    return 0;
  }

  function elenco(nomi) {
    return nomi.length === 1 ? nomi[0] : `${nomi.slice(0, -1).join(', ')} e ${nomi[nomi.length - 1]}`;
  }

  /** «ogni giorno alle 06:00 e 18:00», «il lunedì alle 01:00», «dal lunedì al venerdì alle 08:00», «lunedì e giovedì alle 09:30». */
  function cadenzaTesto(cadenza) {
    const v = validaCadenza(cadenza);
    if (!v.ok) return '';
    const { giorni } = v.cadenza;
    const ora = elenco(oreDi(v.cadenza.ora));
    if (giorni.length === 7) return `ogni giorno alle ${ora}`;
    if (giorni.join(',') === '1,2,3,4,5') return `dal lunedì al venerdì alle ${ora}`;
    if (giorni.length === 1) return `${giorni[0] === 0 ? 'la' : 'il'} ${GIORNI[giorni[0]]} alle ${ora}`;
    // La settimana dell'owner parte dal lunedì: la domenica va in fondo all'elenco.
    const ordinati = giorni.filter((g) => g !== 0).concat(giorni.includes(0) ? [0] : []);
    return `${elenco(ordinati.map((g) => GIORNI[g]))} alle ${ora}`;
  }

  /** «lun 26/10 06:00» in ora italiana, per la scheda. */
  function quandoTesto(ms) {
    const n = Number(ms);
    if (!Number.isFinite(n) || n <= 0) return '';
    const p = partiRoma(n);
    const due = (x) => String(x).padStart(2, '0');
    return `${GIORNI[p.settimana].slice(0, 3)} ${due(p.giorno)}/${due(p.mese)} ${due(p.ora)}:${due(p.minuto)}`;
  }

  /**
   * I campi propri di un ricorrente (nome, testo, cadenza, attivo, domanda di fine turno), controllati come li
   * controlla il server. Ambito, urgenza, modello e sforzo hanno le regole dei compiti: le controlla chi chiama.
   */
  function validaCampi(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return no('ricorrente_malformato', 'il ricorrente è un oggetto');
    const nome = testo(raw.nome).trim();
    const corpo = testo(raw.testo).trim();
    const domanda = testo(raw.domandaFineTurno).trim();
    if (!nome) return no('nome_mancante', 'il ricorrente vuole un nome');
    if (nome.length > TETTI.nome) return no('troppo_lungo', `il nome ha ${nome.length} caratteri, il massimo è ${TETTI.nome}`);
    if (!corpo) return no('testo_mancante', 'il ricorrente vuole il testo delle istruzioni');
    if (corpo.length > TETTI.testo) return no('troppo_lungo', `il testo ha ${corpo.length} caratteri, il massimo è ${TETTI.testo}`);
    if (domanda.length > TETTI.domandaFineTurno) return no('troppo_lungo', `la domanda di fine turno ha ${domanda.length} caratteri, il massimo è ${TETTI.domandaFineTurno}`);
    if (raw.attivo !== undefined && typeof raw.attivo !== 'boolean') return no('attivo_non_valido', 'attivo è vero o falso');
    const c = validaCadenza({ giorni: raw.giorni, ora: raw.ora });
    if (!c.ok) return c;
    const t = validaTetto(raw.tettoUsd);
    if (!t.ok) return t;
    return {
      ok: true,
      campi: { nome, testo: corpo, domandaFineTurno: domanda, attivo: raw.attivo !== false, giorni: c.cadenza.giorni, ora: c.cadenza.ora, tettoUsd: t.tetto },
    };
  }

  /** Il tetto scritto dall'owner, in dollari (anche «12,5»); vuoto vale null, cioè quello automatico. */
  function validaTetto(v) {
    if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) return { ok: true, tetto: null };
    const n = typeof v === 'number' ? v : (typeof v === 'string' ? Number(v.trim().replace(',', '.')) : NaN);
    if (!Number.isFinite(n) || n < 0.01 || n > TETTO_COSTO.max) {
      return no('tetto_non_valido', `il tetto di costo è un numero di dollari da 0,01 a ${TETTO_COSTO.max}, o vuoto per quello automatico`);
    }
    return { ok: true, tetto: Math.round(n * 100) / 100 };
  }

  /** I dollari delle ultime corse che contano: positivi, al più TETTO_COSTO.corse, dalla più vecchia. */
  function corseValide(costi) {
    const xs = (Array.isArray(costi) ? costi : []).map(Number).filter((x) => Number.isFinite(x) && x > 0);
    return xs.slice(-TETTO_COSTO.corse);
  }

  function mediana(xs) {
    if (!xs.length) return 0;
    const s = xs.slice().sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  /**
   * Il tetto automatico: `perMediana` volte la mediana delle ultime corse, mai sotto la più cara di loro né sotto
   * `minimo`, arrotondato al dollaro sopra; 0 senza corse. Una settimana pesante già finita resta passabile.
   */
  function tettoAutomatico(costi) {
    const xs = corseValide(costi);
    if (!xs.length) return 0;
    return Math.ceil(Math.max(mediana(xs) * TETTO_COSTO.perMediana, Math.max(...xs), TETTO_COSTO.minimo));
  }

  /**
   * Il tetto che vale per una corsa del ricorrente `r` ({ tettoUsd, costiCorse }): `usd` 0 vuol dire nessun tetto;
   * `mediana` e `corse` sono la sua stima, da mostrare accanto al campo.
   */
  function tettoDi(r) {
    const x = r && typeof r === 'object' ? r : {};
    const xs = corseValide(x.costiCorse);
    const stima = { mediana: Math.round(mediana(xs) * 100) / 100, corse: xs.length };
    const scritto = Number(x.tettoUsd);
    if (Number.isFinite(scritto) && scritto > 0) return Object.assign({ usd: scritto, da: 'owner' }, stima);
    const auto = tettoAutomatico(xs);
    return Object.assign({ usd: auto, da: auto > 0 ? 'corse' : '' }, stima);
  }

  global.SN_RICORRENTI = Object.freeze({
    TZ, GIORNI, TETTI, ORA_RE, TETTO_COSTO,
    partiRoma, daOraRoma, oreDi, validaCadenza, prossimaIl, cadenzaTesto, quandoTesto, validaCampi, validaTetto, corseValide, tettoAutomatico, tettoDi,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
