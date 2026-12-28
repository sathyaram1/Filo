// L'app Batteria della colonna destra della home (#2407): quanto dura, la curva, chi consuma, il suggerimento, la modalità
// e la salute. Non misura e non stima (src/main/services/batteria.js, src/shared/batteria.js) e non scrive le frasi degli
// errori. Non tocca il DOM al caricamento.
(function (global) {
  'use strict';

  let d = null;
  let host = null;
  let aperta = false;
  // Cresce a ogni apertura: una risposta chiesta da un'apertura di prima non disegna in questa.
  let giro = 0;
  let quadro = null;
  let timer = null;
  let misuraFatta = false;
  let inVolo = false;
  let n = {};
  let firme = {};
  // La sezione che aspetta di cambiare perché il puntatore ci sta sopra.
  const rimandate = new Set();

  // Fra una misura e l'altra: i consumi cambiano a questo passo, e ogni misura costa essa stessa un po' di batteria.
  const GIRO_MS = 15 * 1000;
  // Il secondo clic di «Chiudi» vale entro questo tempo: dopo, il tasto torna com'era.
  const CONFERMA_MS = 4000;
  // Da quando si dice da quanto è aperta o ferma: sotto non aiuta a decidere.
  const FERMA_MIN = 10;
  const APERTO_MIN = 60;
  // Il gesto della riga Schermo: è di questa app, non un'azione del catalogo da misurare (contatoriAgganci).
  const LUCE = 'abbassa';

  const S = () => global.SN_DASH_SISTEMA;
  const P = () => global.SN_DASH_SIS_PEZZI;
  const B = () => global.SN_BATTERIA;
  const ICONS = () => (d && d.ICONS) || global.SN_ICONS || {};
  const icona = (nome, ...a) => (typeof ICONS()[nome] === 'function' ? ICONS()[nome](...a) : '');
  const el = (tag, cls, testo) => {
    const x = document.createElement(tag);
    if (cls) x.className = cls;
    if (testo != null) x.textContent = testo;
    return x;
  };
  const maiuscola = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const avvisa = (t) => { try { global.SN_POPUP?.showToast?.(t); } catch (_) {} };
  const sitoDi = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (_) { return ''; } };

  const SPIEGA = {
    risparmio: 'Dura di più: il computer va un po\' più piano',
    bilanciata: 'Il computer decide da sé fra durata e velocità',
    prestazioni: 'Più veloce, e la batteria finisce prima',
  };
  const AIUTO_CONSUMI = 'È una stima di Filo: da processore, grafica e memoria di ogni programma e scheda, e dalla luminosità dello schermo';
  const AIUTO_RESTO = 'Quello che non si può dividere: scheda madre, disco, radio, e i programmi troppo piccoli per una riga';

  function init(deps) {
    d = deps;
    host = deps.host;
    if (!host) return;
    // Un clic su un punto qualunque lascia il fuoco nell'app, e Esc continua a chiuderla.
    host.tabIndex = -1;
    global.SN_VOCI_PAGINA = Array.isArray(global.SN_VOCI_PAGINA) ? global.SN_VOCI_PAGINA : [];
    if (!global.SN_VOCI_PAGINA.includes(vociMenu)) global.SN_VOCI_PAGINA.push(vociMenu);
    host.addEventListener('keydown', (e) => P().frecce(e, host));
    document.addEventListener('visibilitychange', () => { if (aperta && document.visibilityState === 'visible') misura(); });
  }

  const chiedi = (richiesta) => S().comanda({ cosa: 'batteria', icone: true, ...richiesta });

  // Passando sulla voce: la prima delle due letture dei processi parte adesso, e al clic i consumi arrivano prima.
  let precaricata = 0;
  function precarica() {
    if (aperta || Date.now() - precaricata < 60 * 1000) return;
    precaricata = Date.now();
    chiedi({ precarica: true });
  }

  function apri() {
    if (!host) return;
    if (!aperta) {
      aperta = true;
      giro += 1;
      misuraFatta = false;
      global.SN_DASH_COLONNA.prendi('batteria', { host, chiudi, clicFuori: true });
      costruisci();
      leggi();
      misura();
    }
    const x = host.querySelector('.dash-pannello-x');
    if (x) x.focus({ preventScroll: true });
  }

  function chiudi() {
    if (!aperta) return;
    aperta = false;
    const altra = global.SN_DASH_COLONNA.inCambio();
    clearTimeout(timer);
    timer = null;
    inVolo = false;
    quadro = null;
    n = {};
    firme = {};
    rimandate.clear();
    host.replaceChildren();
    global.SN_DASH_COLONNA.lascia('batteria');
    if (!altra && d.chat) d.chat.focus({ preventScroll: true });
  }

  // ── Le letture ──

  function arrivato(r, questo) {
    if (!aperta || questo !== giro) return false;
    // Tolta la batteria (o mai detta dal sistema) l'app non ha niente da dire.
    if (!r.ok && r.errore === 'nessuna-batteria') { chiudi(); avvisa(r.frase); return false; }
    if (!r.ok) return false;
    quadro = { ...r, consumi: r.consumi || (quadro && quadro.consumi) || null };
    disegna();
    return true;
  }
  async function leggi() {
    const questo = giro;
    arrivato(await chiedi({}), questo);
  }
  async function misura() {
    if (inVolo) return;
    clearTimeout(timer);
    inVolo = true;
    const questo = giro;
    const r = await chiedi({ misura: true });
    if (questo !== giro || !aperta) return;
    inVolo = false;
    misuraFatta = true;
    if (!arrivato(r, questo)) {
      if (!aperta) return;
      if (!quadro || !quadro.consumi) P().mostraErrore(n.erroreConsumi, r);
      n.attesa.hidden = true;
    } else {
      P().mostraErrore(n.erroreConsumi, null);
      // Il modello può metterci un paio di secondi: la misura si vede intanto. Ogni quanto chiamarlo lo decide il main.
      chiedi({ consiglio: true }).then((c) => arrivato(c, questo));
    }
    if (document.visibilityState === 'visible') timer = setTimeout(misura, GIRO_MS);
  }
  // Staccata o attaccata la spina, o un punto in meno: lo dice il lettore della home, senza aspettare il giro.
  let ultimaBatteria = '';
  function batteriaCambiata(b) {
    const firma = JSON.stringify(b || null);
    if (firma === ultimaBatteria) return;
    ultimaBatteria = firma;
    if (aperta) leggi();
  }

  // ── Il disegno ──

  function costruisci() {
    const x = el('button', 'dash-pannello-x dash-bt-x');
    x.type = 'button';
    x.title = 'Chiudi';
    x.setAttribute('aria-label', 'Chiudi la batteria');
    x.innerHTML = icona('close', 14);
    x.addEventListener('click', (e) => { e.preventDefault(); chiudi(); });

    const vista = el('div', 'dash-sis-box dash-bt-vista dash-bat-vista');
    const testa = el('div', 'dash-bat-testa');
    n.livello = el('div', 'dash-bat-livello', '–');
    n.frase = el('div', 'dash-bat-frase');
    testa.append(n.livello, n.frase);
    S().trascinabile(testa, () => `Batteria al ${n.livello.textContent}${quadro && quadro.frase ? `, ${quadro.frase.charAt(0).toLowerCase()}${quadro.frase.slice(1)}` : ''}`);
    n.testa = testa;

    n.curva = el('div', 'dash-bat-curva');

    const titolo = el('div', 'dash-sis-titolo dash-bt-titolo', 'Cosa consuma adesso');
    titolo.title = AIUTO_CONSUMI;
    n.titolo = titolo;
    n.righe = el('div', 'dash-bat-righe');
    n.attesa = P().rigaAttesa('Misuro…');
    n.righe.appendChild(n.attesa);
    n.erroreConsumi = el('div', 'dash-sis-errore');
    n.erroreConsumi.hidden = true;

    n.sotto = el('div', 'dash-bat-sotto');
    n.consiglio = el('div', 'dash-bat-consiglio');
    n.consiglio.hidden = true;
    n.modalita = el('div', 'dash-bat-modalita');
    n.modalita.setAttribute('role', 'radiogroup');
    n.modalita.setAttribute('aria-label', 'Modalità di alimentazione');
    for (const m of B().MODALITA) {
      const b = el('button', 'dash-bat-modo', m.titolo);
      b.type = 'button';
      b.dataset.modalita = m.id;
      b.title = SPIEGA[m.id];
      b.disabled = true;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', 'false');
      b.addEventListener('click', () => scegliModalita(m.id));
      n.modalita.appendChild(b);
    }
    n.erroreModalita = el('div', 'dash-sis-errore');
    n.erroreModalita.hidden = true;
    n.salute = el('div', 'dash-bat-salute');
    n.salute.append(el('span', '', 'Salute'), el('span', 'dash-bat-numero', '–'));
    S().trascinabile(n.salute, () => n.salute.title || 'Salute della batteria');
    n.sotto.append(n.consiglio, n.modalita, n.erroreModalita, n.salute);

    // Sotto il puntatore niente si sposta e niente si rifà: il clic cade dove l'utente guardava.
    for (const [k, nodo] of [['righe', n.righe], ['sotto', n.sotto]]) {
      nodo.addEventListener('pointerleave', () => { if (rimandate.delete(k)) disegna(); });
    }
    vista.append(testa, n.curva, titolo, n.righe, n.erroreConsumi, n.sotto);
    host.replaceChildren(x, vista);
  }

  // `true` se la sezione si può rifare adesso; altrimenti si rifà quando il puntatore la lascia.
  function libera(k, nodo) {
    if (!nodo.matches(':hover') && !nodo.querySelector('.dash-bat-sicuro, .dash-sis-occupato')) { rimandate.delete(k); return true; }
    rimandate.add(k);
    return false;
  }
  function seCambia(k, dato, fn) {
    const f = JSON.stringify(dato === undefined ? null : dato);
    if (firme[k] === f) return;
    firme[k] = f;
    fn();
  }

  // Rifà un pezzo tenendo il fuoco dov'era: sulla stessa riga, o nell'app se quella non c'è più.
  function colFuoco(fn) {
    const f = document.activeElement;
    const dentro = !!f && f !== host && host.contains(f);
    const r = dentro && f.closest('.dash-bat-riga');
    const tasto = dentro && f.classList.contains('dash-bat-tasto');
    fn();
    if (!dentro || (f.isConnected && f.offsetParent)) return;
    const sua = r && [...n.righe.children].find((o) => o.dataset.chiave === r.dataset.chiave);
    ((sua && tasto && sua.querySelector('.dash-bat-tasto')) || sua || host).focus({ preventScroll: true });
  }

  const disegna = () => colFuoco(disegnaTutto);
  function disegnaTutto() {
    if (!aperta || !quadro) return;
    const q = quadro;
    n.livello.textContent = `${q.batteria.livello}%`;
    n.frase.textContent = q.frase || '';
    const dd = q.durata;
    n.testa.title = dd && dd.minuti
      ? `Circa ${B().durataAParole(dd.minuti)}: Filo lo stima ${dd.base === 'solito' ? 'da come si è scaricata le altre volte' : 'dalla velocità delle ultime decine di minuti'}`
      : '';
    seCambia('curva', q.curva && [q.curva.a, q.curva.tratti, q.curva.vuoti], disegnaCurva);
    // La prima misura prende il posto dell'attesa anche sotto il puntatore: lì sotto non c'era ancora niente da cliccare.
    if (q.consumi && (n.attesa.isConnected || libera('righe', n.righe))) seCambia('righe', q.consumi.righe, disegnaRighe);
    n.titolo.title = AIUTO_CONSUMI + (q.consumi && q.consumi.parziale ? '.\nIl sistema non ha detto quanto lavorano gli altri programmi: qui ci sono Filo e lo schermo' : '');
    // Prima della misura modalità e salute non si sanno ancora, e i loro tasti aspettano spenti al loro posto.
    if (libera('sotto', n.sotto)) seCambia('consiglio', q.consiglio, disegnaConsiglio);
    // I tre tasti restano al loro posto: solo un cambio in corso li fa aspettare.
    if (!n.modalita.querySelector('.dash-sis-occupato')) seCambia('modalita', [q.modalita, misuraFatta], disegnaModalita);
    seCambia('salute', [q.salute, misuraFatta], disegnaSalute);
  }

  const oraBreve = (t) => { const x = new Date(t); return `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };

  function disegnaCurva() {
    const c = quadro.curva;
    n.curva.replaceChildren();
    if (!c || !c.tratti.length) return;
    const L = 300;
    const H = 56;
    const decimo = (x) => Math.round(x * 10) / 10;
    const px = (t) => decimo(((t - c.da) / (c.a - c.da)) * L);
    const py = (l) => decimo(H - 2 - (l / 100) * (H - 4));
    const riga = (p) => p.map(([t, l], i) => `${i ? 'L' : 'M'}${px(t)} ${py(l)}`).join('');
    const area = (p) => `${riga(p)}L${px(p[p.length - 1][0])} ${H}L${px(p[0][0])} ${H}Z`;
    const punti = c.tratti.flatMap((t) => t.punti.map((p) => ({ t: p[0], l: p[1], carica: t.carica })));
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${L} ${H}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('role', 'img');
    const primo = punti[0];
    const ultimo = punti[punti.length - 1];
    svg.setAttribute('aria-label', `Dal ${Math.round(primo.l)}% delle ${oraBreve(primo.t)} al ${Math.round(ultimo.l)}% di adesso`);
    const traccia = (cls, dd) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('class', cls); p.setAttribute('d', dd); svg.appendChild(p); };
    traccia('dash-bat-base', `M0 ${H - 0.5}L${L} ${H - 0.5}`);
    for (const t of c.tratti) {
      const cls = t.carica ? ' dash-bat-in-carica' : '';
      traccia(`dash-bat-area${cls}`, area(t.punti));
      traccia(`dash-bat-linea${cls}`, riga(t.punti));
    }
    const disegno = el('div', 'dash-bat-disegno');
    disegno.appendChild(svg);
    // Il colore da solo non basta a dire «in carica»: il fulmine sta sul tratto, se c'è posto.
    for (const t of c.tratti) {
      const da = t.punti[0][0];
      const a = t.punti[t.punti.length - 1][0];
      if (!t.carica || (a - da) / (c.a - c.da) < 0.05) continue;
      const f = el('span', 'dash-bat-fulmine');
      f.style.left = `${(((da + a) / 2 - c.da) / (c.a - c.da)) * 100}%`;
      f.innerHTML = '<svg viewBox="0 0 24 24" width="10" height="10" aria-hidden="true"><path d="M13 2 5 14h6l-1 8 9-13h-6z" fill="currentColor"/></svg>';
      disegno.appendChild(f);
    }
    const mirino = el('div', 'dash-bat-mirino');
    mirino.hidden = true;
    disegno.appendChild(mirino);
    const asse = el('div', 'dash-bat-asse');
    const letto = el('span', 'dash-bat-letto');
    asse.append(el('span', '', oraBreve(c.da)), letto, el('span', '', 'adesso'));
    // Il valore si legge in un posto fisso sotto la curva: un'etichetta al puntatore coprirebbe la riga.
    disegno.addEventListener('pointermove', (e) => {
      const r = disegno.getBoundingClientRect();
      const t = c.da + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (c.a - c.da);
      const spento = c.vuoti.some((v) => t > v.da && t < v.a);
      let p = null;
      for (const x of punti) { if (x.t <= t) p = x; else break; }
      mirino.hidden = false;
      mirino.style.left = `${((t - c.da) / (c.a - c.da)) * 100}%`;
      letto.textContent = `${oraBreve(t)} · ${spento || !p ? 'computer spento o a riposo' : `${Math.round(p.l)}%${p.carica ? ', in carica' : ''}`}`;
    });
    disegno.addEventListener('pointerleave', () => { mirino.hidden = true; letto.textContent = ''; });
    n.curva.append(disegno, asse);
  }

  // ── Chi consuma ──

  // Di un programma vale solo la sua icona vera: una uguale per tutti non direbbe niente, e il posto resta vuoto.
  function iconaRiga(v) {
    const dove = el('span', 'dash-sis-disp-icona');
    if (v.tipo === 'programma') {
      if (!/^data:image\//.test(v.icona || '')) return dove;
      const img = el('img', 'dash-bat-icona');
      img.src = v.icona;
      img.alt = '';
      img.draggable = false;
      dove.appendChild(img);
    } else dove.innerHTML = icona({ scheda: 'globe', schermo: 'windowFrame', filo: 'filoLogo' }[v.tipo] || '', 16);
    return dove;
  }

  function daQuanto(v, come) {
    if (v.tipo === 'scheda' && v.fermaDaMin >= FERMA_MIN) return `ferma da ${B().durataAParole(v.fermaDaMin, come)}`;
    if (v.tipo === 'programma' && v.fermoDaMin >= FERMA_MIN) return `fermo da ${B().durataAParole(v.fermoDaMin, come)}`;
    return '';
  }
  function dettagli(v) {
    if (v.tipo === 'resto') return AIUTO_RESTO;
    if (v.tipo === 'schermo') return v.luminosita == null ? 'Il sistema non dice la luminosità: Filo conta quella media' : `Luminosità al ${v.luminosita}%`;
    const mem = global.SN_NUMERI.byte(v.memoriaMB * 1024 * 1024);
    const aperto = v.tipo === 'programma' && v.apertoDaMin >= APERTO_MIN ? `aperto da ${B().durataAParole(v.apertoDaMin)}` : '';
    return [v.tipo === 'scheda' ? sitoDi(v.url) : v.tipo === 'filo' ? 'La finestra di Filo, le pagine in sottofondo e i comandi che ha lanciato' : '',
      `Processore ${v.cpu}%${v.gpu ? `, grafica ${v.gpu}%` : ''}, memoria ${mem}`, maiuscola([daQuanto(v), aperto].filter(Boolean).join(', '))].filter(Boolean).join('\n');
  }
  const ETICHETTA = { chiudi: 'Chiudi', sospendi: 'Sospendi', abbassa: 'Abbassa' };

  function disegnaRighe() {
    n.righe.replaceChildren(...quadro.consumi.righe.map(riga));
  }

  function riga(v) {
    const resto = v.tipo === 'resto';
    // Il clic non può scegliere da sé una cosa che chiude: apre i comandi della riga, come il suo tasto destro.
    const opt = resto ? el('div', 'dash-bat-resto') : P().creaOpzione('', menuDi, '');
    opt.classList.add('dash-bat-riga');
    opt.style.setProperty('--parte', String(v.percento / 100));
    opt.dataset.chiave = v.chiave;
    const testo = el('span', 'dash-sis-disp-testo');
    testo.appendChild(el('span', 'dash-sis-disp-nome', v.nome));
    const da = v.tasto ? daQuanto(v, { breve: true }) : '';
    if (da) testo.appendChild(el('span', 'dash-sis-disp-vero', da));
    opt.append(iconaRiga(v), testo);
    if (v.tasto) opt.appendChild(tastoAzione(v, ETICHETTA[v.azione]));
    opt.appendChild(el('span', 'dash-bat-numero', `${v.percento}%`));
    opt.title = `${v.nome}\n${dettagli(v)}`;
    if (!resto) opt.setAttribute('aria-label', `${v.nome}, ${v.percento}% del consumo${da ? `, ${da}` : ''}`);
    opt._bat = v;
    S().trascinabile(opt, () => `${v.nome}: circa il ${v.percento}% del consumo della batteria`);
    return opt;
  }

  // Sospendere si disfa tornando sulla scheda, abbassare dal tasto destro, chiudere un programma no: chiede un secondo clic, nello stesso punto.
  function tastoAzione(v, etichetta) {
    const b = el('button', 'dash-bat-tasto', etichetta);
    b.type = 'button';
    b.title = v.azione === 'chiudi' ? `Chiudi ${v.nome}` : v.azione === LUCE ? `Porta la luminosità al ${v.a}%` : 'Sospendi: resta fra le schede e si ricarica quando ci torni';
    let torna = null;
    const disarma = () => { clearTimeout(torna); b.classList.remove('dash-bat-sicuro'); b.textContent = etichetta; };
    b.addEventListener('mousedown', (e) => e.stopPropagation());
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (b.getAttribute('aria-disabled') === 'true') return;
      if (v.azione === 'chiudi' && !b.classList.contains('dash-bat-sicuro')) {
        // Larghezza ferma: cambiando parola il tasto non scappa da sotto il puntatore.
        b.style.minWidth = `${b.offsetWidth}px`;
        b.classList.add('dash-bat-sicuro');
        b.textContent = 'Confermi?';
        torna = setTimeout(disarma, CONFERMA_MS);
        return;
      }
      disarma();
      fai(v, b);
    });
    b.addEventListener('blur', disarma);
    return b;
  }

  async function fai(v, tasto) {
    const questo = giro;
    if (tasto) P().inAttesa(tasto, true);
    const luce = v.azione === LUCE;
    const r = await chiedi(luce ? { luminosita: v.a } : { [v.azione]: true, chiave: v.chiave, nome: v.nome });
    if (tasto) P().inAttesa(tasto, false);
    if (!r.ok) {
      if (aperta && questo === giro) P().mostraErrore(n.erroreConsumi, r);
      else avvisa([r.frase || P().NON_RISPOSTO, r.dove].filter(Boolean).join(' '));
      return;
    }
    if (r.chiuso === false) avvisa(r.frase);
    if (!aperta || questo !== giro) return;
    P().mostraErrore(n.erroreConsumi, null);
    // Il puntatore è ancora sul tasto: la riga toccata dall'utente cambia subito, le altre quando lo sposta.
    const sua = [...n.righe.children].find((o) => o.dataset.chiave === v.chiave);
    if (luce) {
      if (n.consiglio._bat && n.consiglio._bat.tipo === 'luminosita') togliConsiglio();
      await leggi();
      const nuova = quadro && quadro.consumi && quadro.consumi.righe.find((x) => x.chiave === v.chiave);
      if (sua && sua.isConnected && nuova) colFuoco(() => sua.replaceWith(riga(nuova)));
      return;
    }
    if (r.chiuso !== false) {
      if (sua) colFuoco(() => sua.remove());
      firme.righe = '';
      if (n.consiglio._bat && n.consiglio._bat.chiave === v.chiave) togliConsiglio();
    }
    leggi();
  }

  async function chiudiDalMenu(v) {
    const C = global.SN_CONFIRM_UI;
    const ok = C ? await C.confirm({ title: `Chiudere ${v.nome}?`, text: 'Se lì dentro hai qualcosa di non salvato, salvalo prima: non tutti i programmi lo chiedono.', okLabel: 'Chiudi' }) : false;
    if (ok) fai(v, null);
  }

  function menuDi(opt) {
    const M = global.SN_MENU;
    const items = vociRiga(opt._bat);
    if (!M || !items.length) return;
    const r = opt.getBoundingClientRect();
    M.open({ x: r.left + 24, y: r.bottom, items });
  }

  // ── Il suggerimento ──

  function disegnaConsiglio() {
    const c = quadro.consiglio;
    n.consiglio.hidden = !c;
    n.consiglio._bat = c || null;
    n.consiglio.replaceChildren();
    if (!c) return;
    const riga2 = c.chiave && quadro.consumi ? quadro.consumi.righe.find((x) => x.chiave === c.chiave) : null;
    const nome = c.tipo === 'sospendi' ? sitoDi(riga2 && riga2.url) || c.nome : c.nome;
    const etichetta = c.tipo === 'modalita' ? `Metti ${B().nomeModalita(c.modalita).toLowerCase()}` : c.tipo === 'luminosita' ? 'Abbassa lo schermo' : ETICHETTA[c.tipo];
    let b;
    if (c.tipo === 'modalita') {
      b = el('button', 'dash-bat-tasto', etichetta);
      b.type = 'button';
      b.addEventListener('click', () => scegliModalita(c.modalita));
    } else b = tastoAzione(c.tipo === 'luminosita' ? { ...c, chiave: 'schermo', azione: LUCE } : { ...c, azione: c.tipo }, etichetta);
    const fila = el('div', 'dash-bat-consiglio-fila');
    const minuti = el('span', 'dash-bat-guadagno', `circa ${B().durataAParole(c.minuti)} in più`);
    minuti.title = 'Quanto durerebbe in più, stimato da quello che consuma adesso';
    fila.append(b, minuti);
    n.consiglio.append(el('div', 'dash-bat-consiglio-frase', c.frase), fila);
    n.consiglio.title = nome &&!c.frase.includes(nome) ? nome : '';
  }
  function togliConsiglio() {
    colFuoco(() => { n.consiglio.hidden = true; });
    n.consiglio._bat = null;
    firme.consiglio = 'null';
    if (quadro) quadro.consiglio = null;
  }

  // ── Modalità e salute ──

  function disegnaModalita() {
    const m = quadro.modalita;
    // Un computer che non dice la modalità non ha niente da scegliere.
    n.modalita.hidden = !m && misuraFatta;
    for (const b of n.modalita.children) {
      const sua = !!m && m.attuale === b.dataset.modalita;
      b.setAttribute('aria-checked', String(sua));
      b.disabled = !m || !(m.comandabile ? m.disponibili.includes(b.dataset.modalita) : sua || m.apri);
      b.title = !m || m.comandabile || sua ? SPIEGA[b.dataset.modalita]
        : `Da qui non si cambia: ${m.apri ? 'un clic apre le impostazioni del sistema' : 'si fa dal menu del desktop'}`;
    }
  }
  const apriImpostazioni = (chiave) => { d.send({ type: d.MSG.SISTEMA_APRI_IMPOSTAZIONI, chiave }).catch(() => {}); };

  async function scegliModalita(id) {
    const m = quadro && quadro.modalita;
    if (!m || m.attuale === id) return;
    if (!m.comandabile && m.apri) { apriImpostazioni(m.apri); return; }
    const questo = giro;
    const b = [...n.modalita.children].find((x) => x.dataset.modalita === id);
    if (b.classList.contains('dash-sis-occupato')) return;
    P().inAttesa(b, true);
    const r = await chiedi({ modalita: id });
    if (!aperta || questo !== giro) { if (!r.ok) avvisa(r.frase || P().NON_RISPOSTO); return; }
    P().inAttesa(b, false);
    P().mostraErrore(n.erroreModalita, r.ok ? null : r);
    if (!r.ok) return;
    quadro.modalita = { ...m, attuale: r.modalita };
    firme.modalita = '';
    disegnaModalita();
    if (n.consiglio._bat && n.consiglio._bat.tipo === 'modalita') togliConsiglio();
  }

  function disegnaSalute() {
    const s = quadro.salute;
    n.salute.lastChild.textContent = s ? `${s.percento}%` : '–';
    n.salute.title = s ? `La batteria piena tiene il ${s.percento}% di quando era nuova${s.cicli ? `, dopo ${s.cicli} cicli di carica` : ''}`
      : misuraFatta ? 'Il sistema non dice quanto teneva la batteria da nuova' : '';
  }

  // ── Il tasto destro ──

  const voce = (icon, label, onClick) => ({ type: 'item', icon: icona(icon, 16), label, onClick });
  // Senza un disegno ciascuna, le voci «Metti …» sarebbero una sola icona nel menu.
  const ICONA_MODALITA = { risparmio: 'battery', bilanciata: 'sliders', prestazioni: 'batteryCharging' };
  const domanda = (testo, opz) => () => { d.chiedi(testo, opz); };

  // Alla chat va il sito e non il titolo della scheda: il titolo lo scrive chi fa la pagina, e qui sembrerebbe detto
  // dall'utente. Il nome di un programma invece serve, e la domanda parte segnata come testo di altri.
  function perche(v) {
    const chi = v.tipo === 'scheda' ? `la scheda di ${sitoDi(v.url) || 'un sito'}` : v.tipo === 'schermo' ? 'lo schermo' : v.nome.replace(/\s+/g, ' ').slice(0, 80);
    const fatti = dettagli(v).split('\n').filter((r) => r && r !== sitoDi(v.url)).map((r) => r.charAt(0).toLowerCase() + r.slice(1)).join(', ');
    return `Perché ${chi} consuma la batteria? Adesso è circa il ${v.percento}% del consumo (${fatti}).`;
  }
  function vociRiga(v) {
    if (!v || v.tipo === 'resto') return [];
    const out = [];
    if (v.azione === 'chiudi') out.push(voce('close', 'Chiudi', () => chiudiDalMenu(v)));
    if (v.azione === LUCE) out.push(voce('windowFrame', `Abbassa al ${v.a}%`, () => fai(v, null)));
    if (v.rimetti) out.push(voce('undo', `Rimetti al ${v.rimetti}%`, () => fai({ ...v, azione: LUCE, a: v.rimetti }, null)));
    if (v.azione === 'sospendi') out.push(voce('pause', 'Sospendi', () => fai(v, null)));
    out.push(voce('help', 'Perché consuma?', domanda(perche(v), { daFuori: v.tipo === 'programma' })));
    return out;
  }
  function vociModalita() {
    const m = quadro && quadro.modalita;
    if (!m) return [];
    const out = m.comandabile ? B().MODALITA.filter((x) => m.disponibili.includes(x.id) && x.id !== m.attuale)
      .map((x) => ({ ...voce(ICONA_MODALITA[x.id], `Metti ${x.titolo.toLowerCase()}`, () => scegliModalita(x.id)), icona: ICONA_MODALITA[x.id] })) : [];
    if (m.apri) out.push(voce('options', 'Apri le impostazioni', () => apriImpostazioni(m.apri)));
    return out;
  }
  function vociSuggerimenti() {
    const accesi = !!quadro && quadro.suggerimenti !== false;
    return [voce('sparkles', accesi ? 'Spegni i suggerimenti' : 'Accendi i suggerimenti', () => {
      if (accesi) togliConsiglio();
      if (quadro) quadro.suggerimenti = !accesi;
      d.send({ type: d.MSG.UPDATE_SETTINGS, settings: { batteriaSuggerimenti: !accesi } }).catch(() => {});
    })];
  }
  function vociMenu(target) {
    const e = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    if (!aperta || !e || !host.contains(e)) return [];
    const opt = e.closest('.dash-bat-riga');
    if (opt) return vociRiga(opt._bat);
    if (e.closest('.dash-bat-consiglio')) {
      return [voce('close', 'Non adesso', () => { togliConsiglio(); chiedi({ scarta: true }); }), ...vociSuggerimenti()];
    }
    if (e.closest('.dash-bat-modalita')) return vociModalita();
    if (e.closest('.dash-bat-salute')) return [voce('help', 'Come la mantengo in salute?', domanda('Come faccio a mantenere in salute la batteria di questo computer?'))];
    if (e.closest('.dash-bat-testa, .dash-bat-curva')) return [voce('help', 'Come la faccio durare di più?', domanda('Come faccio a far durare di più la batteria, con quello che sto facendo adesso?')), ...vociSuggerimenti()];
    return [];
  }

  global.SN_DASH_BATTERIA = { init, apri, chiudi, precarica, batteriaCambiata, aperta: () => aperta };
})(typeof globalThis !== 'undefined' ? globalThis : self);
