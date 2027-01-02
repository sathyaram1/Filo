// Il cambio automatico della rete Wi-Fi e lo storico di come va ogni rete (#4309): cosa vuol dire «va male», quando e
// verso quale rete si passa, quando si torna indietro, e le parole per dirlo. Solo regole: le misure sono in
// src/main/services/reteSonde.js, la regia in src/main/services/reteMigliore.js. Prove: tests/unit/reteMigliore.test.mjs.

(function (global) {
  'use strict';
  if (global.SN_RETE_MIGLIORE) return;
  if (!global.SN_CONST && typeof require === 'function') require('./constants.js');

  const LIMITI = { attesaS: [10, 300], attesaChiamataS: [3, 60] };
  const MIN = 60_000;
  const ORA = 60 * MIN;
  const GIORNO = 24 * ORA;

  // Oltre, una pagina si sente lenta ad aprirsi: una risposta di Internet ne chiede molte in fila.
  const LENTA_MS = 400;
  const DEBOLE = 20;
  // Byte al secondo in arrivo: sopra il primo qualcosa risponde (una chiamata che va ne riceve di più), sopra il secondo
  // (8 Mbit/s) la rete è lenta perché l'utente la sta usando, qualunque essa sia.
  const ARRIVA = 4 * 1024;
  const PIENA = 1024 * 1024;
  // Una rete così più veloce di quanto questa stia dando vale il cambio anche mentre la si usa.
  const MOLTO_MEGLIO = 4;
  // Il tempo andato male si consuma a metà velocità: un rallentamento isolato si dimentica, una rete che va e viene no.
  const GUARISCE = 0.5;
  // Fra due letture più lontane di così non si sa com'è andata.
  const PASSO_MAX_MS = 15_000;
  const ATTESA_MS = 30_000;
  const PROVA_MS = 20_000;
  const PROVA_MUTA_MS = 10_000;
  // Dopo un cambio andato peggio, e per la rete da cui ci si è spostati.
  const NON_RIPROVARE_MS = 30 * MIN;
  const NON_TORNARE_MS = 10 * MIN;
  const LASCIATA_MS = ORA;
  // Quasi pari non si cambia: ogni cambio è un'interruzione.
  const MEGLIO_DI = 15;
  const SEGNALE_MINIMO = 35;

  const CADUTE_MAX = 60;
  const CAMBI_MAX = 20;
  const RETI_MAX = 200;
  // Il peso delle misure vecchie di un'ora del giorno: oltre, le nuove le sostituiscono piano.
  const PESO_MAX = 600;
  const BASTANO = 20;

  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

  function normalizza(v) {
    const d = global.SN_CONST.DEFAULT_SETTINGS.reteMigliore;
    const c = v && typeof v === 'object' ? v : {};
    const out = {};
    for (const k of ['attivo', 'storico']) out[k] = typeof c[k] === 'boolean' ? c[k] : d[k];
    for (const [k, [min, max]] of Object.entries(LIMITI)) out[k] = num(c[k]) === null ? d[k] : Math.min(max, Math.max(min, c[k]));
    return out;
  }

  // ── Una lettura ──

  const mediana = (l) => { const s = [...l].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };

  // L'utente la sta riempiendo: a più di metà della velocità che le si conosce, se qui non ce n'è una molto più svelta.
  function riempita(b, vel, altrove) {
    return b >= PIENA || (num(vel) !== null && b >= ARRIVA && b * 2 >= vel && !(altrove >= MOLTO_MEGLIO * b));
  }

  // `l`: { router: { ok, ms } | null (non si sa), internet: [{ ok, ms }], nomi (false: i nomi dei siti non si trovano),
  // segnale, traffico (byte/s in arrivo) }. `vel`: la velocità nota della rete; `altrove`: la più alta nota fra le altre.
  function valuta(l, { solito = null, vel = null, altrove = 0 } = {}) {
    const internet = Array.isArray(l.internet) ? l.internet : [];
    const buone = internet.filter((x) => x.ok);
    const arriva = (num(l.traffico) || 0) >= ARRIVA;
    const senzaInternet = internet.length > 0 && !buone.length && !arriva;
    const routerVivo = l.router ? l.router.ok === true : null;
    const ms = mediana(buone.map((x) => x.ms).filter((x) => num(x) !== null));
    const piena = riempita(num(l.traffico) || 0, vel, altrove);
    const senzaNomi = l.nomi === false && !senzaInternet && !piena;
    const persa = !senzaInternet && !piena && internet.length > 1 && buone.length * 2 <= internet.length;
    const lenta = !senzaInternet && !piena && ms !== null && ms > Math.max(LENTA_MS, 3 * (num(solito) || 0));
    const debole = num(l.segnale) !== null && l.segnale < DEBOLE;
    return {
      senzaInternet, senzaNomi, routerVivo, muto: senzaInternet && routerVivo !== true, ms, persa, lenta, debole,
      male: senzaInternet || senzaNomi || persa || lenta || debole, misurata: internet.length > 0 || routerVivo === false,
      persi: senzaNomi ? 1 : internet.length ? (internet.length - buone.length) / internet.length : 0, quante: internet.length,
    };
  }

  // ── Da quanto va male ──

  // `male`: il tempo andato male, che le letture buone consumano; finché ne resta, dura lo stesso guasto (`maleDa`).
  const nuovo = () => ({ maleDa: null, mutoDa: null, mortoDa: null, male: 0, letta: null, buone: 0, si: 0, no: 0, v: null, ultime: [] });
  const vieneEVa = (st) => st.maleDa !== null && st.si >= 2 && st.si * 5 >= st.no;

  function segui(st, l, ora, { attesaMs = ATTESA_MS, ...opz } = {}) {
    const v = valuta(l, opz);
    if (!v.misurata) return v;
    const passato = st.letta === null ? 0 : Math.min(PASSO_MAX_MS, Math.max(0, ora - st.letta));
    st.male = st.v && st.v.male ? Math.min(attesaMs, st.male + passato) : Math.max(0, st.male - passato * GUARISCE);
    st.letta = ora;
    st.v = v;
    st.ultime.push({ ora, persi: v.persi, ms: v.ms, male: v.male, senzaInternet: v.senzaInternet });
    while (st.ultime.length > 12 || (st.ultime.length && ora - st.ultime[0].ora > 90_000)) st.ultime.shift();
    if (v.male) {
      if (st.maleDa === null) Object.assign(st, { maleDa: ora, si: 0, no: 0 });
      st.buone = 0;
      st.no += 1;
    } else {
      st.buone += 1;
      st.si += 1;
      if (!st.male) st.maleDa = null;
    }
    st.mutoDa = v.muto ? st.mutoDa ?? ora : null;
    st.mortoDa = v.senzaInternet ? st.mortoDa ?? ora : null;
    return v;
  }

  // Come andava: per confrontare la rete lasciata con quella nuova.
  function riassunto(ultime) {
    if (!ultime.length) return null;
    const ms = mediana(ultime.map((x) => x.ms).filter((x) => x !== null));
    return { persi: ultime.reduce((s, x) => s + x.persi, 0) / ultime.length, ms, male: ultime.filter((x) => x.male).length / ultime.length };
  }
  const costo = (r) => (r ? r.persi * 2000 + (r.ms === null ? LENTA_MS * 2 : r.ms) : Infinity);

  // ── Lo storico: per rete, per ora del giorno ──

  // I nomi delle reti li sceglie chi le gestisce: senza prototipo «constructor» è un nome come gli altri.
  const perNome = (o) => Object.assign(Object.create(null), o && typeof o === 'object' ? o : {});
  const ha = (o, nome) => !!o && Object.hasOwn(o, nome) && !!o[nome];
  const vuoto = () => ({ reti: perNome(), cambi: [] });
  const oggetto = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  /** Lo storico letto dal disco: una rete rovinata si perde da sola, senza fermare le altre. */
  function ripreso(sto) {
    const reti = Object.entries(oggetto(sto) && oggetto(sto.reti) ? sto.reti : {})
      .filter(([, r]) => oggetto(r) && oggetto(r.ore) && Object.values(r.ore).every(oggetto) && Array.isArray(r.cadute) && (r.adesso == null || oggetto(r.adesso)));
    return { reti: perNome(Object.fromEntries(reti)), cambi: oggetto(sto) && Array.isArray(sto.cambi) ? sto.cambi.filter(oggetto) : [] };
  }
  // Con lo storico spento delle reti si sa solo chi sono (il router, se è un telefono), non come sono andate.
  function senzaStorico(sto) {
    const out = vuoto();
    for (const [n, { router, telefono, casuale }] of Object.entries(sto.reti)) out.reti[n] = { ore: {}, cadute: [], agg: 0, router, telefono, casuale };
    return out;
  }
  const secchio = () => ({ n: 0, persi: 0, ms: 0, msN: 0, vel: 0 });
  function rete(sto, nome) {
    if (!sto.reti[nome]) {
      const nomi = Object.keys(sto.reti);
      if (nomi.length >= RETI_MAX) delete sto.reti[nomi.sort((a, b) => (sto.reti[a].agg || 0) - (sto.reti[b].agg || 0))[0]];
      sto.reti[nome] = { ore: {}, cadute: [], agg: 0 };
    }
    return sto.reti[nome];
  }
  const chiaveOra = (ora) => { const d = new Date(ora); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${d.getHours()}`; };
  function unisci(a, b) {
    const out = { ...a };
    const peso = a.n + b.n > PESO_MAX ? PESO_MAX / (a.n + b.n) : 1;
    for (const k of ['n', 'persi', 'ms', 'msN']) out[k] = (a[k] + b[k]) * peso;
    out.vel = a.vel && b.vel ? a.vel * 0.7 + b.vel * 0.3 : a.vel || b.vel;
    return out;
  }
  // L'ora in corso sta a parte (`adesso`), per confrontarla con le altre volte; finita, entra nella sua ora del giorno.
  function inCorso(r, ora) {
    const k = chiaveOra(ora);
    if (r.adesso && r.adesso.k !== k) {
      r.ore[r.adesso.h] = unisci(r.ore[r.adesso.h] || secchio(), r.adesso);
      r.adesso = null;
    }
    if (!r.adesso) r.adesso = { k, h: new Date(ora).getHours(), ...secchio() };
    r.agg = ora;
    return r.adesso;
  }
  function registra(sto, nome, v, ora) {
    const s = inCorso(rete(sto, nome), ora);
    if (!v.quante) return;
    s.n += 1;
    s.persi += v.persi;
    if (v.ms !== null) { s.ms += Math.min(v.ms, 5000); s.msN += 1; }
  }
  // Solo una raffica lunga dice la velocità: `byteAlSecondo` è il suo momento più svelto.
  function registraVelocita(sto, nome, byteAlSecondo, ora) {
    const s = inCorso(rete(sto, nome), ora);
    s.vel = Math.max(s.vel, byteAlSecondo);
  }
  function registraCaduta(sto, nome, ora) {
    const r = rete(sto, nome);
    inCorso(r, ora);
    r.cadute = [...r.cadute.filter((x) => ora - x < 30 * GIORNO), ora].slice(-CADUTE_MAX);
  }
  function registraCambio(sto, c) { sto.cambi = [...sto.cambi, c].slice(-CAMBI_MAX); }

  // Di solito a quest'ora (con le ore accanto), o in tutto il giorno se a quest'ora non basta.
  function solito(r, ora) {
    if (!r) return null;
    const h = new Date(ora).getHours();
    const somma = (ore) => ore.reduce((a, k) => (r.ore[k] ? unisci(a, r.ore[k]) : a), secchio());
    let s = somma([(h + 23) % 24, h, (h + 1) % 24]);
    const questaOra = s.n >= BASTANO;
    if (!questaOra) s = somma(Object.keys(r.ore));
    return s.n || s.vel ? { ...medie(s), questaOra } : null;
  }
  const medie = (s) => ({ n: s.n, persi: s.n ? s.persi / s.n : null, ms: s.msN ? s.ms / s.msN : null, vel: s.vel || null });
  const caduteDa = (r, ora, ms) => (r ? r.cadute.filter((x) => ora - x < ms).length : 0);

  // 'instabile' | 'peggio' | 'lenta' | null (va bene, o non si sa).
  function giudizio(r, ora, { attiva = false } = {}) {
    if (!r) return null;
    const s = solito(r, ora);
    const a = r.adesso && r.adesso.k === chiaveOra(ora) ? medie(r.adesso) : null;
    if (caduteDa(r, ora, ORA) >= 3) return 'instabile';
    if (a && a.n >= BASTANO) {
      if (a.persi >= 0.08) return 'instabile';
      if (s && s.n >= BASTANO) {
        if (a.ms !== null && s.ms !== null && a.ms > 120 && a.ms > 2 * s.ms) return 'peggio';
        if (a.vel && s.vel && a.vel < 0.35 * s.vel && a.ms > 1.3 * s.ms) return 'peggio';
      }
      if (attiva) return a.ms !== null && a.ms > LENTA_MS ? 'lenta' : null;
    }
    if (!s || s.n < BASTANO) return null;
    if (s.persi >= 0.08 || caduteDa(r, ora, 7 * GIORNO) >= 15) return 'instabile';
    return s.ms !== null && s.ms > LENTA_MS ? 'lenta' : null;
  }

  // ── Dove andare ──

  const base = (s) => String(s || '').toLowerCase().replace(/[\s._-]*(2[.,]?4|5|6)\s?g(hz)?\b|[\s._-]*(ext|extender|repeater|plus)\b/g, '').replace(/[^a-z0-9]/g, '');
  // Il router di una rete si impara standoci (`router`: il suo indirizzo fisico); se manca, lo dice il nome.
  function stessoRouter(a, b, sto) {
    const ra = sto.reti[a.nome] && sto.reti[a.nome].router;
    const rb = sto.reti[b.nome] && sto.reti[b.nome].router;
    if (ra && rb) return ra === rb;
    const na = base(a.ssid || a.nome);
    return !!na && na === base(b.ssid || b.nome);
  }

  // Gli indirizzi che danno i telefoni e i computer che condividono la loro rete (iPhone, Android, Windows).
  const RETI_DI_TELEFONO = [/^172\.20\.10\./, /^192\.168\.4[39]\./, /^192\.168\.137\./];
  const routerDiTelefono = (ip) => RETI_DI_TELEFONO.some((r) => r.test(String(ip || '')));

  // I telefoni recenti danno indirizzi a caso, ma anche l'indirizzo fisico lo inventano: il secondo bit del primo numero
  // dice che non è di fabbrica. Certi router di casa fanno lo stesso, quindi vale solo dove niente dice casa o ufficio.
  const fisicoACaso = (mac) => /^[0-9a-f][26ae]:/i.test(String(mac || ''));
  const sembraTelefono = (c, r) => !!r && (r.telefono === true || (r.casuale === true && !['casa', 'ufficio'].includes(c.icona)));

  // Perché Filo non passa da solo a questa rete; '' se può. `c`: una voce dell'elenco di retiWifi.js. `protette`: i nomi
  // delle reti col profilo protetto, null se non ancora letti. La scansione da sola non basta: dice cosa trasmette chi sta
  // intorno, e un profilo senza password si collega anche a chi ne finge il nome.
  function vietata(c, sto, { escluse = {}, consumo = [], protette = null } = {}) {
    if (c.icona === 'hotspot' || sembraTelefono(c, sto.reti[c.nome])) return 'hotspot';
    if (c.aConsumo || consumo.includes(c.nome)) return 'consumo';
    if (c.nuova) return 'nuova';
    if (c.sicurezza === 'aperta' || (protette && !protette.includes(c.nome))) return 'aperta';
    if (ha(escluse, c.nome)) return 'esclusa';
    return '';
  }

  function voto(c, sto, ora) {
    const r = sto.reti[c.nome];
    const s = solito(r, ora);
    const g = giudizio(r, ora);
    let storia = 28;
    if (s && s.n >= BASTANO) storia = g === 'instabile' ? 5 : g === 'lenta' || g === 'peggio' ? 12 : 40;
    return Math.min(c.segnale, 80) * 0.75 + storia;
  }

  // La velocità nota di una rete, in byte al secondo, o null.
  function velocitaNota(r, ora) {
    const s = solito(r, ora);
    return (s && s.vel) || (r && r.adesso && r.adesso.vel) || null;
  }
  // Al più quanto un salto fra due giudizi dello storico: da sola non porta su una rete che prende male.
  const perVelocita = (sua, mia) => (sua && mia ? Math.max(-18, Math.min(18, 6 * Math.log2(sua / mia))) : 0);

  const eUnAltra = (c, attuale) => c.nome !== attuale && !c.attiva && c.gruppo !== 'lontani' && num(c.segnale) !== null && c.segnale >= SEGNALE_MINIMO;
  /** La velocità più alta che si conosce fra le altre reti in vista a cui Filo può passare. */
  const piuVeloce = (elenco, { attuale, sto, ora, escluse, consumo }) => Math.max(0, ...elenco.filter((c) => eUnAltra(c, attuale) && !vietata(c, sto, { escluse, consumo }))
    .map((c) => velocitaNota(sto.reti[c.nome], ora) || 0));

  // La rete migliore fra quelle in vista, o null. `ferme`: nome → fino a quando non riprovarla.
  function scegli(elenco, { attuale, v, sto, ora, escluse, consumo, ferme = {}, lasciate = {} }) {
    const qui = elenco.find((x) => x.nome === attuale) || { nome: attuale };
    const suo = v.senzaInternet || v.senzaNomi ? 0 : (num(qui.segnale) === null ? 20 : Math.min(qui.segnale, 80) * 0.75) + (v.debole ? -10 : 0);
    const mia = velocitaNota(sto.reti[attuale], ora);
    const buone = elenco.filter((c) => eUnAltra(c, attuale)
      // Senza sapere com'è protetta potrebbe essere aperta.
      && c.sicurezza && !vietata(c, sto, { escluse, consumo }) && !(ferme[c.nome] > ora) && !(ora - lasciate[c.nome] < LASCIATA_MS)
      && !(((v.senzaInternet && v.routerVivo === true) || v.senzaNomi) && stessoRouter(qui, c, sto)))
      .map((c) => ({ c, voto: voto(c, sto, ora) + perVelocita(velocitaNota(sto.reti[c.nome], ora), mia) })).sort((a, b) => b.voto - a.voto);
    return buone.length && buone[0].voto >= suo + MEGLIO_DI ? buone[0].c : null;
  }

  // ── La decisione ──

  const motivoDi = (v) => (v.muto ? 'muta' : v.senzaInternet ? 'linea' : v.senzaNomi ? 'nomi' : v.debole ? 'debole' : v.persa ? 'scatti' : 'lenta');

  // Cosa fare adesso: { cambia, motivo, daS, dal } o { fermo } (perché no), null se va bene. `ctx`: { attuale, elenco, sto,
  // escluse, consumo, ferme, lasciate, sceltaAMano, inChiamata, scaricoDaCapo }.
  function decidi(st, ora, cfg, ctx) {
    const v = st.v;
    if (!v || !v.male || st.maleDa === null) return null;
    const motivo = vieneEVa(st) ? 'viene' : motivoDi(v);
    const no = (fermo) => ({ fermo, motivo });
    let da = st.maleDa;
    if (ctx.inChiamata) {
      // Le sonde diverse dicono «fermo» solo insieme: un indirizzo che tace da solo non ferma una chiamata.
      if (st.mutoDa === null || ora - st.mutoDa < cfg.attesaChiamataS * 1000) return no('chiamata');
      da = st.mutoDa;
    } else if (st.male < cfg.attesaS * 1000) return no('aspetta');
    if (ctx.sceltaAMano && (st.mortoDa === null || ora - st.mortoDa < (ctx.inChiamata ? 0 : cfg.attesaS * 1000))) return no('scelta');
    if (ctx.scaricoDaCapo) return no('scarico');
    const c = scegli(ctx.elenco || [], { ...ctx, v, ora });
    return c ? { cambia: c, motivo, daS: Math.round((ora - da) / 1000), dal: da } : no('nessuna');
  }

  // La rete nuova, misurata: 'tieni', 'torna' o null (ancora non si sa). `p`: { inizio, prima, letture }.
  function esitoProva(p, ora, { portale = false } = {}) {
    if (portale) return 'torna';
    const risponde = p.letture.some((x) => !x.senzaInternet);
    if (!risponde) return ora - p.inizio >= PROVA_MUTA_MS && p.letture.length >= 3 ? 'torna' : null;
    if (ora - p.inizio < PROVA_MS || p.letture.length < 5) return null;
    // Le prime letture sono del collegamento che si assesta.
    const dopo = riassunto(p.letture.slice(2));
    return dopo.male > 0.5 && costo(dopo) >= costo(p.prima) ? 'torna' : 'tieni';
  }

  // ── A parole ──

  const conVirgola = (n) => String(n).replace('.', ',');
  function velocitaDetta(byteAlSecondo) {
    const m = (byteAlSecondo * 8) / 1e6;
    return `${m >= 10 ? Math.round(m) : conVirgola(Math.max(0.1, Math.round(m * 10) / 10))} Mbit/s`;
  }
  const msDetti = (ms) => (ms >= 1000 ? `${conVirgola(Math.round(ms / 100) / 10)} secondi` : `${Math.max(1, Math.round(ms))} ms`);
  const NUMERI = ['nessuna', 'una', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci'];
  const cadute = (n) => `${NUMERI[n] || n} ${n === 1 ? 'caduta' : 'cadute'}`;
  const maiuscola = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  function durata(s) {
    if (s < 90) return `${s} secondi`;
    if (s < 90 * 60) return `${Math.round(s / 60)} minuti`;
    const ore = Math.round(s / 3600);
    return ore < 48 ? `${ore} ore` : `${Math.round(ore / 24)} giorni`;
  }

  // Di chi è il guasto e perché non si cambia, mentre la rete in uso va male.
  function fraseGuasto(d) {
    if (!d) return '';
    if (d.motivo === 'linea') return 'Internet non arriva: il Wi-Fi funziona, è ferma la linea';
    if (d.motivo === 'nomi') return 'I siti non si aprono: il Wi-Fi funziona, ma il router non trova i loro indirizzi';
    const cosa = { muta: 'Non risponde', viene: 'Instabile', debole: 'Segnale debole', scatti: 'Va a scatti', lenta: 'Lenta' }[d.motivo];
    const perche = {
      chiamata: 'Non cambio mentre usi il microfono', scelta: 'Non cambio: l\'hai scelta tu', scarico: 'Non cambio: un download ricomincerebbe da zero',
    }[d.fermo];
    if (perche) return `${cosa}. ${perche}`;
    if (d.motivo === 'debole' && d.fermo === 'nessuna') return 'Segnale debole: avvicinati al router';
    return cosa;
  }
  const FRASI = { instabile: 'Instabile', peggio: 'Oggi più lenta del solito', lenta: 'Lenta' };
  const frase = (r, ora, opz) => FRASI[giudizio(r, ora, opz)] || '';

  // I numeri che reggono la frase, con un confronto.
  function numeri(r, ora) {
    if (!r) return '';
    const s = solito(r, ora);
    const a = r.adesso && r.adesso.k === chiaveOra(ora) ? medie(r.adesso) : null;
    const out = [];
    const quando = s && s.questaOra ? ' a quest\'ora' : '';
    if (s && a && s.vel && a.vel) out.push(`Di solito ${velocitaDetta(s.vel)}${quando}, adesso ${velocitaDetta(a.vel)}.`);
    if (s && a && s.ms !== null && a.ms !== null && a.n >= 5) out.push(`Di solito risponde in ${msDetti(s.ms)}${quando}, adesso in ${msDetti(a.ms)}.`);
    const perse = a && a.n >= BASTANO ? a : s;
    if (perse && perse.persi >= 0.01) out.push(`${Math.round(perse.persi * 100)} risposte perse su 100.`);
    const c = caduteDa(r, ora, ORA);
    const sett = caduteDa(r, ora, 7 * GIORNO);
    if (c) out.push(`${maiuscola(cadute(c))} nell'ultima ora.`);
    else if (sett) out.push(`${maiuscola(cadute(sett))} negli ultimi sette giorni.`);
    return out.join(' ');
  }

  const MOTIVI = {
    muta: (n, da) => `${n} non rispondeva da ${da}`, linea: (n, da) => `da ${n} Internet non arrivava da ${da}`,
    nomi: (n, da) => `con ${n} i siti non si aprivano da ${da}`, viene: (n, da) => `con ${n} Internet andava e veniva da ${da}`,
    debole: (n) => `il segnale di ${n} era troppo debole`, scatti: (n, da) => `${n} andava a scatti da ${da}`, lenta: (n, da) => `${n} era lenta da ${da}`,
  };
  const percheCambio = (c, nome) => (MOTIVI[c.motivo] || MOTIVI.lenta)(nome(c.da), durata(c.daS));
  function fraseCambio(c, nome) {
    const p = percheCambio(c, nome);
    return c.esito === 'tornata' ? `Provata ${nome(c.a)} perché ${p}: andava peggio, sono tornato indietro` : `Da ${nome(c.da)} a ${nome(c.a)}: ${p}`;
  }

  function orePeggiori(r) {
    const t = Object.keys(r.ore).reduce((a, k) => unisci(a, r.ore[k]), secchio());
    const m = medie(t);
    const ore = Object.keys(r.ore).map(Number).filter((h) => {
      const x = medie(r.ore[h]);
      return x.n >= BASTANO && ((m.ms !== null && x.ms !== null && x.ms > 100 && x.ms > 1.5 * m.ms) || (x.persi >= 0.05 && x.persi > 1.5 * m.persi));
    }).sort((a, b) => a - b);
    if (!ore.length) return '';
    const tratti = [];
    for (const h of ore) { const u = tratti[tratti.length - 1]; if (u && u[1] === h) u[1] = h + 1; else tratti.push([h, h + 1]); }
    // «Dalle 23 all'1» è un tratto solo.
    if (tratti.length > 1 && tratti[0][0] === 0 && tratti[tratti.length - 1][1] === 24) tratti[tratti.length - 1][1] = tratti.shift()[1];
    const a = (h) => (h % 24 === 1 ? 'all\'1' : h % 24 === 0 ? 'a mezzanotte' : `alle ${h % 24}`);
    const da = (h) => (h === 1 ? 'dall\'1' : h === 0 ? 'da mezzanotte' : `dalle ${h}`);
    return tratti.map(([x, y]) => `${da(x)} ${a(y)}`).join(', ');
  }

  // «Come va» una rete, a righe { k, v, spiega? }; `mai` se non si è mai misurata. `nome`: nome vero → nome mostrato.
  function comeVa(sto, nomeRete, ora, nome) {
    const r = sto.reti[nomeRete];
    const cambi = sto.cambi.filter((c) => c.da === nomeRete || c.a === nomeRete).slice(-3).reverse();
    const tutto = r ? medie([...Object.values(r.ore), ...(r.adesso ? [r.adesso] : [])].reduce((a, b) => unisci(a, b), secchio())) : null;
    if (!tutto || (!tutto.n && !tutto.vel && !r.cadute.length)) return { mai: true, righe: [], cambi: cambi.map((c) => ({ ora: c.ora, testo: fraseCambio(c, nome) })) };
    const sett = caduteDa(r, ora, 7 * GIORNO);
    return {
      mai: false,
      righe: [
        { k: 'Velocità', v: tutto.vel ? velocitaDetta(tutto.vel) : '–', spiega: tutto.vel ? 'Quanto scende al secondo quando scarichi qualcosa di grosso. 25 Mbit/s bastano per un film in 4K.' : 'Non misurata: si vede solo quando scarichi qualcosa di grosso, e Filo non consuma dati per provarla.' },
        { k: 'Risposta', v: tutto.ms !== null ? msDetti(tutto.ms) : '–', spiega: 'Quanto aspetta una richiesta prima che Internet risponda, in millesimi di secondo. Sotto 50 è pronta, sopra 400 si sente lenta.' },
        { k: 'Risposte perse', v: tutto.persi !== null ? `${conVirgola(Math.round(tutto.persi * 1000) / 10)} su 100` : '–', spiega: 'Le richieste rimaste senza risposta. Quando sono tante, video e chiamate vanno a scatti.' },
        { k: 'Cadute', v: sett ? `${sett} negli ultimi sette giorni` : 'nessuna negli ultimi sette giorni', spiega: 'Le volte che la rete ha smesso di funzionare mentre la usavi.' },
        { k: 'Ore peggiori', v: orePeggiori(r) || '–', spiega: 'Le ore del giorno in cui va peggio delle altre.' },
      ],
      cambi: cambi.map((c) => ({ ora: c.ora, testo: fraseCambio(c, nome) })),
    };
  }

  global.SN_RETE_MIGLIORE = {
    LIMITI, LENTA_MS, NON_RIPROVARE_MS, NON_TORNARE_MS, normalizza, nuovo, segui, vieneEVa, riassunto, motivoDi, decidi, scegli, vietata, velocitaNota, piuVeloce,
    routerDiTelefono, fisicoACaso, esitoProva, perNome, ha, ripreso, senzaStorico, vuoto, registra, registraVelocita, registraCaduta, registraCambio, solito, rete, durata,
    frase, fraseGuasto, numeri, percheCambio, fraseCambio, comeVa, velocitaDetta,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
