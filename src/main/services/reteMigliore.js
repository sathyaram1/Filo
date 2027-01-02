// Il cambio automatico della rete Wi-Fi e lo storico (#4309), dal vivo: misura la rete in uso, chiede alle regole
// (src/shared/reteMigliore.js) se va male e dove andare, cambia, controlla, torna indietro. Le letture vere le fa
// reteMiglioreComputer.js; le prove danno un computer finto: tests/unit/reteMigliore.test.mjs.
'use strict';

const R = () => globalThis.SN_RETE_MIGLIORE;

// A riposo un indirizzo Internet ogni 10 secondi e il router ogni 20 (se Internet risponde, risponde anche lui): circa
// 200 KB in un'ora. Quando va male, o dopo un cambio, ogni 2 secondi; in chiamata ogni 3: lì per accorgersene sono 6.
const RIPOSO_MS = 10_000;
const ROUTER_MS = 20_000;
const FITTO_MS = 2_000;
const CHIAMATA_MS = 3_000;
const MIC_MS = 60_000;
const MIC_FITTO_MS = 10_000;
const ELENCO_MS = 60_000;
const CONSUMO_MS = 10 * 60_000;
// Un cambio visto da fuori: dopo un risveglio, o con la rete di prima giù da un pezzo, l'ha scelto il sistema.
const RISVEGLIO_MS = 60_000;
const GIU_DA_SOLA_MS = 20_000;
const CADUTA_MS = 5_000;
const ASSESTA_MS = 5_000;
const ASSESTA_PROVA_MS = 12_000;
const FRASE_DOPO_MS = 10_000;
const RITORNO_TACE_MS = 60_000;
const SALVA_OGNI_MS = 5 * 60_000;
// Una raffica corta non dice la velocità: due finestre di fila, e da 250 KB al secondo in su.
const RAFFICA = 250 * 1024;
const MOTIVO_AVVISO_MS = 2 * 60_000;

const stesso = (n) => n;

