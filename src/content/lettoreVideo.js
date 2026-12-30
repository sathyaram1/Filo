// Il lettore video di Filo (#3491): veste il documento che Chromium apre per un file video, del computer o da un link.
// La scheda resta all'indirizzo del video; qui ci sono i comandi, il pezzo da ripetere, le proposte, i tasti. Le regole
// senza schermo stanno in src/shared/lettoreVideo.js, i pezzi in lettoreBarra, lettorePannelli e colonnaStrumenti.
// patterns/il-lettore-video-e-la-scheda-del-video-vestita.md

(function (global) {
  'use strict';

  if (window.top !== window || !/^video\//i.test(document.contentType || '')) return;

  const L = global.SN_LETTORE_VIDEO;
  const UI = global.SN_FILO_UI;
  const { MSG } = global.SN_MSG;
  const Menu = () => global.SN_MENU;
  const Popup = () => global.SN_POPUP;
  const Azioni = () => global.SN_ACTIONS;
  const { el } = global.SN_LETTORE_PANNELLI;
  const avvio = global.__snVideoInAttesa || { lascia() {} };

  const FERMO_MS = 2000;
  const SALVA_MS = 5000;
  const CORTO_S = 5;
  const LUNGO_S = 10;
  const COLONNA_PX = 56;
  const LATO_MIN_PX = 300;
  const PEZZO_INTORNO_S = 5;

  const op = (nome, dati = {}) => Promise.resolve(chrome.runtime.sendMessage({ type: MSG.LETTORE_VIDEO, op: nome, ...dati })).catch(() => null);

  const v = document.querySelector('video');
  if (!v) { avvio.lascia(); return; }

  // I tasti si prendono adesso e non quando risponde il main: chi li prende per primo vince, e il Ctrl+Z di content.js
  // porterebbe via dal video invece di annullare.
  let suTasto = null;
  window.addEventListener('keydown', (e) => { if (suTasto) suTasto(e); }, true);

  op('apri').then((r) => {
    if (!r || !r.ok || !r.attivo) { avvio.lascia(true); return; }
    try { monta(r); } catch (e) { console.error('[Filo video]', e); avvio.lascia(true); }
  });

  function monta(info) {
    const originale = String(v.currentSrc || location.href);
    v.controls = false;
    v.__filoLettore = true;
    v.preservesPitch = true;
    // Il documento del browser parte da sé appena può, anche dietro: da qui parte solo se lo dice il main.
    v.autoplay = false;
    v.pause();
    avvio.lascia();

    // ── Lo stato ───────────────────────────────────────────────────────────
    const s = { velocita: 1, specchio: false, ruota: 0, pezzo: null, pausa: 0, pezzi: [] };
    let giri = 0;            // quante volte il pezzo ha già girato
    let pezzoSalvato = false;
    let copiaTenuta = false;
    let salti = [];
    let tratto = null;
    let fps = 30;
    let copia = null;        // lo stato della copia di lavoro
    let vuole = null;        // il punto chiesto mentre la copia non ci è ancora arrivata
    let guasto = false;
    let soloAudio = false;   // un memo vocale: si sente, e tutto ciò che vuole un'immagine non c'è
    let pesoWeb = 0;
    let nonProporre = [...info.nonProporre];
    const annulli = [];

    let misurata = 0;
    const durata = () => {
      if (copia && !copia.pronta && copia.durata) return copia.durata;
      return Number.isFinite(v.duration) && v.duration > 0 ? v.duration : (copia && copia.durata) || misurata;
    };
    // Il registratore di un browser non scrive nel file quanto dura: un video nascosto va alla fine, e la durata si sa.
    let sonda = null;
    function misuraDurata() {
      if (sonda || v.duration !== Infinity) return;
      sonda = document.createElement('video');
      sonda.muted = true;
      sonda.preload = 'metadata';
      sonda.addEventListener('loadedmetadata', () => { sonda.currentTime = Number.MAX_SAFE_INTEGER; }, { once: true });
      sonda.addEventListener('durationchange', () => {
        if (!Number.isFinite(sonda.duration) || misurata) return;
        misurata = sonda.duration;
        sonda.removeAttribute('src');
        sonda.load();
        if (fotogrammi) { fotogrammi.chiudi(); fotogrammi = null; }
        aggiorna();
        rifaiProposte();
        preparaFigurine();
      });
      sonda.src = originale;
    }
    const stato = () => ({ t: vuole ?? v.currentTime, durata: durata(), velocita: s.velocita, specchio: s.specchio, ruota: s.ruota, pezzo: completo() ? s.pezzo : null, pausa: s.pausa, pezzi: s.pezzi });
    const completo = () => !!(s.pezzo && s.pezzo.a != null);

    // ── I fotogrammi ───────────────────────────────────────────────────────
    let sorgenteFoto = info.dalWeb ? originale.replace(/#.*$/, '') : info.pulito;
    let fotogrammi = null;
    const Foto = global.SN_LETTORE_FOTOGRAMMI;
    const foto = () => {
      if (guasto || soloAudio || !sorgenteFoto || (copia && !copia.pronta)) return null;
      if (!fotogrammi) fotogrammi = Foto.crea({ sorgente: () => sorgenteFoto, durata });
      return fotogrammi;
    };
    const figurine = () => (info.figurine ? foto() : null);
    const comeSiVede = (tela) => Foto.conModifiche(tela, { ruota: s.ruota, specchia: s.specchio });

    // ── La pagina ──────────────────────────────────────────────────────────
    const stile = new CSSStyleSheet();
    stile.replaceSync(`html, body { margin: 0 !important; background: var(--sn-lettore-sfondo, #16120e) !important; overflow: hidden !important; height: 100% !important; }
      video { position: fixed !important; left: 0; top: 0; max-width: none !important; max-height: none !important; margin: 0 !important; outline: none; transform-origin: 50% 50%;
        transition: transform calc(220ms * var(--sn-motion, 1)) cubic-bezier(.3, 0, .2, 1); }
      video::-webkit-media-controls { display: none !important; }
      html.lv-fermo { cursor: none !important; } html.lv-fermo video { cursor: none !important; }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, stile];
    document.title = info.nome || document.title;
    // Il minuto vale adesso: riaperta la scheda, si riparte da dove eri.
    if (info.minuto !== null) { try { history.replaceState(history.state, '', location.href.replace(/#.*$/, '')); } catch (_) {} }

    const { host, radice } = UI.stratoChiuso('position:fixed;inset:0;pointer-events:none;z-index:2147483640;', UI.fogliChiusi(['theme.css', 'lettore.css']));
    const quadro = el('div', 'lv-quadro');
    const basso = el('div', 'lv-basso');
    const sopra = el('div', 'lv-sopra');
    const nota = el('div', 'lv-nota');
    const proposte = el('div', 'lv-proposte');
    const mostraProposta = el('div', 'lv-anteprima');
    const centro = el('div', 'lv-centro');
    const destra = el('div', 'lv-destra');
    nota.hidden = true;
    mostraProposta.hidden = true;
    centro.hidden = true;
    proposte.hidden = true;
    sopra.append(proposte, mostraProposta);

    const uscite = global.SN_LETTORE_USCITE.crea({ op, nota, s, v, info, durata, peso: () => info.peso || Math.max(0, pesoWeb), annulli });
    const { uscita, avvisa, fuoriDallaCopia, pesoDi } = uscite;

    const barra = global.SN_LETTORE_BARRA.crea({
      v, durata, foto: figurine, comeSiVede, vai, play: alterna,
      presa: (si) => { basso.classList.toggle('lv-presa-barra', si); muovi(); },
      pezzo: (p, { fine, prima }) => {
        s.pezzo = p;
        if (!fine) { aggiornaPannello(); return; }
        annulli.push(() => mettiPezzo(prima));
        mettiPezzo(p, { tieniGiri: true });
      },
    });

    // Sul video di un sito non si scrive: la pagina che l'ha aperto legge e riscrive questo documento. Lì è un tasto, e la
    // domanda si scrive nella chat accanto.
    const casella = el('div', 'lv-casella');
    const campo = info.dalWeb ? null : document.createElement('textarea');
    const chat = campo || el('button', '', 'Chiedi a Filo');
    if (campo) {
      campo.rows = 1;
      campo.placeholder = 'Chiedi a Filo';
      campo.setAttribute('aria-label', 'Chiedi a Filo del video');
    }
    casella.append(chat);
    basso.append(sopra, barra.barra, casella);

    const strumenti = L.STRUMENTI.filter((x) => (x.id !== 'pezzo' || info.taglia) && (x.id !== 'mobile' || Azioni().mediaPipAvailable(v)));
    const nomeDi = (id) => aspetto(id).nome || global.SN_PANNELLI_APP.nome('video', id);
    const icone = el('div');
    destra.append(icone);
    quadro.append(basso, destra, nota, centro);
    radice.append(quadro);
    document.documentElement.append(host);
    const colonna = global.SN_COLONNA_STRUMENTI.crea({
      app: 'video', colonna: icone, radice, vale: (e) => e.isTrusted,
      memoria: { stato: info.strumenti, mossa: async ({ op: mossa, id, con }) => ((await op('disponi', { mossa, id, con })) || {}).stato },
      vesti: (b, id) => {
        b.dataset.tip = b.title;
        b.removeAttribute('title');
        if (id) b.dataset.strumento = id; else b.classList.add('lv-piu');
      },
      strumenti: Object.fromEntries(strumenti.map((x) => [x.id, {
        icona: x.icona, clic: () => usa(x.id), pronto: () => !aspetto(x.id).nascosto, acceso: () => !!aspetto(x.id).acceso,
        nome: () => nomeDi(x.id), hover: () => (x.tasto ? `${nomeDi(x.id)} (${x.tasto})` : nomeDi(x.id)),
        ...(x.id === 'velocita' ? { testo: () => scriviVelocita(s.velocita) } : {}),
      }])),
    });

    // ── In vista o no ──────────────────────────────────────────────────────
    let timerFermo = null;
    let vista = null;
    const trattenuto = () => v.paused || guasto || soloAudio || !!(campo && campo.value.trim()) || !!pannello || !!mini || colonna.piuAperto() || barra.trascina() || !!(Menu() && Menu().isOpen());
    function mostra(si) {
      if (vista === si) return;
      vista = si;
      quadro.classList.toggle('lv-via', !si);
      document.documentElement.classList.toggle('lv-fermo', !si);
      if (si) aggiorna();
      disponi();
    }
    function muovi() {
      mostra(true);
      clearTimeout(timerFermo);
      timerFermo = setTimeout(() => { if (trattenuto()) { if (!v.paused) muovi(); } else mostra(false); }, FERMO_MS);
    }

    // Il video riempie la scheda; coi comandi in vista si stringe solo se loro lo coprirebbero. Sempre una trasformazione
    // sola, che la scheda anima senza ridisegnare il video.
    function disponi() {
      const W = window.innerWidth;
      const H = window.innerHeight;
      const vw = v.videoWidth || 16;
      const vh = v.videoHeight || 9;
      const giro = s.ruota % 180 !== 0;
      const [fw, fh] = giro ? [vh, vw] : [vw, vh];
      const pieno = Math.min(W / fw, H / fh);
      const libero = (W - fw * pieno) / 2;
      const lato = libero - COLONNA_PX >= LATO_MIN_PX;
      quadro.classList.toggle('lv-lato', lato);
      basso.style.left = lato ? `${Math.ceil(W - libero)}px` : '0px';
      let k = pieno;
      let x = W / 2;
      let y = H / 2;
      if (vista && !lato) {
        const alto = basso.offsetHeight;
        k = Math.min((W - COLONNA_PX) / fw, (H - alto) / fh);
        if ((W - fw * k) / 2 < COLONNA_PX) x = (W - COLONNA_PX) / 2;
        y = Math.min(H / 2, H - alto - (fh * k) / 2);
      }
      v.style.width = `${vw * pieno}px`;
      v.style.height = `${vh * pieno}px`;
      v.style.transform = `translate(${x - (vw * pieno) / 2}px, ${y - (vh * pieno) / 2}px) scale(${k / pieno})${s.specchio ? ' scaleX(-1)' : ''} rotate(${s.ruota}deg)`;
    }
    const senzaMoto = (fai) => { v.style.transition = 'none'; fai(); void v.offsetWidth; v.style.transition = ''; };

    // ── Andare in giro ─────────────────────────────────────────────────────
    let prossimo = null;
    let ultimoSalto = 0;
    function salta(t) {
      if (copia && !copia.pronta) {
        const fin = v.seekable.length ? v.seekable.end(v.seekable.length - 1) : 0;
        if (t > fin - 0.5) { vuole = t; avvisa(`Quel punto non è ancora pronto: ci arrivo da solo (${copia.percento}%).`); return; }
      }
      vuole = null;
      v.currentTime = t;
    }
    function vai(t, { trascina = false, da = null, conta = true } = {}) {
      const d = durata();
      const meta = Math.max(0, d ? Math.min(t, d - 0.05) : t);
      if (trascina) { if (v.seeking) prossimo = meta; else salta(meta); return; }
      prossimo = null;
      interrompiPausa();
      if (conta) segnaSalto(da ?? v.currentTime, meta);
      salta(meta);
      aggiorna();
    }
    v.addEventListener('seeked', () => { if (prossimo !== null) { const t = prossimo; prossimo = null; salta(t); } });

    // Tre ritorni sullo stesso tratto: si propone di ripeterlo. Più tocchi di freccia di fila sono un ritorno solo.
    function segnaSalto(da, a) {
      const ora = Date.now();
      const ultimo = salti[salti.length - 1];
      if (a < da) {
        if (ultimo && ora - ultimoSalto < 1200) ultimo.a = Math.min(ultimo.a, a); else salti.push({ da, a });
        if (salti.length > 3) salti.shift();
        const nuovo = L.trattoRipetuto(salti);
        if (nuovo) tratto = nuovo;
      }
      ultimoSalto = ora;
      rifaiProposte();
    }

    function alterna() {
      if (guasto) return;
      if (pausaGiro) { interrompiPausa(); salta(s.pezzo.da); avanti(); return; }
      if (v.paused) avanti(); else v.pause();
    }
    const avanti = () => Promise.resolve(v.play()).catch(() => { aggiorna(); muovi(); });
    function fotogrammaAccanto(verso) {
      v.pause();
      vai(v.currentTime + verso / fps, { conta: false });
    }

    // ── Il pezzo che si ripete ─────────────────────────────────────────────
    let pausaGiro = null;
    let ultimoT = 0;
    function interrompiPausa() { if (pausaGiro) { clearTimeout(pausaGiro); pausaGiro = null; } }
    function giro() {
      const t = v.currentTime;
      if (completo() && !v.paused && !v.seeking && ultimoT < s.pezzo.a && t >= s.pezzo.a && t - ultimoT < 2) rifai();
      ultimoT = t;
      if (tratto && !s.pezzo && (t > tratto.a + 60 || t < tratto.da - 60)) { tratto = null; salti = []; rifaiProposte(); }
    }
    function rifai() {
      giri += 1;
      if (giri === 1) rifaiProposte();
      if (!s.pausa) { salta(s.pezzo.da); return; }
      v.pause();
      interrompiPausa();
      pausaGiro = setTimeout(() => { pausaGiro = null; if (completo()) { salta(s.pezzo.da); avanti(); } }, s.pausa * 1000);
    }
    function mettiPezzo(p, { tieniGiri = false } = {}) {
      s.pezzo = p;
      if (!tieniGiri) giri = 0;
      pezzoSalvato = false;
      if (!completo()) interrompiPausa();
      else {
        const uguale = (q) => Math.abs(q.da - p.da) < 0.5 && Math.abs(q.a - p.a) < 0.5;
        s.pezzi = [{ ...p }, ...s.pezzi.filter((q) => !uguale(q))].slice(0, L.PEZZI_MAX);
        ultimoT = Math.min(v.currentTime, p.a - 0.01);
        v.loop = false;
      }
      aggiornaPannello();
      aggiorna();
      rifaiProposte();
      salvaStato();
    }
    // Il primo clic segna l'inizio, il secondo la fine e il pezzo gira, il terzo smette.
    function ripeti() {
      const prima = s.pezzo && { ...s.pezzo };
      const t = v.currentTime;
      annulli.push(() => mettiPezzo(prima));
      if (!s.pezzo) { mettiPezzo({ da: t, a: null }); return; }
      if (completo()) { mettiPezzo(null); return; }
      const [da, a] = t >= s.pezzo.da ? [s.pezzo.da, t] : [t, s.pezzo.da];
      if (!L.pezzoValido({ da, a })) { annulli.pop(); avvisa(L.PEZZO_CORTO); return; }
      mettiPezzo({ da, a });
      vai(da, { conta: false });
      avanti();
    }
    function ripetiTratto(p) {
      const prima = s.pezzo && { ...s.pezzo };
      annulli.push(() => mettiPezzo(prima));
      mettiPezzo({ da: p.da, a: p.a });
      vai(p.da, { conta: false });
      avanti();
    }

    // ── Velocità, specchio, giro ───────────────────────────────────────────
    function cambia(parte) {
      const prima = { velocita: s.velocita, specchio: s.specchio, ruota: s.ruota, pausa: s.pausa };
      annulli.push(() => applica(prima));
      applica(parte);
    }
    function applica(parte) {
      Object.assign(s, parte);
      if ('ruota' in parte) uscite.girato();
      if (v.playbackRate !== s.velocita) { v.defaultPlaybackRate = s.velocita; v.playbackRate = s.velocita; }
      disponi();
      aggiornaPannello();
      aggiorna();
      salvaStato();
    }
    v.addEventListener('ratechange', () => {
      if (v.playbackRate === s.velocita) return;
      const prima = s.velocita;
      s.velocita = v.playbackRate;
      annulli.push(() => applica({ velocita: prima }));
      aggiorna();
      salvaStato();
    });
    const scatto = (verso) => {
      const lista = verso > 0 ? L.VELOCITA : [...L.VELOCITA].reverse();
      return lista.find((x) => (verso > 0 ? x > s.velocita + 0.001 : x < s.velocita - 0.001));
    };
    const scritta = (x) => `${String(Math.round(x * 100) / 100).replace('.', ',')}×`;

    // ── Fotogramma ─────────────────────────────────────────────────────────
    let mini = null;
    let lavora = false;
    async function vicini() {
      const t = v.currentTime;
      const f = foto();
      if (f) { try { const r = await f.vicini(t, fps); if (r && r.lista.length) return r; } catch (_) {} }
      // Mentre la copia di lavoro cresce, o se il secondo video non parte: il fotogramma che si vede, e nessun vicino.
      const c = document.createElement('canvas');
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0);
      c.toDataURL('image/png').slice(0, 5);
      return { lista: [{ t, tela: c }], scelto: 0 };
    }
    const png = (f) => { if (!f.png) f.png = f.tela.toDataURL('image/png'); return f.png; };
    async function copiaFoto(f) {
      const r = await Promise.resolve(chrome.runtime.sendMessage({ type: MSG.COPY_IMAGE_TO_CLIPBOARD, dataUrl: png(f) })).catch(() => null);
      if (!r || !r.ok) Popup().showToast('Non sono riuscito a copiare il fotogramma. Dal tasto destro sull’icona puoi salvarlo.');
      return !!(r && r.ok);
    }
    // Il fotogramma di adesso, con le modifiche fatte: quello della miniatura se è ancora lì.
    async function prendiFoto() {
      if (mini) return mini.foto();
      const { lista, scelto } = await vicini();
      return { t: lista[scelto].t, tela: comeSiVede(lista[scelto].tela) };
    }
    async function fotogramma() {
      if (lavora || guasto) return;
      lavora = true;
      aggiorna();
      try {
        const { lista, scelto } = await vicini();
        const finite = lista.map((f) => ({ t: f.t, tela: comeSiVede(f.tela) }));
        const copiato = await copiaFoto(finite[scelto]);
        if (mini) mini.chiudi();
        mini = global.SN_LETTORE_PANNELLI.miniatura({
          lista: finite, scelto, copiato, copia: copiaFoto,
          apri: modificaFoto,
          trascina: (f) => op('trascina', { dataUrl: png(f), t: f.t }).then(diNo),
          chiusa: () => { mini = null; muovi(); },
        });
        destra.prepend(mini.nodo);
        muovi();
      } catch (_) {
        Popup().showToast('Questo video non lascia prendere i fotogrammi.');
      } finally { lavora = false; aggiorna(); }
    }
    const conFoto = (fai) => async () => { try { await fai(await prendiFoto()); } catch (_) { Popup().showToast('Questo video non lascia prendere i fotogrammi.'); } };
    const diNo = (r) => { if (r && !r.ok && r.frase && !r.annullato) Popup().showToast(r.frase); return r; };
    const salvaFoto = (f, daChat = false) => uscite.salva('foto', { dataUrl: png(f), t: f.t, daChat });
    const modificaFoto = async (f) => { const r = await op('modifica-foto', { dataUrl: png(f), t: f.t }); if (!r || !r.ok) Popup().showToast('La foto non si è aperta. Riprova.'); };
    function trascriviFoto(f) {
      const img = document.createElement('img');
      const r = v.getBoundingClientRect();
      Object.assign(img.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, opacity: '0', pointerEvents: 'none' });
      img.src = png(f);
      UI.mark(img);
      document.documentElement.append(img);
      return img.decode().then(() => Azioni().transcribeImage(img)).finally(() => img.remove());
    }

    // ── Ciò che esce ───────────────────────────────────────────────────────
    let pannello = null;
    const conPeso = (nome, byte) => ({ label: nome, ...(byte ? { shortcut: `circa ${global.SN_NUMERI.byte(byte)}` } : {}) });

    function apriPannello() {
      if (pannello) { chiudiPannello(); return; }
      if (!completo()) {
        const t = v.currentTime;
        const prima = s.pezzo && { ...s.pezzo };
        annulli.push(() => { chiudiPannello(); mettiPezzo(prima); });
        const da = s.pezzo ? Math.min(s.pezzo.da, t) : Math.max(0, t - PEZZO_INTORNO_S);
        mettiPezzo({ da, a: Math.max(da + 0.5, Math.min(durata() || t + PEZZO_INTORNO_S, s.pezzo ? Math.max(s.pezzo.da, t) : t + PEZZO_INTORNO_S)) });
      }
      v.pause();
      if (mini) mini.chiudi();
      colonna.apri(false);
      pannello = global.SN_LETTORE_PANNELLI.pezzo({
        istante: async (t) => { const f = foto(); const c = f && await f.istante(Math.max(0, t)); return c ? comeSiVede(c) : null; },
        cambia: (p) => {
          const d = durata();
          const n = { da: Math.max(0, p.da), a: Math.min(d || p.a, p.a) };
          if (!L.pezzoValido(n)) return;
          const prima = { ...s.pezzo };
          annulli.push(() => mettiPezzo(prima));
          mettiPezzo(n, { tieniGiri: true });
        },
        peso: (p) => pesoDi(p.a - p.da), avviso: fuoriDallaCopia, passo: () => 1 / fps, salva: () => salvaPezzo(),
      });
      destra.prepend(pannello.nodo);
      aggiornaPannello();
      colonna.aggiorna();
      muovi();
    }
    function aggiornaPannello() {
      if (!pannello) return;
      if (completo()) pannello.mostra(s.pezzo); else chiudiPannello();
    }
    function chiudiPannello() { if (!pannello) return; pannello.nodo.remove(); pannello = null; colonna.aggiorna(); muovi(); }

    async function salvaPezzo({ pezzo = s.pezzo, formato = uscita.formato, daChat = false } = {}) {
      // Troppo corto non esce: il pannello resta aperto, coi segni da allontanare.
      if (!L.pezzoValido(pezzo)) { avvisa(L.PEZZO_CORTO); return { ok: false, frase: L.PEZZO_CORTO }; }
      chiudiPannello();
      pezzoSalvato = true;
      rifaiProposte();
      const r = await uscite.salva('esce', { pezzo, formato, modifiche: uscite.daScrivere(), daChat }, { rifai: () => salvaPezzo({ pezzo, formato }) });
      if (!r || !r.ok) { pezzoSalvato = false; rifaiProposte(); }
      return r;
    }
    // Dal web, senza niente da riscrivere, è il file del sito: dove va lo chiede la finestra «Salva con nome».
    const copiaChiede = (m) => info.dalWeb && !Object.keys(m).length;
    async function salvaCopia({ qualita = uscita.qualita, daChat = false, perTenerla = false } = {}) {
      const intatta = perTenerla || soloAudio;
      const m = intatta ? {} : uscite.daScrivere({ qualita });
      const coda = intatta ? '' : fuoriDallaCopia();
      const rimedia = () => { uscita.conModifiche = true; salvaCopia({ qualita }); };
      if (!copiaChiede(m)) return uscite.salva('copia', { modifiche: m, daChat }, { coda, rimedio: 'Metticeli', rimedia });
      copiaTenuta = true;
      rifaiProposte();
      const r = await uscite.salvaDalWeb(coda, rimedia, daChat);
      if (!r.ok) { copiaTenuta = false; rifaiProposte(); }
      return r;
    }

    // ── Gli strumenti ──────────────────────────────────────────────────────
    const pieno = () => document.fullscreenElement === document.documentElement;
    function schermoIntero() {
      const p = pieno() ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      return Promise.resolve(p).then(() => true, () => false);
    }
    const VUOLE_IMMAGINI = new Set(['fotogramma', 'pezzo', 'specchia', 'ruota', 'mobile']);
    function aspetto(id) {
      if (soloAudio && VUOLE_IMMAGINI.has(id)) return { nascosto: true };
      if (id === 'ripeti') return { acceso: !!s.pezzo || v.loop, nome: !s.pezzo ? 'Ripeti un pezzo' : completo() ? 'Smetti di ripetere' : 'Segna la fine del pezzo' };
      if (id === 'velocita') return { testo: scritta(s.velocita), acceso: s.velocita !== 1, nome: 'Velocità' };
      if (id === 'fotogramma') return { nome: lavora ? 'Copio il fotogramma' : 'Copia il fotogramma' };
      if (id === 'pezzo') return { acceso: !!pannello };
      if (id === 'specchia') return { acceso: s.specchio };
      if (id === 'ruota') return { acceso: s.ruota !== 0 };
      if (id === 'intero') return { acceso: pieno(), nome: pieno() ? 'Esci dallo schermo intero' : 'Schermo intero' };
      if (id === 'mobile') return { acceso: Azioni().isMediaInPip(v) };
      return {};
    }
    function usa(id) {
      muovi();
      if (aspetto(id).nascosto) return;
      if (id === 'ripeti') ripeti();
      else if (id === 'velocita') cambia({ velocita: scatto(1) || 1 });
      else if (id === 'fotogramma') fotogramma();
      else if (id === 'pezzo') apriPannello();
      else if (id === 'specchia') cambia({ specchio: !s.specchio });
      else if (id === 'ruota') cambia({ ruota: (s.ruota + 90) % 360 });
      else if (id === 'intero') schermoIntero();
      else if (id === 'mobile') Azioni().toggleMediaPip(v);
      else if (id === 'copia') salvaCopia();
      else if (id === 'condividi') uscite.manda();
    }

    const voce = (label, onClick, extra = {}) => ({ type: 'item', label, onClick, ...extra });
    // `dato`: un'opzione resta scritta, con la sua spunta e il suo peso; solo le azioni diventano icone (menuIcons.js).
    const scelta = (label, si, onClick, extra = {}) => voce(`${si ? '✓ ' : ''}${label}`, onClick, { dato: true, ...extra });
    const RIGA = { type: 'separator' };
    const qualitaPer = (secondi, dopo) => [['normale', 'Qualità del video'], ['massima', 'Qualità massima'], ['leggera', 'Leggero per i messaggi']].map(([q, nome]) => {
      const { label, shortcut } = conPeso(nome, pesoDi(secondi, q));
      return scelta(label, uscita.qualita === q, () => { uscita.qualita = q; aggiornaPannello(); if (dopo) dopo(q); }, { shortcut });
    });
    const conVista = () => (s.velocita !== 1 || s.specchio
      ? [RIGA, scelta('Con velocità e specchio', uscita.conModifiche, () => { uscita.conModifiche = !uscita.conModifiche; aggiornaPannello(); })] : []);
    function voci(id) {
      if (id === 'ripeti') {
        return [
          ...L.PAUSE_RIPETI.map((p) => scelta(p ? `Pausa di ${p} secondi fra i giri` : 'Nessuna pausa fra i giri', s.pausa === p, () => cambia({ pausa: p }))),
          RIGA, scelta('Ripeti tutto il video', v.loop, () => { v.loop = !v.loop; if (v.loop && s.pezzo) { const p = s.pezzo; annulli.push(() => { v.loop = false; mettiPezzo(p); }); mettiPezzo(null); } aggiorna(); }),
          ...(s.pezzi.length ? [RIGA, ...s.pezzi.map((p) => scelta(`Da ${L.tempo(p.da)} a ${L.tempo(p.a)}`, completo() && Math.abs(s.pezzo.da - p.da) < 0.01, () => ripetiTratto(p)))] : []),
        ];
      }
      if (id === 'velocita') return L.VELOCITA.map((x) => scelta(scritta(x), Math.abs(x - s.velocita) < 0.001, () => cambia({ velocita: x })));
      if (id === 'fotogramma') {
        return [voce('Modifica la foto', conFoto(modificaFoto)), voce('Salva nei Download', conFoto((f) => salvaFoto(f))), voce('Trascrivi', conFoto(trascriviFoto))];
      }
      if (id === 'pezzo') {
        const secondi = completo() ? s.pezzo.a - s.pezzo.da : PEZZO_INTORNO_S * 2;
        return [scelta('Come l’originale', uscita.formato === 'originale', () => { uscita.formato = 'originale'; }), scelta('Verticale', uscita.formato === 'verticale', () => { uscita.formato = 'verticale'; }),
          RIGA, ...qualitaPer(secondi), ...conVista()];
      }
      if (id === 'copia') return info.taglia && !soloAudio ? [...qualitaPer(durata(), (q) => salvaCopia({ qualita: q })), ...conVista()] : [voce('Salva una copia', () => salvaCopia())];
      const nome = strumenti.find((x) => x.id === id)?.nome || '';
      return [voce(aspetto(id).nome || nome, () => usa(id))];
    }
    const dove = (id) => {
      const inVista = info.disposizione.vista.includes(id);
      return [RIGA, scelta(inVista ? 'Metti dietro il «+»' : 'Tieni in vista', false, () => disponiStrumenti('disponi', { id, su: inVista ? 'piu' : 'vista' }))];
    };

    function volume() {
      const ora = v.muted ? 0 : v.volume;
      return [0, 0.25, 0.5, 0.75, 1].map((x) => scelta(x ? `Volume ${Math.round(x * 100)}%` : 'Senza audio', Math.abs(x - ora) < 0.01, () => { v.muted = !x; if (x) v.volume = x; }));
    }

    // Il tasto destro: ogni pezzo ha il suo; sul video restano le voci dei video delle pagine (content.js).
    function menu(e, t) {
      const n = t && t.closest ? t : null;
      if (!n || n.getRootNode() !== radice) return false;
      if (n === campo) return false;
      let items = null;
      const icona = n.closest('[data-strumento]');
      if (icona) items = [...voci(icona.dataset.strumento), ...dove(icona.dataset.strumento)];
      else if (n.closest('.lv-mini')) items = voci('fotogramma');
      else if (n.closest('.lv-pannello')) items = voci('pezzo');
      else if (n.closest('.lv-piu, .lv-colonna, .lv-altri')) items = [scelta('Rimetti come all’inizio', false, () => disponiStrumenti('rimetti'))];
      else if (n.closest('.lv-proposta')) { const id = n.closest('.lv-proposta').dataset.proposta; items = [scelta('Non proporlo più', false, () => nonPiu(id))]; }
      else if (n.closest('.lv-barra')) {
        const q = n.closest('.lv-traccia') ? barra.tempoSotto(e) : v.currentTime;
        const prima = s.pezzo && { ...s.pezzo };
        const segna = (p) => { annulli.push(() => mettiPezzo(prima)); mettiPezzo(p); };
        items = [
          scelta('Ripeti da qui', false, () => segna({ da: q, a: completo() && L.pezzoValido({ da: q, a: s.pezzo.a }) ? s.pezzo.a : null })),
          scelta('Ripeti fino a qui', false, () => { const da = s.pezzo && L.pezzoValido({ da: s.pezzo.da, a: q }) ? s.pezzo.da : 0; segna({ da, a: q }); vai(da, { conta: false }); }, L.pezzoValido({ da: 0, a: q }) ? {} : { disabled: true }),
          voce('Copia il minuto', () => Azioni().copySelection(L.tempo(q)), { shortcut: L.tempo(q) }), RIGA, ...volume(),
        ];
      }
      if (!items) return false;
      Menu().open({ x: e.clientX, y: e.clientY, items });
      return true;
    }
    // Le voci in più sul video, oltre a quelle di ogni video.
    const vociDelVideo = (t) => (t === v && info.percorso ? [{ label: 'Mostra nella cartella', onClick: () => op('cartella') }] : []);

    // ── Le proposte ────────────────────────────────────────────────────────
    let scritte = '';
    function rifaiProposte() {
      const vere = !guasto ? L.proposteVere({ tratto, pezzo: completo() ? s.pezzo : null, giri, taglia: info.taglia && !soloAudio, pezzoSalvato, dalWeb: info.dalWeb, durata: durata(), t: v.currentTime, copiaTenuta }, nonProporre) : [];
      const firma = JSON.stringify(vere);
      if (firma === scritte) return;
      scritte = firma;
      nascondiAnteprima();
      proposte.hidden = !vere.length;
      proposte.replaceChildren(...vere.map((p) => {
        const b = el('button', 'lv-proposta', p.id === 'ripeti' ? `Ripeti da ${L.tempo(p.da)} a ${L.tempo(p.a)}` : p.id === 'salvaPezzo' ? 'Salva solo questo pezzo' : 'Tieni una copia');
        b.dataset.proposta = p.id;
        b.addEventListener('click', (e) => {
          if (!e.isTrusted) return;
          nascondiAnteprima();
          if (p.id === 'ripeti') { tratto = null; salti = []; ripetiTratto(p); } else if (p.id === 'salvaPezzo') salvaPezzo(); else salvaCopia({ perTenerla: true });
        });
        b.addEventListener('pointerenter', () => anteprima(p));
        b.addEventListener('pointerleave', nascondiAnteprima);
        return b;
      }));
      if (vere.some((p) => p.id === 'tieniCopia') && !pesoWeb) misuraWeb();
      if (vista) disponi();
    }
    async function misuraWeb() {
      pesoWeb = -1;
      try { pesoWeb = Number((await fetch(sorgenteFoto, { method: 'HEAD' })).headers.get('content-length')) || -1; } catch (_) {}
    }
    let guardata = null;
    async function anteprima(p) {
      guardata = p;
      if (p.id === 'ripeti') barra.proponi(p);
      const testo = el('div', 'lv-anteprima-testo');
      testo.textContent = p.id === 'tieniCopia' ? `Ti chiede dove salvarla${pesoWeb > 0 ? ` · circa ${global.SN_NUMERI.byte(pesoWeb)}` : ''}`
        : global.SN_LETTORE_PANNELLI.quantoE(p.a - p.da, p.id === 'salvaPezzo' ? pesoDi(p.a - p.da) : 0);
      mostraProposta.replaceChildren(testo);
      mostraProposta.hidden = false;
      const f = p.da == null ? null : foto();
      if (!f) return;
      try {
        const due = [await f.istante(p.da), await f.istante(Math.max(p.da, p.a - 0.04))];
        if (guardata !== p) return;
        const fila = el('div', 'lv-bordi');
        for (const c of due.filter(Boolean).map(comeSiVede)) { c.className = 'lv-bordo-quadro'; fila.append(c); }
        mostraProposta.prepend(fila);
      } catch (_) {}
    }
    function nascondiAnteprima() { guardata = null; mostraProposta.hidden = true; barra.proponi(null); }
    function nonPiu(id) {
      const metti = (via) => {
        nonProporre = via ? [...nonProporre, id] : nonProporre.filter((x) => x !== id);
        op('non-proporre', { id, ancora: !via });
        rifaiProposte();
      };
      metti(true);
      annulli.push(() => metti(false));
    }

    // ── Avvisi e guasti ────────────────────────────────────────────────────
    function centrale(testo, tasti = [], percento = null) {
      centro.replaceChildren(el('div', 'lv-centro-testo', testo));
      if (percento !== null) { const p = el('div', 'lv-avanza'); const q = el('div', 'lv-avanza-fatto'); q.style.width = `${percento}%`; p.append(q); centro.append(p); }
      if (tasti.length) {
        const riga = el('div', 'lv-centro-tasti');
        for (const [nome, fai] of tasti) { const b = el('button', 'lv-tasto', nome); b.addEventListener('click', (e) => { if (e.isTrusted) fai(); }); riga.append(b); }
        centro.append(riga);
      }
      centro.hidden = false;
      quadro.classList.add('lv-senza-video');
    }
    function togliCentrale() { centro.hidden = true; quadro.classList.remove('lv-senza-video'); }

    const FRASI = {
      programma: 'Il programma che prepara questo video non c’è o non è partito.',
      formato: 'Questo video non si legge: il file potrebbe essere rovinato o a metà.',
      spazio: 'Non c’è abbastanza spazio sul disco per preparare questo video.',
      build: 'Questa versione di Filo non sa preparare questo formato.',
    };
    function errore(perche) {
      guasto = true;
      v.style.visibility = 'hidden';
      const fuori = ['Apri col programma del computer', () => op('fuori').then((r) => { if (!r || !r.ok) Popup().showToast('Il computer non ha un programma per questo video.'); })];
      if (info.dalWeb) centrale('Filo non riesce a mostrare questo video.', [['Riprova', () => location.reload()], ['Salva nei Download', () => Azioni().downloadMedia(v)]]);
      else centrale(FRASI[perche] || FRASI.formato, perche === 'build' ? [fuori] : [['Riprova', () => { togliCentrale(); prepara(); }], fuori]);
      rifaiProposte();
      muovi();
    }

    // ── I formati che la scheda non mostra ─────────────────────────────────
    let preparando = false;
    function segnaSoloAudio() {
      if (soloAudio) return;
      soloAudio = true;
      if (info.dalWeb) avvisa('Qui si sente solo l’audio.', 'Salva nei Download', () => salvaCopia({ perTenerla: true })); else avvisa('Questo file ha solo l’audio.');
      if (vista) colonna.aggiorna();
    }
    async function prepara({ senzaImmagini = false } = {}) {
      if (preparando) return;
      if (info.dalWeb) { errore('web'); return; }
      preparando = true;
      guasto = false;
      const t0 = vuole ?? (partito ? v.currentTime : null);
      let cresce = false;
      let r = await op('prepara', { senzaImmagini });
      if (!r || !r.ok) { preparando = false; errore(r && r.motivo ? r.motivo : 'programma'); return; }
      // Le immagini non mancano, non ci sono: suona il file com'è.
      if (r.soloAudio && !r.indirizzo) { preparando = false; segnaSoloAudio(); pronto(); return; }
      const sorgente = (url, t) => {
        v.crossOrigin = 'anonymous';
        v.__filoSorgente = originale;
        v.src = url;
        v.style.visibility = '';
        if (t) v.currentTime = t;
        v.playbackRate = s.velocita;
      };
      while (r && r.ok && !r.pronta && !r.errore) {
        copia = r;
        if (r.soloAudio) segnaSoloAudio();
        if (r.iniziata && !cresce) {
          cresce = true;
          togliCentrale();
          sorgente(r.indirizzo, 0);
          if (t0) vuole = t0;
          if (info.parte) avanti();
        }
        if (!cresce) centrale(r.scarica ? `Scarico il programma che prepara i video: ${r.percento}%` : `Preparo il video: ${r.percento}%`, [], r.percento);
        else barra.barra.dataset.prepara = `${r.percento}%`;
        if (cresce && vuole !== null && v.seekable.length && v.seekable.end(v.seekable.length - 1) > vuole + 1) salta(vuole);
        aggiorna();
        await new Promise((ok) => setTimeout(ok, 500));
        r = await op('avanzamento');
      }
      preparando = false;
      delete barra.barra.dataset.prepara;
      if (!r || !r.ok) return;
      if (r.errore) { copia = null; errore(r.errore); return; }
      const suonava = cresce ? !v.paused || v.ended : info.parte;
      const t = vuole ?? (cresce ? v.currentTime : t0);
      copia = r;
      if (r.soloAudio) segnaSoloAudio();
      vuole = null;
      togliCentrale();
      sorgente(r.indirizzo, t);
      sorgenteFoto = r.indirizzo;
      if (fotogrammi) { fotogrammi.chiudi(); fotogrammi = null; }
      if (suonava) avanti();
      preparaFigurine();
      aggiorna();
    }
    let provato = false;
    function nonSiVede(senzaImmagini = false) {
      if (provato || preparando) return;
      if (copia && copia.pronta) { errore('formato'); return; }
      provato = true;
      prepara({ senzaImmagini });
    }
    document.addEventListener('error', (e) => { if (e.target === v || (e.target && e.target.parentNode === v)) setTimeout(() => { if (v.error || v.networkState === 3) nonSiVede(); }, 0); }, true);

    // ── L'avvio ────────────────────────────────────────────────────────────
    let partito = false;
    let figurineChieste = false;
    function preparaFigurine() {
      if (figurineChieste || info.dalWeb || !figurine() || !durata()) return;
      figurineChieste = true;
      figurine().prepara(() => v.currentTime);
    }
    function pronto() {
      // Niente immagini: o il file ha solo l'audio, o sono in un formato che la scheda non sa leggere. Lo dice il main.
      if (!v.videoWidth && !soloAudio && !(copia && copia.pronta)) {
        if (info.dalWeb) segnaSoloAudio();
        else { nonSiVede(true); if (preparando) { v.pause(); return; } }
      }
      senzaMoto(disponi);
      if (partito) { aggiorna(); return; }
      partito = true;
      const m = info.stato;
      if (m) {
        s.pezzi = m.pezzi || [];
        if (m.pezzo) { s.pezzo = { ...m.pezzo }; ultimoT = 0; }
        senzaMoto(() => applica({ velocita: m.velocita || 1, specchio: !!m.specchio, ruota: m.ruota || 0, pausa: m.pausa || 0 }));
      }
      const da = info.minuto !== null ? info.minuto : m ? L.riprendiDa(m.t, durata()) : 0;
      if (da) {
        salta(da);
        if (info.minuto === null) avvisa(`Ripreso da ${L.tempo(da)}`, 'Dall’inizio', () => { const prima = v.currentTime; annulli.push(() => vai(prima, { conta: false })); vai(0, { conta: false }); });
      }
      if (info.parte) avanti();
      setTimeout(preparaFigurine, 800);
      misuraDurata();
      misuraFps();
      muovi();
      aggiorna();
      rifaiProposte();
    }
    v.addEventListener('loadedmetadata', pronto);
    if (v.readyState >= 1) pronto();
    else if (v.error || v.networkState === 3) nonSiVede();
    else { senzaMoto(disponi); muovi(); }

    // Quanti fotogrammi al secondo: i tasti «,» e «.» ne spostano uno.
    function misuraFps() {
      if (typeof v.requestVideoFrameCallback !== 'function') return;
      let prima = null;
      let n = 0;
      const vedi = (_t, m) => {
        if (prima && m.presentedFrames > prima.presentedFrames) {
          const uno = (m.mediaTime - prima.mediaTime) / (m.presentedFrames - prima.presentedFrames);
          if (uno > 0.004 && uno < 0.2) { fps = Math.max(n ? fps : 0, 1 / uno); n += 1; }
        }
        prima = m;
        if (n < 12) v.requestVideoFrameCallback(vedi);
      };
      v.requestVideoFrameCallback(vedi);
    }

    // ── Il giro del tempo ──────────────────────────────────────────────────
    function aggiorna() {
      if (vista === false) return;
      barra.aggiorna();
      barra.mostraPezzo(s.pezzo);
      colonna.aggiorna();
    }
    let ciclo = 0;
    const tic = () => { giro(); if (vista) barra.aggiorna(); ciclo = v.paused ? 0 : requestAnimationFrame(tic); };
    v.addEventListener('play', () => { interrompiPausa(); if (!ciclo) ciclo = requestAnimationFrame(tic); aggiorna(); muovi(); });
    v.addEventListener('pause', () => { if (!pausaGiro && !v.ended) { salvaStato(); } aggiorna(); if (!pausaGiro) muovi(); });
    // Dietro un'altra scheda i fotogrammi si fermano e il video no: il pezzo si ripete anche lì.
    v.addEventListener('timeupdate', () => { giro(); if (v.paused) aggiorna(); });
    v.addEventListener('durationchange', aggiorna);
    v.addEventListener('seeked', () => { aggiorna(); salvaFraPoco(); });
    v.addEventListener('ended', () => { if (completo() && s.pezzo.a >= durata() - 0.3) { rifai(); if (!s.pausa) avanti(); return; } salvaStato(); });
    v.addEventListener('enterpictureinpicture', aggiorna);
    v.addEventListener('leavepictureinpicture', aggiorna);
    document.addEventListener('fullscreenchange', () => { aggiorna(); disponi(); muovi(); });
    window.addEventListener('resize', () => senzaMoto(disponi));
    new ResizeObserver(() => { if (vista) disponi(); }).observe(basso);

    // ── Ricordare ──────────────────────────────────────────────────────────
    let timerSalva = null;
    const salvaStato = () => { clearTimeout(timerSalva); timerSalva = null; if (partito && !guasto) op('salva', { stato: stato() }); };
    const salvaFraPoco = () => { if (!timerSalva) timerSalva = setTimeout(salvaStato, 400); };
    setInterval(() => { if (!v.paused) salvaStato(); }, SALVA_MS);
    window.addEventListener('pagehide', salvaStato);

    // ── Mouse e tasti ──────────────────────────────────────────────────────
    let ultimoMouse = '';
    window.addEventListener('mousemove', (e) => {
      const qui = `${e.clientX},${e.clientY}`;
      if (qui === ultimoMouse) return;
      ultimoMouse = qui;
      muovi();
    }, { capture: true, passive: true });
    v.addEventListener('click', (e) => { if (e.isTrusted && e.button === 0) { chiudiAperto(); alterna(); } });
    v.addEventListener('dblclick', (e) => { if (e.isTrusted) schermoIntero(); });
    // Il video si porta fuori: dal computer è il suo file, da un link l'indirizzo col minuto.
    v.draggable = true;
    v.addEventListener('dragstart', (e) => {
      if (!e.isTrusted) return;
      if (info.percorso) { e.preventDefault(); uscite.trascina(); return; }
      uscite.avvisaOriginale('', uscite.fuori('nel collegamento', { giro: true }));
      const t = Math.floor(v.currentTime);
      const url = `${originale.replace(/#.*$/, '')}${t ? `#t=${t}` : ''}`;
      e.dataTransfer.effectAllowed = 'copyLink';
      e.dataTransfer.setData('text/uri-list', url);
      e.dataTransfer.setData('text/plain', url);
    });
    // Un clic col mouse non lascia il fuoco sul tasto: dopo, lo Spazio è ancora la pausa.
    quadro.addEventListener('mousedown', (e) => { if (e.target !== campo) { e.preventDefault(); if (radice.activeElement) radice.activeElement.blur(); } });

    function chiudiAperto() {
      if (pannello) { chiudiPannello(); return true; }
      if (mini) { mini.chiudi(); return true; }
      if (colonna.aperta()) { colonna.apri(false); return true; }
      return false;
    }
    function annulla() {
      const fai = annulli.pop();
      if (!fai) return false;
      fai();
      muovi();
      return true;
    }
    function tasto(e) {
      if (!UI.veroONostro(e) || e.defaultPrevented || (Menu() && Menu().isOpen())) return false;
      const scrive = !!campo && radice.activeElement === campo;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z') return (!scrive || !campo.value) && annulla();
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      if (e.key === 'Escape') { if (scrive && !chiudiAperto()) { campo.blur(); return true; } return chiudiAperto(); }
      if (e.key === 'Tab') { muovi(); return false; }
      if (scrive) return false;
      const suTasto = radice.activeElement && radice.activeElement.localName === 'button';
      const k = e.key;
      if (k === ' ' || k === 'k' || k === 'K') { if (k === ' ' && suTasto) return false; if (!e.repeat) alterna(); } else if (k === 'ArrowLeft') vai(v.currentTime - CORTO_S);
      else if (k === 'ArrowRight') vai(v.currentTime + CORTO_S);
      else if (k === 'j' || k === 'J') vai(v.currentTime - LUNGO_S);
      else if (k === 'l' || k === 'L') vai(v.currentTime + LUNGO_S);
      else if (k === ',') fotogrammaAccanto(-1);
      else if (k === '.') fotogrammaAccanto(1);
      else if (k === '<' || k === '>') { const x = scatto(k === '>' ? 1 : -1); if (x) cambia({ velocita: x }); } else if (k === 'm' || k === 'M') { v.muted = !v.muted; avvisa(v.muted ? 'Audio spento' : 'Audio acceso', '', null, 1500); } else {
        const st = !e.repeat && strumenti.find((x) => x.tasto.length === 1 && x.tasto === k.toUpperCase());
        if (!st) return false;
        usa(st.id);
        return true;
      }
      muovi();
      return true;
    }
    const daTastiera = (e) => { if (tasto(e)) { e.preventDefault(); e.stopImmediatePropagation(); } };
    suTasto = daTastiera;
    radice.addEventListener('keydown', daTastiera, true);

    // ── La casella ─────────────────────────────────────────────────────────
    const NIENTE_CHAT = 'Non sono riuscito ad aprire la chat. Riprova.';
    const cresci = () => { campo.style.height = 'auto'; campo.style.height = `${Math.min(campo.scrollHeight, 140)}px`; };
    if (!campo) {
      chat.addEventListener('click', async (e) => {
        if (!e.isTrusted) return;
        const r = await op('chiedi', { stato: stato() });
        if (!r || !r.ok) Popup().showToast(NIENTE_CHAT);
      });
    } else campo.addEventListener('input', () => { cresci(); muovi(); });
    if (campo) campo.addEventListener('keydown', async (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing || !UI.veroONostro(e)) return;
      e.preventDefault();
      const testo = campo.value.trim();
      if (!testo) return;
      campo.value = '';
      cresci();
      const r = await op('chiedi', { testo, stato: stato() });
      if (r && r.ok !== false) return;
      // Ciò che ha scritto non si perde: torna nella casella.
      if (!campo.value) { campo.value = testo; cresci(); }
      Popup().showToast(NIENTE_CHAT);
    });

    // ── I comandi dati in chat ─────────────────────────────────────────────
    const presto = (p) => Promise.race([p, new Promise((ok) => setTimeout(() => ok({ ok: true, inCorso: true }), 3000))]);
    // Le frasi le legge il modello come parole di Filo: il nome del video o di un file che ne nasce non ci sta.
    async function esegui(c) {
      if (guasto) return { ok: false, frase: 'Questo video non si vede: il lettore non ha niente da comandare.' };
      if (soloAudio && ['fotogramma', 'salva_pezzo', 'specchia', 'ruota'].includes(c.cosa)) return { ok: false, frase: 'Questo file ha solo l’audio: non ci sono immagini.' };
      const pezzo = c.da != null && c.a != null ? L.pezzoValido({ da: c.da, a: c.a }) : null;
      const d = durata();
      if (d && ((c.da ?? 0) > d || (pezzo && pezzo.a > d + 1))) return { ok: false, frase: `Il video dura ${L.tempo(d)}: quel punto non c’è.` };
      if (c.cosa === 'riproduci') await avanti();
      else if (c.cosa === 'pausa') v.pause();
      else if (c.cosa === 'vai') vai(c.da, { conta: false });
      else if (c.cosa === 'ripeti') {
        if (c.valore !== undefined) cambia({ pausa: c.valore });
        if (pezzo || completo()) ripetiTratto(pezzo || s.pezzo); else return { ok: false, frase: 'Non c’è un pezzo segnato: servono da e a.' };
      } else if (c.cosa === 'smetti') { const p = s.pezzo; annulli.push(() => mettiPezzo(p)); v.loop = false; mettiPezzo(null); } else if (c.cosa === 'velocita') cambia({ velocita: c.valore });
      else if (c.cosa === 'specchia') cambia({ specchio: c.valore });
      else if (c.cosa === 'ruota') cambia({ ruota: c.valore ?? (s.ruota + 90) % 360 });
      else if (c.cosa === 'audio') v.muted = c.valore === undefined ? !v.muted : !c.valore;
      else if (c.cosa === 'fotogramma') {
        if (c.da != null) { v.pause(); vai(c.da, { conta: false }); await new Promise((ok) => { v.addEventListener('seeked', ok, { once: true }); setTimeout(ok, 3000); }); }
        const r = await salvaFoto(await prendiFoto(), true);
        return r && r.ok ? { ok: true, frase: 'Salvato nei Download.' } : { ok: false, frase: (r && r.frase) || 'Il fotogramma non si è lasciato prendere.' };
      } else if (c.cosa === 'salva_pezzo') {
        if (!info.taglia) return { ok: false, frase: 'Questa versione di Filo non taglia i video.' };
        if (!pezzo && !completo()) return { ok: false, frase: 'Non c’è un pezzo segnato: servono da e a.' };
        const r = await presto(salvaPezzo({ pezzo: pezzo || s.pezzo, formato: c.valore || 'originale', daChat: true }));
        return r && r.ok ? { ok: true, uscita: r.inCorso ? 'preparo' : 'salvato', frase: r.inCorso ? 'Il pezzo si sta preparando: finirà nei Download.' : 'Salvato nei Download.' } : { ok: false, frase: (r && r.frase) || 'Il pezzo non è uscito.' };
      } else if (c.cosa === 'salva_copia') {
        const chiede = copiaChiede(soloAudio ? {} : uscite.daScrivere());
        const resta = soloAudio ? '' : fuoriDallaCopia();
        const r = await presto(salvaCopia({ daChat: true }));
        if (!r || !r.ok) return { ok: false, frase: (r && r.frase) || 'La copia non è uscita.' };
        const frase = r.inCorso ? (chiede ? 'Si è aperta la finestra che chiede dove salvarla: la copia non c’è ancora.' : 'La copia si sta preparando: finirà nei Download.')
          : r.file ? 'La copia è nei Download.' : r.frase;
        return { ok: true, uscita: !r.inCorso ? 'salvato' : chiede ? 'chiede' : 'preparo', frase: resta ? `${frase} ${resta}.` : frase };
      } else if (c.cosa === 'condividi') {
        const r = await uscite.manda(true);
        return r.ok ? { ok: true, uscita: r.uscita, frase: r.frase ||'Si è aperta la finestra per condividerlo.' } : { ok: false, frase: r.frase };
      }
      return { ok: true };
    }
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg || msg.type !== MSG.LETTORE_VIDEO_COMANDO) return;
      muovi();
      Promise.resolve().then(() => esegui(msg.comando || {})).catch(() => ({ ok: false, frase: 'Il lettore non ci è riuscito.' }))
        .then((esito) => op('esito', { id: msg.id, esito: { ...esito, stato: stato(), fermo: v.paused, muto: v.muted } }));
    });

    global.SN_LETTORE_PAGINA = { menu, voci: vociDelVideo, condividiVideo: uscite.manda };
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
