// Le righe di ciò che aspetta l'utente e di ciò che è stato fermato (#4505), uguali nelle Preferenze e in chat. I testi
// possono venire da altri: solo textContent. Cosa c'è e cosa fa un gesto lo decide src/main/services/inSospeso.js.
// Prove: tests/guardiano.spec.mjs e tests/riflessione.spec.mjs.
(function (global) {
  'use strict';

  const IN_VISTA = 5;
  const PAGINA = 'filo://preferences/preferences.html#aspettano';
  const doc = () => global.document;
  const MSG = () => global.SN_MSG.MSG;
  const manda = async (m) => { try { return await global.chrome.runtime.sendMessage(m); } catch (_) { return null; } };
  const chiedi = (cosa, altro) => manda({ type: MSG().IN_SOSPESO, cosa, ...altro });
  const apri = (url) => manda({ type: MSG().OPEN_URL, url });
  const maiuscola = (s) => String(s || '').replace(/^./u, (c) => c.toUpperCase());
  const conPunto = (s) => (/[.!?…]$/.test(s) ? s : `${s}.`);

  const ferma = (r) => r.tipo === 'fermata' || r.tipo === 'ricordo';
  const LO_STESSO = { scrivi: 'Salvalo lo stesso', correggi: 'Cambialo lo stesso', dimentica: 'Dimenticalo lo stesso' };
  // Le parole di «Da controllare» nel Quaderno.
  const IN_ATTESA = { scrivi: 'Salva', correggi: 'Cambia', dimentica: 'Dimentica' };
  const nomeDelSi = (r) => (r.tipo === 'proposta' ? 'Approva' : r.tipo === 'attesa' ? IN_ATTESA[r.mossa] || 'Salva'
    : r.tipo === 'ricordo' ? LO_STESSO[r.mossa] || LO_STESSO.scrivi : r.riprendi ? 'Riprendi in chat' : 'Fallo lo stesso');
  const nomeDelNo = (r) => (r.tipo === 'proposta' ? 'Scarta' : r.tipo === 'attesa' ? 'Lascia stare' : 'Togli dall\'elenco');
  const gestoDelSi = (r) => (ferma(r) ? 'fallo' : 'approva');
  const siCorregge = (r) => (r.tipo === 'ricordo' || r.tipo === 'attesa') && r.mossa !== 'dimentica';
  const FATTO = { fatto: 'Fatto', salvato: 'Salvato', scartata: 'Scartata', tolta: 'Tolta', ripresa: 'Ripresa in chat' };

  function quando(ts, adesso = Date.now()) {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return { breve: '', intero: '' };
    const giorno = (x) => new Date(x).setHours(0, 0, 0, 0);
    const giorni = Math.round((giorno(adesso) - giorno(d)) / 86400000);
    const ora = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    const breve = giorni === 0 ? `oggi alle ${ora}` : giorni === 1 ? `ieri alle ${ora}` : giorni > 1 && giorni < 7 ? `${giorni} giorni fa` : d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
    return { breve, intero: d.toLocaleString('it-IT', { dateStyle: 'full', timeStyle: 'short' }) };
  }

  // Il testo di un ricordo fermato resta fuori dalla conversazione anche quando la riga ci viene trascinata.
  function comeRiferimento(r) {
    const { intero } = quando(r.quando);
    if (r.tipo === 'ricordo') return { titolo: 'Un ricordo non salvato', testo: `Un ricordo che non è stato salvato (${intero}). Il suo testo resta fuori dalla conversazione: l'utente lo legge nelle Preferenze.` };
    const testa = r.tipo === 'fermata' ? 'Un\'azione di Filo fermata prima di partire' : 'Una proposta di Filo che aspetta l\'utente';
    return { titolo: r.testo.split('\n')[0].slice(0, 120), testo: [`${testa} (${intero}):`, r.testo, r.perche && `Perché: ${r.perche}`, r.origine && `Da: ${r.origine}`].filter(Boolean).join('\n') };
  }
  const daCopiare = (r) => [r.testo, r.perche].filter(Boolean).join('\n');

  const el = (tag, classe, testo) => {
    const n = doc().createElement(tag);
    if (classe) n.className = classe;
    if (testo != null) n.textContent = testo;
    return n;
  };

  const viste = new Set();

  // `filtro`: quali righe (in chat ciò che è stato chiesto). `vuota(si)`: la pagina nasconde o mostra la sezione.
  // `decise`: anche quelle già scartate o tolte che si possono ancora annullare.
  function monta(box, { filtro = () => true, vuota = () => {}, decise = false } = {}) {
    box.classList.add('sosp-elenco');
    let righe = [];
    const fisse = [];
    let tutteAperte = false;
    let primaVolta = true;
    const aperte = new Set();
    // Ciò che l'utente ha appena deciso qui resta al suo posto col suo esito, finché non lascia la pagina.
    const esiti = new Map();
    const altre = el('button', 'sosp-altre');
    altre.type = 'button';
    altre.addEventListener('click', () => { tutteAperte = true; disegna(); });

    const cambia = (id, v) => { if (v) esiti.set(id, v); else esiti.delete(id); disegna(); };

    async function fai(r, cosa, altro = {}) {
      if (esiti.get(r.id)?.lavora) return;
      cambia(r.id, { lavora: true });
      let e = await chiedi(cosa, { id: r.id, ...altro });
      if (e && e.error === 'conferma' && e.digita) {
        const si = await global.SN_CONFIRM_UI.confirmTyped({
          title: 'Lo faccio adesso?', text: e.digita.testo, avviso: e.digita.avviso || '', guardiano: e.digita.guardiano || '', okLabel: nomeDelSi(r),
        }).catch(() => false);
        if (!si) { cambia(r.id, null); return; }
        e = await chiedi(cosa, { id: r.id, ...altro, confermato: true });
      }
      if (e && e.ok && cosa === 'annulla') { esiti.delete(r.id); await carica(); return; }
      if (e && e.ok) {
        if (e.esito === 'ripresa') apri(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(e.chat)}`);
        cambia(r.id, { testo: FATTO[e.esito] || 'Fatto', detto: e.detto || '', annulla: !!e.annulla, riga: r });
        return;
      }
      if (e && e.error === 'cambiata') { esiti.delete(r.id); aperte.add(r.id); await carica(); return; }
      if (e && e.sparita) { esiti.delete(r.id); await carica(); return; }
      const prima = cosa === 'annulla' ? esitoPrima.get(r.id) : null;
      cambia(r.id, { ...(prima || {}), errore: conPunto(maiuscola((e && e.error) || 'non ci sono riuscito: riprova')), nonVale: !!(e && e.nonVale), cosa, altro, riga: r });
    }
    const esitoPrima = new Map();
    const annulla = (r) => { esitoPrima.set(r.id, esiti.get(r.id)); return fai(r, 'annulla'); };

    function tasto(testo, classe, suClic, titolo = '') {
      const b = el('button', `sosp-tasto ${classe}`, testo);
      b.type = 'button';
      if (titolo) b.title = titolo;
      b.addEventListener('click', (ev) => { ev.stopPropagation(); suClic(); });
      return b;
    }

    function tasti(r, e) {
      const t = el('div', 'sosp-tasti');
      const si = () => fai(r, gestoDelSi(r));
      const no = () => fai(r, 'scarta');
      if (e && e.lavora) {
        t.append(el('span', 'sosp-esito sosp-lavora', 'Un attimo…'));
      } else if (e && e.testo) {
        const s = el('span', 'sosp-esito', e.testo);
        if (e.detto) s.title = e.detto;
        t.append(s);
        if (e.annulla) t.append(tasto('Annulla', '', () => annulla(r), 'Rimetti com’era'));
      } else if (e && e.nonVale) {
        t.append(tasto(nomeDelNo(r), '', no));
      } else if (e && e.errore) {
        t.append(el('span', 'sosp-esito', 'Non riuscito'), tasto('Riprova', '', () => fai(r, e.cosa, e.altro)));
      } else {
        t.append(tasto(nomeDelSi(r), ferma(r) ? '' : 'sosp-pieno', si));
        if (!ferma(r)) t.append(tasto(nomeDelNo(r), '', no));
      }
      return t;
    }

    function correggi(r, n) {
      const corpo = n.querySelector('.sosp-corpo');
      if (!corpo || corpo.querySelector('textarea')) return;
      const campo = el('textarea', 'sosp-campo');
      campo.value = r.ricordo || '';
      campo.rows = 2;
      campo.setAttribute('aria-label', 'Il ricordo corretto');
      const chiudi = () => { n._firma = ''; n._scrive = false; disegna(); };
      const salva = () => { const t = campo.value.trim(); if (!t) return; n._scrive = false; fai(r, 'correggi', { testo: t }); };
      campo.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); salva(); }
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); chiudi(); }
      });
      corpo.querySelector('.sosp-cosa').replaceWith(campo);
      const t = el('div', 'sosp-tasti');
      t.append(tasto('Salva', 'sosp-pieno', salva), tasto('Annulla', '', chiudi));
      n.querySelector('.sosp-tasti').replaceWith(t);
      n._scrive = true;
      campo.focus();
      campo.select();
    }

    function costruisci(r) {
      const e = esiti.get(r.id);
      const n = el('div', 'sosp-riga');
      n.dataset.id = r.id;
      n.dataset.tipo = r.tipo;
      n.draggable = true;
      const aperta = aperte.has(r.id);
      n.classList.toggle('sosp-aperta', aperta);
      n.classList.toggle('sosp-decisa', !!(e && e.testo));
      const corpo = el('div', 'sosp-corpo');
      corpo.tabIndex = 0;
      corpo.setAttribute('role', 'button');
      corpo.setAttribute('aria-expanded', String(aperta));
      const gira = () => { if (aperte.has(r.id)) aperte.delete(r.id); else aperte.add(r.id); disegna(); };
      corpo.addEventListener('click', () => { if (!String(global.getSelection?.() || '') && !n._scrive) gira(); });
      corpo.addEventListener('keydown', (ev) => { if (ev.target === corpo && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); gira(); } });
      const cosa = el('div', 'sosp-cosa');
      cosa.append(el('span', 'sosp-segno', ferma(r) ? 'Fermata' : 'Aspetta te'), el('span', 'sosp-testo', maiuscola(aperta ? r.testo : r.testo.replace(/\s*\n\s*/g, ' '))));
      corpo.append(cosa);
      const perche = e && e.errore ? e.errore : r.cambiata || r.perche;
      if (perche) corpo.append(el('div', 'sosp-perche', maiuscola(perche)));
      const t = quando(r.quando);
      const piede = el('div', 'sosp-piede');
      if (r.origine) piede.append(el('span', 'sosp-origine', r.origine));
      const ora = el('span', '', t.breve);
      ora.title = t.intero;
      piede.append(ora);
      if (r.volte > 1) piede.append(el('span', '', `${r.volte} volte`));
      corpo.append(piede);
      if (aperta && r.dettagli) corpo.append(el('div', 'sosp-perche', r.dettagli));
      n.append(corpo, tasti(r, e));
      n._riga = r;
      return n;
    }

    // Le righe decise qui stanno dov'erano: dopo quella che avevano sopra.
    function inOrdine() {
      const out = righe.filter(filtro);
      const ci = new Set(out.map((r) => r.id));
      const prima = [...box.querySelectorAll('.sosp-riga')].map((n) => n._riga);
      prima.forEach((r, i) => {
        if (ci.has(r.id) || !esiti.get(r.id)) return;
        const sopra = prima.slice(0, i).reverse().find((x) => ci.has(x.id));
        out.splice(sopra ? out.findIndex((x) => x.id === sopra.id) + 1 : 0, 0, r);
        ci.add(r.id);
      });
      return [...out, ...fisse.filter((r) => !ci.has(r.id) && esiti.has(r.id))];
    }

    function disegna() {
      const tutte = inOrdine();
      let n = 0;
      const inVista = tutteAperte ? tutte : tutte.filter((r) => !ferma(r) || ++n <= IN_VISTA || esiti.has(r.id));
      const vecchi = new Map([...box.querySelectorAll('.sosp-riga')].map((x) => [x.dataset.id, x]));
      const nodi = inVista.map((r) => {
        const e = esiti.get(r.id);
        const firma = JSON.stringify([r, e && { ...e, riga: null }, aperte.has(r.id)]);
        const v = vecchi.get(r.id);
        if (v && (v._firma === firma || v._scrive)) return v;
        const nuovo = costruisci(r);
        nuovo._firma = firma;
        const fuoco = v && v.contains(doc().activeElement) ? (doc().activeElement.className || '') : '';
        if (v) v.replaceWith(nuovo);
        // Il secondo gesto cade nello stesso punto anche da tastiera.
        if (fuoco) (fuoco.includes('sosp-tasto') ? nuovo.querySelector('.sosp-tasto') : nuovo.querySelector('.sosp-corpo'))?.focus({ preventScroll: true });
        return nuovo;
      });
      const vivi = new Set(nodi);
      for (const x of box.querySelectorAll('.sosp-riga')) if (!vivi.has(x)) x.remove();
      nodi.forEach((x, i) => { if (box.children[i] !== x) box.insertBefore(x, box.children[i] || null); });
      const nascoste = tutte.length - inVista.length;
      if (nascoste > 0) { altre.textContent = nascoste === 1 ? 'Mostra l’altra' : `Mostra gli altri ${nascoste}`; box.append(altre); } else altre.remove();
      vuota(!tutte.length);
    }

    let giro = 0;
    async function carica() {
      const mio = ++giro;
      const r = await chiedi('elenco');
      if (mio !== giro) return;
      if (r && r.ok) righe = r.righe;
      else if (!primaVolta) return;
      if (primaVolta && r && r.ok) {
        for (const d of r.decise.filter((x) => decise && filtro(x.riga))) {
          fisse.push(d.riga);
          esiti.set(d.riga.id, { testo: FATTO[d.esito], annulla: true, riga: d.riga });
        }
      }
      primaVolta = false;
      disegna();
    }

    const vista = { box, carica, fai, correggi, annulla, esito: (id) => esiti.get(id) };
    viste.add(vista);
    vista.pronta = carica();
    return vista;
  }

  // ── Tasto destro, trascinamento, aggiornamenti ───────────────────────────
  function rigaDi(target) {
    const n = target && target.nodeType !== 1 ? target.parentElement : target;
    const nodo = n && n.closest ? n.closest('.sosp-riga') : null;
    const vista = nodo && [...viste].find((v) => v.box.contains(nodo));
    return vista ? { nodo, vista, r: nodo._riga } : null;
  }

  async function copia(r) {
    try { await global.navigator.clipboard.writeText(daCopiare(r)); global.SN_POPUP?.showToast?.('Copiato'); } catch (_) {}
  }

  // Dal tasto destro di una riga che sta altrove (la home, una risposta) all'elenco intero.
  function voceVediTutte(elemento) {
    const I = global.SN_ICONS || {};
    return { type: 'item', icon: typeof I.openTab === 'function' ? I.openTab(16) : '', label: 'Vedi tutte', elemento, onClick: () => apri(PAGINA) };
  }

  function vociMenu(target) {
    const t = rigaDi(target);
    if (!t) return [];
    const { r, vista, nodo } = t;
    const I = global.SN_ICONS || {};
    const voce = (label, nome, onClick) => ({ type: 'item', icon: typeof I[nome] === 'function' ? I[nome](16) : '', label, elemento: nodo, onClick });
    const deciso = vista.esito(r.id);
    const aperta = !deciso || !!deciso.errore;
    const S = global.SN_SIDEBAR;
    const [da, dove] = r.id.split(':');
    return [
      ...(!aperta && deciso.annulla ? [voce('Annulla', 'undo', () => vista.annulla(r))] : []),
      ...(aperta && !(deciso && deciso.nonVale) ? [voce(nomeDelSi(r), 'check', () => vista.fai(r, gestoDelSi(r)))] : []),
      ...(aperta && siCorregge(r) ? [voce('Correggi', 'pencil', () => vista.correggi(r, nodo))] : []),
      ...(aperta && !ferma(r) ? [voce(nomeDelNo(r), 'close', () => vista.fai(r, 'scarta'))] : []),
      ...(r.chat ? [voce('Vai alla conversazione', 'openTab', () => apri(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(r.chat)}`))] : []),
      ...(S && S.chiediDaPagina && global.location.protocol === 'filo:' ? [voce('Parlane con Filo', 'filoLogo', () => S.chiediDaPagina('', { riferimento: comeRiferimento(r) }))] : []),
      ...(da === 'p' ? [voce('Apri la mail', 'openTab', () => manda({ type: MSG().POSTA, cosa: 'apri', id: dove }))] : []),
      ...(da === 'r' ? [voce('Apri la riflessione', 'openTab', () => apri('filo://preferences/preferences.html#sec-riflessione'))] : []),
      voce('Copia il testo', 'copy', () => copia(r)),
      ...(doc().getElementById('aspettano') ? [] : [voceVediTutte(nodo)]),
      ...(aperta && ferma(r) ? [voce('Togli dall’elenco', 'trash', () => vista.fai(r, 'scarta'))] : []),
    ];
  }

  function avvia() {
    global.SN_VOCI_PAGINA = Array.isArray(global.SN_VOCI_PAGINA) ? global.SN_VOCI_PAGINA : [];
    global.SN_VOCI_PAGINA.push(vociMenu);
    doc().addEventListener('dragstart', (e) => {
      const t = rigaDi(e.target);
      if (!t || !e.dataTransfer || t.nodo._scrive) return;
      const rif = comeRiferimento(t.r);
      e.dataTransfer.setData('text/plain', t.r.tipo === 'ricordo' ? rif.testo : daCopiare(t.r));
      global.SN_TRASCINO_INTERNO?.parte(e.dataTransfer, 'riferimento', rif);
      e.dataTransfer.effectAllowed = 'copy';
    });
    const M = MSG();
    const CAMBIANO = new Set([M.IN_SOSPESO_CAMBIATO, M.CAMBI_AGGIORNATI, M.POSTA_CAMBIATA, M.FILO_MEMORY_CHANGED, M.FILO_LEZIONI_IMPARATE, M.FILO_CHATS_UPDATED].filter(Boolean));
    let presto = null;
    const rileggi = () => {
      clearTimeout(presto);
      presto = setTimeout(() => { for (const v of viste) { if (v.box.isConnected) v.carica(); else viste.delete(v); } }, 80);
    };
    try { global.chrome.runtime.onMessage.addListener((m) => { if (viste.size && m && CAMBIANO.has(m.type)) rileggi(); }); } catch (_) {}
    doc().addEventListener('visibilitychange', () => { if (viste.size && !doc().hidden) rileggi(); });
  }

  global.SN_SOSPESI = { monta, PAGINA, voceVediTutte };
  if (global.document) avvia();
})(typeof globalThis !== 'undefined' ? globalThis : window);