/** `pc`: il computer, vero o finto. `passo()` si chiama quanto si vuole: fa qualcosa solo quando è ora. */
function creaRegia(pc) {
  const ferme = {};
  let dati = null;
  let caricamento = null;
  let sporco = false;
  let salvato = 0;
  let imp = { cfg: R().normalizza({}), escluse: {} };
  // La rete in uso: { nome, da, firma, st, router, ... }; null col cavo, senza Wi-Fi o senza il suo nome.
  let con = null;
  let persa = null;
  let svegliato = 0;
  let prossimo = 0;
  let lettoRouter = 0;
  let giro = 0;
  let mic = { ora: -Infinity, si: false };
  let elenco = { ora: -Infinity, reti: null, volo: null };
  let consumo = { ora: -Infinity, nomi: [], volo: null };
  let prova = null;
  let inCambio = false;
  let tornata = -Infinity;
  let ultimoCambio = null;
  let raffica = 0;
  let occupato = false;
  let fraseVista = '';
  // Quante volte l'utente ha scelto una rete: un cambio cominciato prima della sua scelta non la smentisce.
  let aMano = 0;

  const ora = () => pc.ora();
  async function carica() {
    if (dati) return dati;
    if (!caricamento) {
      caricamento = Promise.resolve().then(() => pc.carica()).catch(() => null).then((d) => {
        const v = d && typeof d === 'object' ? d : {};
        const sto = v.sto && typeof v.sto === 'object' ? v.sto : {};
        dati = { sto: { reti: { ...(sto.reti || {}) }, cambi: Array.isArray(sto.cambi) ? sto.cambi : [] },
          scelta: typeof v.scelta === 'string' ? v.scelta : null, torna: v.torna || null, lasciate: { ...(v.lasciate || {}) } };
        return dati;
      });
    }
    return caricamento;
  }
  async function salvaAdesso() {
    if (!dati) return;
    sporco = false;
    salvato = ora();
    try { await pc.salva(dati); } catch (_) { sporco = true; }
  }
  const segna = () => { sporco = true; };

  // ── La rete in uso ──

  function nuova(nome, firma, t) {
    con = { nome, da: t, firma, st: R().nuovo(), router: null, routerVisto: false, cercato: false, sondaOk: false, web: false, fermo: null, caduta: false, regData: 0, segnale: null };
    lettoRouter = 0;
    raffica = 0;
    prossimo = t;
    elenco = { ...elenco, ora: -Infinity };
    if (dati.scelta && dati.scelta !== nome) { dati.scelta = null; segna(); }
    if (dati.torna && dati.torna.a !== nome) { dati.torna = null; segna(); }
  }

  // Una rete diversa che non ha scelto Filo: l'ha scelta l'utente dal sistema, salvo che quella di prima fosse giù.
  function daFuori(nome, firma, t) {
    const prima = con ? { nome: con.nome, giu: con.st.mortoDa !== null && t - con.st.mortoDa > GIU_DA_SOLA_MS } : persa && { nome: persa.nome, giu: t - persa.da > GIU_DA_SOLA_MS };
    nuova(nome, firma, t);
    if (!prima || prima.nome === nome || prima.giu || t - svegliato < RISVEGLIO_MS) return;
    dati.scelta = nome;
    dati.lasciate[prima.nome] = t;
    segna();
  }

  function segnaCaduta(c, t) {
    if (c.caduta || !imp.cfg.storico) return;
    c.caduta = true;
    R().registraCaduta(dati.sto, c.nome, t);
    segna();
  }

  function guardaRete(t) {
    const r = pc.rete();
    const firma = pc.schede().firma;
    if (con && firma !== con.firma && !prova) {
      con.firma = firma;
      con.router = null; con.routerVisto = false; con.cercato = false; con.sondaOk = false; con.web = false;
      con.letta = t;
      if (pc.rileggi) pc.rileggi();
    }
    // Il nome arriva dopo il collegamento: finché la lettura è di prima, vale la rete che si sapeva.
    const letto = pc.letto ? pc.letto() : Infinity;
    if (con && t - con.da < (prova ? ASSESTA_PROVA_MS : ASSESTA_MS)) return;
    if (con && letto < Math.max(con.da, con.letta || 0) && t - Math.max(con.da, con.letta || 0) < 15_000) return;
    const nome = r && r.online !== false && r.tipo === 'wifi' ? r.nome || null : null;
    if (nome) {
      if (con && con.nome === nome) { persa = null; return; }
      if (persa && persa.nome === nome && !con) { if (!persa.voluta && t - persa.da >= CADUTA_MS) segnaCaduta(persa, t); }
      daFuori(nome, firma, t);
      persa = null;
      return;
    }
    // La rete nuova che non dà Internet può restare senza nome: la prova continua, e fa tornare indietro.
    if (con && prova && !(r && (r.wifiSpento || (r.online !== false && r.tipo && r.tipo !== 'wifi')))) return;
    if (con) {
      persa = { nome: con.nome, da: t, caduta: con.caduta, voluta: !(r && r.online === false && !r.wifiSpento) };
      con = null;
      prova = null;
    }
  }

  // ── Le misure ──

  const sospetta = (l) => (l.router && !l.router.ok) || l.internet.some((x) => !x.ok || (x.ms !== null && x.ms > R().LENTA_MS));
  async function internet(c, quante) {
    if (c.web) return [await pc.web()];
    const l = await pc.internet(quante, giro++);
    if (l.some((x) => x.ok)) c.sondaOk = true;
    // Dove il filtro di un'azienda ferma le sonde, Internet risponde solo a chi passa dalla porta delle pagine.
    else if (!c.sondaOk && quante > 1 && pc.web) {
      const w = await pc.web();
      if (w.ok) { c.web = true; return [w]; }
    }
    return l;
  }
  async function routerDi(c) {
    if (!c.cercato) {
      c.cercato = true;
      const g = await pc.trovaRouter();
      c.router = g && g.ip ? g : null;
      if (c.router && imp.cfg.storico) {
        const r = R().rete(dati.sto, c.nome);
        if (g.fisico) r.router = g.fisico;
        if (R().routerDiTelefono(g.ip)) r.telefono = true;
      }
      c.telefono = !!(c.router && R().routerDiTelefono(g.ip));
    }
    if (!c.router) return null;
    const r = await pc.router(c.router.ip);
    if (r.ok) c.routerVisto = true;
    // Un router che non risponde mai a nessuna porta non è guasto: non si sa.
    return r.ok || c.routerVisto ? r : null;
  }

  async function misura(c, t, fitto) {
    const conRouter = fitto || t - lettoRouter >= ROUTER_MS || mic.si;
    const [router, primi, traffico] = await Promise.all([
      conRouter ? routerDi(c) : null, internet(c, fitto ? 3 : 1), pc.traffico(fitto || mic.si)]);
    const l = { router, internet: primi, traffico, segnale: pc.segnale ? pc.segnale() : null };
    if (conRouter) lettoRouter = t;
    // Un indirizzo solo che tace non vuol dire niente: prima di dirlo si chiede agli altri, e al router.
    if (!fitto && sospetta(l)) [l.internet, l.router] = await Promise.all([internet(c, 3), conRouter ? router : routerDi(c)]);
    if (pc.schede().vpn && !(l.router && !l.router.ok)) l.internet = [];
    return l;
  }

  function registra(c, v, l, t) {
    if (!imp.cfg.storico) return;
    if (v.quante && t - c.regData >= INTERNET_MS - 500) { c.regData = t; R().registra(dati.sto, c.nome, v, t); segna(); }
    const b = typeof l.traffico === 'number' ? l.traffico : 0;
    if (b >= RAFFICA && raffica >= RAFFICA) { R().registraVelocita(dati.sto, c.nome, Math.max(b, raffica), t); segna(); }
    raffica = b;
    if (c.st.mortoDa !== null && t - c.st.mortoDa >= CADUTA_MS) segnaCaduta(c, t);
    else if (c.st.maleDa === null) c.caduta = false;
  }

  async function guardaMicrofono(t, fitto) {
    if (t - mic.ora < (fitto ? MIC_FITTO_MS : MIC_MS)) return;
    const prima = mic.si;
    mic = { ora: t, si: (await pc.microfono()) === true };
    // Una chiamata appena cominciata: l'alternativa si prepara adesso, perché al bisogno ci sono sei secondi.
    if (mic.si && !prima && con && imp.cfg.attivo) { prepara(t); leggiConsumo(t); }
  }
  function prepara(t, vecchio = ELENCO_MS) {
    if (elenco.volo || t - elenco.ora < vecchio) return elenco.volo;
    elenco.volo = Promise.resolve().then(() => pc.elenco()).catch(() => null).then((l) => { elenco = { ora: ora(), reti: Array.isArray(l) ? l : elenco.reti, volo: null }; });
    return elenco.volo;
  }
  function leggiConsumo(t) {
    if (consumo.volo || t - consumo.ora < CONSUMO_MS) return consumo.volo;
    consumo.volo = Promise.resolve().then(() => pc.consumo()).catch(() => null).then((l) => { consumo = { ora: ora(), nomi: Array.isArray(l) ? l : null, volo: null }; });
    return consumo.volo;
  }

  // ── Il cambio, la prova, il ritorno ──

  const contesto = () => ({
    attuale: con.nome, elenco: elenco.reti || [], sto: dati.sto, escluse: imp.escluse, consumo: consumo.nomi || [], ferme, lasciate: dati.lasciate,
    sceltaAMano: dati.scelta === con.nome, inChiamata: mic.si, scaricoDaCapo: pc.scaricoDaCapo() === true,
  });

  // 'si' | 'no' | 'superato': intanto l'utente ha scelto una rete lui, e vale la sua.
  async function passaA(nome) {
    const v = (elenco.reti || []).find((x) => x.nome === nome) || { nome };
    const scelte = aMano;
    const vale = () => aMano === scelte;
    inCambio = true;
    try {
      const r = await pc.collega(nome, v, vale).catch(() => null);
      if (!vale()) return 'superato';
      if (!r || !r.ok) return 'no';
      nuova(nome, pc.schede().firma, ora());
      return 'si';
    } finally { inCambio = false; prossimo = ora(); }
  }

  async function cambia(d) {
    const da = con.nome;
    const prima = R().riassunto(con.st.ultime);
    const c = { ora: ora(), da, a: d.cambia.nome, motivo: d.motivo, daS: d.daS };
    const scelta = dati.scelta === da;
    const esito = await passaA(c.a);
    if (esito === 'superato') return;
    ultimoCambio = c;
    R().registraCambio(dati.sto, c);
    segna();
    if (esito === 'no') { await torna(c, scelta); return; }
    dati.torna = c;
    ferme[da] = ora() + R().NON_TORNARE_MS;
    prova = { inizio: ora(), prima, letture: [], cambio: c, scelta, portale: null };
    pc.cambiato({ tipo: 'cambio', cambio: c });
    await salvaAdesso();
  }
  async function torna(c, scelta) {
    prova = null;
    c.esito = 'tornata';
    ferme[c.a] = ora() + R().NON_RIPROVARE_MS;
    delete ferme[c.da];
    tornata = ora();
    const esito = await passaA(c.da);
    tornata = ora();
    if (esito === 'superato') return;
    dati.torna = null;
    if (scelta && esito === 'si') dati.scelta = c.da;
    pc.cambiato({ tipo: 'ritorno', cambio: c });
    await salvaAdesso();
  }

  async function inProva(v, t) {
    const p = prova;
    if (con.telefono) return torna(p.cambio, p.scelta);
    if (v.misurata) p.letture.push({ persi: v.persi, ms: v.ms, male: v.male, senzaInternet: v.senzaInternet });
    // Una pagina d'accesso davanti: senza rispondere a lei Internet non c'è, e Filo non apre schede da solo.
    if (p.portale === null && v.misurata && !v.senzaInternet) p.portale = !!(await pc.portale().catch(() => null));
    if (prova !== p) return null;
    const e = R().esitoProva(p, t, { portale: p.portale === true });
    if (e === 'torna') return torna(p.cambio, p.scelta);
    if (e === 'tieni') prova = null;
    return null;
  }

  async function decidi(t) {
    const d = R().decidi(con.st, t, imp.cfg, contesto());
    con.fermo = d && d.fermo ? d : null;
    if (!d) return;
    if (d.fermo) {
      // Senza un'alternativa la si cerca quando serve davvero, non a ogni richiesta lenta.
      if (d.fermo !== 'scelta' && !(d.fermo === 'chiamata' && con.st.mutoDa === null)) prepara(t);
      if (d.fermo === 'nessuna' && elenco.volo) { await elenco.volo; }
      return;
    }
    // Prima di staccare: una chiamata appena cominciata, e se quella rete si paga a consumo.
    if (!mic.si && mic.ora < t) { mic = { ora: t, si: (await pc.microfono()) === true }; if (mic.si) { prossimo = t; return; } }
    if (t - consumo.ora >= CONSUMO_MS) await leggiConsumo(t);
    // Se il computer non dice quali reti si pagano a consumo, non si rischia.
    if (!consumo.nomi) { con.fermo = { fermo: 'nessuna', motivo: d.motivo }; return; }
    if (consumo.nomi.includes(d.cambia.nome)) return;
    await cambia(d);
  }

  // ── Un passo ──

  async function passo() {
    if (occupato || ora() < prossimo) return;
    occupato = true;
    try {
      const t = ora();
      imp = await pc.impostazioni();
      await carica();
      if (!imp.cfg.attivo && !imp.cfg.storico) { con = null; prossimo = t + RIPOSO_MS; return; }
      const via = pc.presente() !== true;
      if (via) { await guardaMicrofono(t, false); if (!mic.si) { if (con) con.st = R().nuovo(); prossimo = t + RIPOSO_MS; return; } }
      guardaRete(t);
      if (!con) { prossimo = t + FITTO_MS; return; }
      const c = con;
      const fitto = !!prova || c.st.maleDa !== null;
      if (!via) await guardaMicrofono(t, fitto);
      const l = await misura(c, t, fitto);
      if (con !== c || inCambio) return;
      const s = R().solito(dati.sto.reti[c.nome], t);
      if (l.segnale === null && elenco.reti && t - elenco.ora < 2 * ELENCO_MS) { const v = elenco.reti.find((x) => x.nome === c.nome); if (v && typeof v.segnale === 'number') l.segnale = v.segnale; }
      const v = R().segui(c.st, l, t, { solito: s ? s.ms : null });
      registra(c, v, l, t);
      if (prova) await inProva(v, t);
      else if (imp.cfg.attivo) await decidi(t);
      else c.fermo = c.st.maleDa !== null && v.male ? { fermo: 'spento', motivo: R().motivoDi(v) } : null;
      prossimo = t + (prova || (con && con.st.maleDa !== null) ? FITTO_MS : mic.si ? CHIAMATA_MS : RIPOSO_MS);
      const f = con ? frasi(con.nome, t).frase : '';
      if (f !== fraseVista) { fraseVista = f; if (pc.fraseCambiata) pc.fraseCambiata(); }
      if (sporco && t - salvato >= SALVA_OGNI_MS) await salvaAdesso();
    } finally { occupato = false; }
  }

  // ── Cosa si dice ──

  function frasi(nome, t) {
    if (!dati) return { frase: '', hover: '' };
    const r = dati.sto.reti[nome];
    const mia = con && con.nome === nome;
    if (mia && con.fermo && con.st.maleDa !== null && t - con.st.maleDa >= FRASE_DOPO_MS) return { frase: R().fraseGuasto(con.fermo), hover: R().numeri(r, t) };
    // Mentre va male senza che si sappia ancora perché, non si dice che va come al solito.
    const frase = imp.cfg.storico ? R().frase(r, t, { attiva: mia }) : '';
    return { frase, hover: frase ? R().numeri(r, t) : '' };
  }

  /** Ciò che la riga di una rete mostra in più: { frase, hover, torna }. `nomeDi`: nome vero → nome mostrato. */
  function perLaHome(nome, nomeDi = stesso) {
    const c = dati && dati.torna && con && con.nome === nome && dati.torna.a === nome ? dati.torna : null;
    const perche = c ? R().percheCambio(c, nomeDi) : '';
    return { ...frasi(nome, ora()), torna: c ? { nome: c.da, perche: perche.charAt(0).toUpperCase() + perche.slice(1) } : null };
  }

  const comeVa = (nome, nomeDi = stesso) => R().comeVa(dati ? dati.sto : R().vuoto(), nome, ora(), nomeDi);

  /** Per chi chiede in chat: com'è adesso la rete in uso, cosa ha fatto Filo e perché, come vanno le reti date. */
  function perLaChat(nomi, nomeDi = stesso) {
    const t = ora();
    const di = (n) => {
      const v = comeVa(n, nomeDi);
      return { rete: n, adesso: frasi(n, t).frase || null, ...(v.mai ? { mai: true } : Object.fromEntries(v.righe.map((x) => [x.k, x.v]))) };
    };
    return {
      attivo: imp.cfg.attivo, inUso: con ? con.nome : null, inChiamata: mic.si, sceltaAMano: !!(con && dati && dati.scelta === con.nome),
      guasto: con && con.fermo && con.st.maleDa !== null ? { ...con.fermo, daS: Math.round((t - con.st.maleDa) / 1000), frase: R().fraseGuasto(con.fermo) } : null,
      bene: con && con.st.v && !con.st.v.male && con.st.maleDa === null ? { ms: con.st.v.ms } : null,
      reti: nomi.map(di), tornaA: dati && dati.torna ? dati.torna.da : null,
      cambi: dati ? dati.sto.cambi.slice(-5).reverse().map((c) => ({ ora: c.ora, testo: R().fraseCambio(c, nomeDi) })) : [],
    };
  }

  // ── Ciò che fa l'utente ──

  /** Collegata dall'utente (app, chat, «Torna a …»): Filo non la cambia finché risponde, e non torna da sola all'altra. */
  async function sceltaAMano(nome, da) {
    await carica();
    const prima = da || (con && con.nome);
    aMano += 1;
    prova = null;
    nuova(nome, pc.schede().firma, ora());
    dati.scelta = nome;
    dati.torna = null;
    delete dati.lasciate[nome];
    delete ferme[nome];
    if (prima && prima !== nome) dati.lasciate[prima] = ora();
    await salvaAdesso();
  }

  /** Toglie lo storico di una rete, o di tutte senza nome; ciò che torna serve a rimetterlo. */
  function cancella(nome = null) {
    if (!dati) return null;
    const via = { nome, reti: {}, cambi: dati.sto.cambi, scelta: dati.scelta };
    for (const n of nome ? [nome] : Object.keys(dati.sto.reti)) if (dati.sto.reti[n]) { via.reti[n] = dati.sto.reti[n]; delete dati.sto.reti[n]; }
    dati.sto.cambi = nome ? via.cambi.filter((c) => c.da !== nome && c.a !== nome) : [];
    segna();
    salvaAdesso();
    return via;
  }
  function rimetti(via) {
    if (!dati || !via) return false;
    Object.assign(dati.sto.reti, via.reti);
    const nuovi = dati.sto.cambi.filter((c) => !via.cambi.some((x) => x.ora === c.ora));
    dati.sto.cambi = [...via.cambi, ...nuovi];
    segna();
    salvaAdesso();
    return true;
  }
  /** La rete dimenticata dal computer: via anche il suo storico, senza ritorno. */
  async function dimenticata(nome) {
    await carica();
    cancella(nome);
    delete dati.lasciate[nome];
    await salvaAdesso();
  }

  return {
    passo, perLaHome, comeVa, perLaChat, sceltaAMano, cancella, rimetti, dimenticata, salvaAdesso, carica,
    prossimo: () => prossimo,
    svegliato: () => { svegliato = ora(); persa = null; if (con) con.st = R().nuovo(); },
    conosciute: () => Object.keys(dati ? dati.sto.reti : {}),
    // Perché Filo non passa mai da solo a questa rete, oltre al divieto dell'utente; '' se può.
    maiDaSola: (voce) => R().vietata(voce, dati ? dati.sto : R().vuoto(), { consumo: consumo.nomi || [] }),
    daSalvare: () => (sporco ? dati : null),
    inCambio: () => inCambio,
    taciSimbolo: () => inCambio || ora() - tornata < RITORNO_TACE_MS,
    // Il simbolo uscito adesso è di un cambio fatto da Filo.
    haAppenaCambiato: () => !!ultimoCambio && ora() - ultimoCambio.ora < MOTIVO_AVVISO_MS,
    // La pagina d'errore: Filo sta per spostarsi da una rete che non dà Internet.
    staPerCambiare: () => !!(imp.cfg.attivo && con && con.st.mortoDa !== null && (inCambio || (con.fermo && con.fermo.fermo === 'aspetta' && dati && (elenco.reti || []).length
      && R().scegli(elenco.reti, { ...contesto(), v: con.st.v, ora: ora() })))),
  };
}

module.exports = { creaRegia };
