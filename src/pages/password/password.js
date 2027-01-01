// La pagina delle password, degli indirizzi e delle carte salvati (#1762). Un segreto arriva qui solo quando l'utente lo
// chiede, una voce alla volta, e se ne va quando la scheda passa dietro. Qui i content script non girano: niente Aiuto né
// menu di Filo che leggano la pagina (patterns/i-segreti-salvati-escono-solo-nel-campo-scelto.md). Prove: tests/password-pagina.spec.mjs.

(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const K = window.SN_CAMPO_CREDENZIALI;
  const CSV = window.SN_CSV_PASSWORD;
  const ICONS = window.SN_ICONS || {};
  const $ = (id) => document.getElementById(id);
  const icona = (nome, size) => (typeof ICONS[nome] === 'function' ? ICONS[nome](size) : '');
  const NASCOSTO = '••••••••';
  const MOSTRATO_MS = 60 * 1000;

  const PARTI = {
    accessi: {
      titolo: 'Password', aggiungi: 'Aggiungi', vuota: 'Dopo un accesso su un sito Filo ti chiede se salvarla.', icona: 'key',
      nome: (x) => x.sito, dettaglio: (x) => x.utente, tolta: 'Password cancellata.', ordine: (x) => `${x.sito} ${x.utente}`,
      campi: [['origine', 'Sito'], ['utente', 'Nome utente o email'], ['password', 'Password', 'segreto'], ['note', 'Note', 'nota']],
    },
    indirizzi: {
      titolo: 'Indirizzi', aggiungi: 'Aggiungi', vuota: 'Dopo un modulo con un indirizzo Filo ti chiede se salvarlo.', icona: 'home',
      nome: (x) => [x.nome, x.cognome].filter(Boolean).join(' ') || x.azienda || x.via || x.email || x.telefono,
      dettaglio: (x) => [x.via, x.cap, x.citta, x.paese].filter(Boolean).join(', '), tolta: 'Indirizzo cancellato.',
      campi: [['nome', 'Nome'], ['cognome', 'Cognome'], ['azienda', 'Azienda'], ['via', 'Via e numero'], ['via2', 'Interno, scala'], ['cap', 'CAP'],
        ['citta', 'Città'], ['provincia', 'Provincia'], ['paese', 'Paese'], ['telefono', 'Telefono'], ['email', 'Email']],
    },
    carte: {
      titolo: 'Carte', aggiungi: 'Aggiungi', vuota: 'Il codice di sicurezza non si salva mai.', icona: 'credits',
      nome: (x) => `${x.circuito} ${x.ultime}`, dettaglio: (x) => [x.nome, x.scadenza].filter(Boolean).join(', '), tolta: 'Carta cancellata.',
      campi: [['numero', 'Numero', 'segreto'], ['scadenza', 'Scadenza (MM/AA)'], ['nome', 'Intestatario'], ['note', 'Note', 'nota']],
    },
  };
  const TIPI = Object.keys(PARTI);
  for (const p of Object.values(PARTI)) p.ordine = p.ordine || p.nome;

  let dati = null;
  let filtro = '';
  let aperta = null; // il modulo aperto: { tipo, id, el, campi, nuovo }
  const righe = new Map(); // `${tipo} ${id}` → { el, segna }

  const chiedi = (op, extra) => Promise.resolve(chrome.runtime.sendMessage({ type: MSG.PASSWORD_PAGINA, op, ...extra }))
    .then((r) => r || { ok: false }, () => ({ ok: false }));
  const erroreDi = (r) => (r && r.error && r.error !== 'forbidden' ? r.error : 'Non ci sono riuscito. Riprova.');

  function crea(tag, classe, testo) {
    const el = document.createElement(tag);
    if (classe) el.className = classe;
    if (testo !== undefined) el.textContent = testo;
    return el;
  }
  function bottone(testo, classe, fn) {
    const b = crea('button', `sn-btn ${classe || ''}`.trim(), testo);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  function tasto(nome, etichetta, fn) {
    const b = crea('button', 'pw-ico');
    b.type = 'button';
    b.title = etichetta;
    b.setAttribute('aria-label', etichetta);
    b.innerHTML = icona(nome, 16);
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(b); });
    return b;
  }

  function flash(testo, azione) {
    const el = $('flash');
    el.replaceChildren(crea('span', '', testo));
    if (azione) {
      const b = crea('button', '', azione[0]);
      b.type = 'button';
      b.addEventListener('click', () => { el.hidden = true; azione[1](); });
      el.appendChild(b);
    }
    el.hidden = false;
    window.SN_AVVISI.aTempo(el, azione ? 8000 : window.SN_AVVISI.CONFERMA_MS, () => { el.hidden = true; }, { pulsante: !!azione });
  }

  // ── Azioni ────────────────────────────────────────────────────────────────

  async function copia(tipo, x, campo, detto) {
    const r = await chiedi('copia', { tipo, id: x.id, campo });
    flash(r.ok ? (r.secondi ? `${detto} negli appunti per un minuto.` : `${detto} negli appunti.`) : erroreDi(r));
  }

  async function togli(tipo, x) {
    const r = await chiedi('togli', { tipo, id: x.id });
    if (!r.ok) { flash(erroreDi(r)); return; }
    if (aperta && aperta.id === x.id) chiudi();
    flash(PARTI[tipo].tolta, ['Annulla', () => rimetti(x)]);
  }

  async function rimetti(x) {
    const r = await chiedi('ripristina', { id: x.id });
    if (!r.ok) flash(erroreDi(r));
  }

  async function eliminaPerSempre(x) {
    const si = await window.SN_CONFIRM_UI.confirm({ title: 'Elimini per sempre?', text: `${PARTI[x.tipo].nome(x)} non si potrà più recuperare.`, okLabel: 'Elimina' });
    if (!si) return;
    const r = await chiedi('elimina', { id: x.id });
    if (!r.ok) flash(erroreDi(r));
  }

  async function svuota() {
    const n = dati.cestino.length;
    const si = await window.SN_CONFIRM_UI.confirm({ title: 'Elimini tutto per sempre?', text: n === 1 ? 'La voce cancellata non si potrà più recuperare.' : `Le ${n} voci cancellate non si potranno più recuperare.`, okLabel: 'Elimina' });
    if (!si) return;
    const r = await chiedi('elimina', { tutte: true });
    if (!r.ok) flash(erroreDi(r));
  }

  async function mai(origine, si) {
    const r = await chiedi('mai', { origine, mai: si });
    if (!r.ok) flash(erroreDi(r));
    else if (!si) flash('Su questo sito Filo te lo chiederà di nuovo.', ['Annulla', () => mai(origine, true)]);
  }

  const quante = (n, una, tante) => (n === 1 ? `1 ${una}` : `${n} ${tante}`);

  // Da un altro browser Filo apre la sua scheda del sì; senza uno supportato resta il file.
  const daBrowser = () => (dati.browser ? chiedi('porta').then((r) => { if (!r.ok) flash(erroreDi(r)); }) : importa());
  const nomeImporta = () => (!dati.browser ? 'Importa da un file' : `Importa da ${dati.browser.nome || 'un altro browser'}`);

  async function importa(file, trovato = '') {
    const f = await (trovato ? chiedi('importaTrovato', { id: trovato }) : file ? chiedi('importaFile', { file }) : chiedi('importaScegli'));
    if (f.annullato) return;
    if (!f.ok) { flash(erroreDi(f)); return; }
    const saltate = f.senzaSito + f.senzaPassword + f.scartate;
    const parti = [
      f.nuove ? `${quante(f.nuove, 'password nuova', 'password nuove')} da aggiungere.` : 'Nessuna password nuova.',
      f.uguali ? `${quante(f.uguali, 'c’è già, uguale', 'ci sono già, uguali')}.` : '',
      f.diverse ? `${quante(f.diverse, 'c’è già ma nel file è diversa', 'ci sono già ma nel file sono diverse')}.` : '',
      saltate ? `${quante(saltate, 'riga saltata', 'righe saltate')}: ${[f.senzaSito && `${f.senzaSito} senza un sito web`, f.senzaPassword && `${f.senzaPassword} senza password`, f.scartate && `${f.scartate} che non si possono salvare`].filter(Boolean).join(', ')}.` : '',
    ].filter(Boolean);
    if (!f.nuove && !f.diverse) {
      await window.SN_CONFIRM_UI.confirm({ title: f.nome, text: parti.join('\n'), okLabel: 'Va bene' });
    } else {
      const scelta = await window.SN_CONFIRM_UI.confirm({
        title: `Importi da ${f.nome}?`, text: parti.join('\n'),
        okLabel: f.diverse ? 'Importa e tieni le mie' : 'Importa', altroLabel: f.diverse ? 'Importa e usa quelle del file' : '',
      });
      if (!scelta) return;
      const r = await chiedi('importa', { gettone: f.gettone, usaFile: scelta === 'altro' });
      if (!r.ok) { flash(erroreDi(r)); return; }
      const n = r.nuove + (scelta === 'altro' ? r.diverse : 0);
      flash(n === 1 ? 'Importata 1 password.' : `Importate ${n} password.`);
    }
    const via = await window.SN_CONFIRM_UI.confirm({ title: 'Butti il file?', text: `In ${f.nome} le password sono in chiaro: chi apre il file le legge. Lo sposto nel cestino del computer?`, okLabel: 'Sposta nel cestino', cancelLabel: 'Tienilo' });
    if (!via) return;
    const c = await chiedi('cestinaCsv', { gettone: f.gettone });
    flash(c.ok ? 'File nel cestino.' : erroreDi(c));
  }

  // ── Il modulo di una voce ─────────────────────────────────────────────────

  // Le password diverse che avevano gli altri browser: coperte finché non le si chiede, e mai proposte nei siti.
  const nomeAltra = (a) => (a.da ? `In ${a.da} era diversa` : 'Quella che aveva Filo');

  async function usaAltra(chi) {
    const r = await chiedi('usaAltra', chi);
    flash(r.ok ? 'Password scambiata.' : erroreDi(r), r.ok ? ['Annulla', () => chiedi('usaAltra', chi)] : null);
  }
  async function togliAltra(chi) {
    const r = await chiedi('togliAltra', chi);
    flash(r.ok ? 'Password tolta.' : erroreDi(r), r.ok ? ['Annulla', () => chiedi('rimettiAltra', chi)] : null);
  }
  async function copiaAltra(chi) {
    const r = await chiedi('copiaAltra', chi);
    flash(r.ok ? 'Password negli appunti per un minuto.' : erroreDi(r));
  }

  function rigaAltra(m, a) {
    const chi = { id: m.id, quale: a.id };
    const el = crea('div', 'pw-altra');
    const b = crea('button', '', NASCOSTO);
    b.type = 'button';
    b.title = 'Mostra';
    const r = { el, bottone: b, chiara: false, timer: null };
    b.addEventListener('click', async () => {
      if (r.chiara) { copriAltra(r); return; }
      const v = await chiedi('mostraAltra', chi);
      if (!v.ok) { flash(erroreDi(v)); return; }
      if (aperta !== m || !el.isConnected) return;
      r.chiara = true;
      b.textContent = v.password;
      b.title = 'Nascondi';
      clearTimeout(r.timer);
      r.timer = setTimeout(() => copriAltra(r), MOSTRATO_MS);
    });
    el.append(crea('span', '', nomeAltra(a)), b);
    vociDi.set(el, () => [['Usa questa', () => usaAltra(chi)], ['Copia', () => copiaAltra(chi)], ['Togli', () => togliAltra(chi)]]);
    return r;
  }

  function segnaAltre(m) {
    for (const r of m.altre || []) { clearTimeout(r.timer); r.el.remove(); }
    m.altre = (m.x.altre || []).map((a) => rigaAltra(m, a));
    m.el.querySelector('.pw-piede').before(...m.altre.map((r) => r.el));
  }

  function copriAltra(r) {
    clearTimeout(r.timer);
    r.chiara = false;
    r.bottone.textContent = NASCOSTO;
    r.bottone.title = 'Mostra';
  }

  const nascosto = (c) => !!c.coperto;
  function inChiaro(c, si) {
    if (c.come !== 'segreto') return;
    const nome = si ? 'Nascondi' : 'Mostra';
    c.el.type = si ? 'text' : 'password';
    c.occhio.innerHTML = icona(si ? 'eyeOff' : 'eye', 16);
    c.occhio.title = nome;
    c.occhio.setAttribute('aria-label', nome);
  }

  function scopri(m, d) {
    for (const c of m.campi.values()) {
      if (!c.coperto) continue;
      c.coperto = false;
      c.el.value = c.prima = String(d[c.chiave] || '');
      c.el.readOnly = false;
      c.el.placeholder = '';
      inChiaro(c, true);
    }
    clearTimeout(m.timer);
    m.timer = setTimeout(() => copri(m), MOSTRATO_MS);
  }

  function copri(m) {
    clearTimeout(m.timer);
    if (m.nuovo) return;
    for (const r of m.altre || []) copriAltra(r);
    for (const c of m.campi.values()) {
      if (!c.come || c.coperto) continue;
      // Una modifica a metà resta scritta, coperta: si salva quando l'utente esce dal campo.
      inChiaro(c, false);
      if (c.el.value !== c.prima) continue;
      c.coperto = true;
      c.el.value = c.prima = '';
      c.el.placeholder = c.come === 'nota' && !m.x.conNote ? '' : m.tipo === 'carte' && c.come === 'segreto' ? m.x.ultime : NASCOSTO;
      if (c.come === 'nota') c.el.readOnly = !!m.x.conNote;
      if (c.come === 'nota' && !m.x.conNote) c.coperto = false;
    }
  }

  async function mostra(m) {
    const r = await chiedi('mostra', { tipo: m.tipo, id: m.id });
    if (!r.ok) { flash(erroreDi(r)); return; }
    if (aperta === m) scopri(m, r.dati);
  }

  function leggiModulo(m, soloToccati) {
    const out = {};
    for (const c of m.campi.values()) {
      const v = c.el.value;
      if (c.coperto && !v) continue;
      if (soloToccati && v === c.prima) continue;
      if (c.chiave !== 'scadenza') { out[c.chiave] = v; continue; }
      const s = K.leggiScadenza(v);
      out.mese = s ? s.mese : '';
      out.anno = s ? s.anno : '';
    }
    return out;
  }

  // Ogni modifica si salva uscendo dal campo; una voce nuova quando l'utente dice Salva.
  async function salva(m) {
    const d = leggiModulo(m, !m.nuovo);
    if (!Object.keys(d).length) { m.errore.textContent = ''; return true; }
    const scritti = [...m.campi.values()].map((c) => [c, c.el.value]);
    const r = await chiedi('scrivi', { tipo: m.tipo, id: m.nuovo ? '' : m.id, dati: d });
    m.errore.textContent = r.ok ? '' : erroreDi(r);
    if (!r.ok) return false;
    for (const [c, v] of scritti) c.prima = v;
    if (m.nuovo) {
      chiudi();
      await carica();
      flash(r.esito === 'uguale' ? 'C’era già.' : r.esito === 'aggiornata' ? 'C’era già: l’ho aggiornata.' : 'Salvata.');
      const riga = righe.get(`${m.tipo} ${r.id}`);
      if (riga) riga.el.scrollIntoView({ block: 'nearest' });
    } else if (!r.fermo) flash('Salvato.');
    return true;
  }

  // Col www e senza sono due siti diversi, e la password si propone solo in quello scritto.
  function valePer(scritto) {
    const o = CSV.origineDi(scritto);
    if (!o) return '';
    const sito = CSV.nomeDelSito(o);
    const altro = /^www\./.test(sito) ? sito.slice(4) : /^[^./:]+\.[^./:]+$/.test(sito) ? `www.${sito}` : '';
    return `Vale solo per ${sito}${altro ? `, non per ${altro}` : ''}.`;
  }

  function costruisci(tipo, x, nuovo) {
    const m = { tipo, id: x.id || '', x, nuovo, campi: new Map(), el: crea('form', 'pw-modulo'), timer: null };
    m.el.addEventListener('submit', (e) => { e.preventDefault(); if (m.nuovo) salva(m); else document.activeElement.blur(); });
    for (const [chiave, etichetta, come] of PARTI[tipo].campi) {
      const label = crea('label', come === 'nota' ? 'pw-largo' : '', etichetta);
      const box = crea('span', `pw-campo${come === 'segreto' ? ' pw-segreto' : ''}`);
      const el = crea(come === 'nota' ? 'textarea' : 'input');
      if (come !== 'nota') el.type = come === 'segreto' && !nuovo ? 'password' : 'text'; else el.rows = 1;
      el.name = chiave;
      el.autocomplete = 'off';
      el.spellcheck = false;
      // Copiato con la tastiera o dal menu: fuori dalla cronologia e via dopo un minuto, come col pulsante.
      if (come) for (const ev of ['copy', 'cut']) el.addEventListener(ev, () => setTimeout(() => chiedi('copiata'), 0));
      const c = { chiave, come, el, prima: '' };
      if (come && !nuovo) { c.el.value = '\u0000'; c.prima = '\u0000'; } else el.value = c.prima = nuovo ? '' : String(x[chiave] || '');
      if (nuovo && x[chiave]) el.value = x[chiave];
      box.appendChild(el);
      if (come === 'segreto' && !nuovo) {
        const s = crea('span', 'pw-strumenti');
        c.occhio = tasto('eye', 'Mostra', () => { if (nascosto(c)) mostra(m); else if (c.el.type === 'password') inChiaro(c, true); else copri(m); });
        s.append(c.occhio, tasto('copy', 'Copia', () => copia(tipo, x, chiave, tipo === 'carte' ? 'Numero' : 'Password')));
        box.appendChild(s);
      }
      if (come === 'nota') el.addEventListener('focus', () => { if (nascosto(c)) mostra(m); });
      if (!nuovo) el.addEventListener('change', () => { salva(m); });
      if (chiave === 'origine') el.addEventListener('input', () => { m.vale.textContent = el.value === c.prima ? '' : valePer(el.value); });
      label.appendChild(box);
      m.el.appendChild(label);
      m.campi.set(chiave, c);
    }
    const piede = crea('div', 'pw-piede');
    if (nuovo) {
      const ok = bottone('Salva', '', () => {});
      ok.type = 'submit';
      piede.append(ok, bottone('Annulla', 'sn-btn-secondary', chiudi));
    } else piede.append(bottone('Cancella', 'sn-btn-danger', () => togli(tipo, x)));
    m.errore = crea('span', 'pw-errore');
    m.errore.setAttribute('role', 'alert');
    m.vale = crea('span', 'pw-vale');
    m.vale.setAttribute('role', 'status');
    piede.append(m.errore, m.vale);
    m.el.appendChild(piede);
    if (!nuovo) segnaAltre(m);
    copri(m);
    return m;
  }

  function chiudi() {
    if (!aperta) return;
    const m = aperta;
    aperta = null;
    clearTimeout(m.timer);
    if (!m.nuovo) salva(m);
    m.el.remove();
    const riga = m.nuovo ? null : righe.get(`${m.tipo} ${m.id}`);
    if (riga) riga.bottone.setAttribute('aria-expanded', 'false');
  }

  function apri(tipo, id) {
    const riga = righe.get(`${tipo} ${id}`);
    if (!riga) return false;
    if (aperta && aperta.id === id) return true;
    chiudi();
    aperta = costruisci(tipo, riga.x, false);
    riga.el.appendChild(aperta.el);
    riga.bottone.setAttribute('aria-expanded', 'true');
    return true;
  }

  function nuova(tipo, x = {}) {
    chiudi();
    aperta = costruisci(tipo, x, true);
    const s = sezioni.get(tipo);
    s.lista.before(aperta.el);
    s.el.scrollIntoView({ block: 'start' });
    const primo = [...aperta.campi.values()].find((c) => !c.el.value);
    if (primo) primo.el.focus();
  }

  // ── Tasto destro ──────────────────────────────────────────────────────────

  let menu = null;
  function chiudiMenu() {
    if (!menu) return;
    menu.el.remove();
    const { prima } = menu;
    menu = null;
    if (prima && prima.isConnected) prima.focus({ preventScroll: true });
  }
  function apriMenu(voci, x, y) {
    chiudiMenu();
    if (!voci.length) return;
    const el = crea('div', 'sn-select-pop pw-menu');
    el.setAttribute('role', 'menu');
    const opzioni = voci.map(([testo, fn]) => {
      const o = crea('div', 'sn-select-option', testo);
      o.setAttribute('role', 'menuitem');
      o.tabIndex = -1;
      o.addEventListener('mouseenter', () => evidenzia(opzioni.indexOf(o)));
      // Il fuoco resta dov'era: incollare e copiare agiscono su quel campo.
      o.addEventListener('mousedown', (e) => e.preventDefault());
      o.addEventListener('click', () => { chiudiMenu(); fn(); });
      el.appendChild(o);
      return o;
    });
    let i = -1;
    const evidenzia = (n) => { i = (n + opzioni.length) % opzioni.length; opzioni.forEach((o, k) => o.classList.toggle('sn-hover', k === i)); };
    document.body.appendChild(el);
    el.style.left = `${Math.max(4, Math.min(x, innerWidth - el.offsetWidth - 4))}px`;
    el.style.top = `${Math.max(4, Math.min(y, innerHeight - el.offsetHeight - 4))}px`;
    menu = { el, prima: document.activeElement, tasto: (e) => {
      if (e.key === 'Escape' || e.key === 'Tab') chiudiMenu();
      else if (e.key === 'ArrowDown') evidenzia(i + 1);
      else if (e.key === 'ArrowUp') evidenzia(i < 0 ? opzioni.length - 1 : i - 1);
      else if (e.key === 'Enter' || e.key === ' ') { if (i >= 0) opzioni[i].click(); } else return;
      e.preventDefault();
      e.stopPropagation();
    } };
  }
  document.addEventListener('keydown', (e) => { if (menu) menu.tasto(e); }, true);
  document.addEventListener('mousedown', (e) => { if (menu && !menu.el.contains(e.target)) chiudiMenu(); }, true);
  window.addEventListener('scroll', () => chiudiMenu(), true);
  window.addEventListener('resize', () => chiudiMenu());

  function vociDelCampo(el) {
    const scelto = el.selectionStart !== el.selectionEnd;
    const chiaro = el.type !== 'password';
    return [
      ...(scelto && chiaro && !el.readOnly ? [['Taglia', () => document.execCommand('cut')]] : []),
      ...(scelto && chiaro ? [['Copia', () => document.execCommand('copy')]] : []),
      ...(!el.readOnly ? [['Incolla', async () => { const t = await navigator.clipboard.readText().catch(() => ''); el.focus(); if (t) document.execCommand('insertText', false, t); }]] : []),
      ...(el.value ? [['Seleziona tutto', () => el.select()]] : []),
    ];
  }

  function vociDellaRiga(tipo, x) {
    const v = [];
    if (tipo === 'accessi') {
      if (x.utente) v.push(['Copia il nome utente', () => copia(tipo, x, 'utente', 'Nome utente')]);
      v.push(['Copia la password', () => copia(tipo, x, 'password', 'Password')]);
      v.push(['Apri il sito', () => { window.open(x.origine, '_blank', 'noopener'); }]);
    } else if (tipo === 'carte') v.push(['Copia il numero', () => copia(tipo, x, 'numero', 'Numero')]);
    v.push(['Modifica', () => apri(tipo, x.id)]);
    v.push(['Cancella', () => togli(tipo, x)]);
    return v;
  }

  const vociDi = new WeakMap();
  document.addEventListener('contextmenu', (e) => {
    const campo = e.target.closest('input, textarea');
    let voci = campo ? vociDelCampo(campo) : [];
    for (let n = e.target; !campo && n && !voci.length; n = n.parentElement) if (vociDi.has(n)) voci = vociDi.get(n)();
    if (!voci.length) return;
    e.preventDefault();
    const r = e.target.getBoundingClientRect();
    apriMenu(voci, e.clientX || r.left + 20, e.clientY || r.bottom);
  });
  // Trascinata in una chat, una voce arriverebbe a un modello.
  document.addEventListener('dragstart', (e) => e.preventDefault());
  // Il file con le password lasciato qui si importa; da buttarlo lo si chiede, perché qui nessuno l'ha ancora detto.
  const conFile = (e) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  document.addEventListener('dragover', (e) => { if (conFile(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  document.addEventListener('drop', (e) => {
    if (!conFile(e)) return;
    e.preventDefault();
    const file = e.dataTransfer.files[0] && window.filo.percorsoDelFile(e.dataTransfer.files[0]);
    if (file) importa(file);
  });

  // ── Disegno ───────────────────────────────────────────────────────────────

  const sezioni = new Map();
  const bImporta = crea('button', 'sn-btn sn-btn-secondary');
  bImporta.type = 'button';
  function sezione(chiave, titolo, bottoni) {
    const el = crea('section', 'pw-sezione');
    el.id = `sez-${chiave}`;
    const testa = crea('div', 'pw-titolo');
    testa.append(crea('h2', '', titolo), ...bottoni);
    const lista = crea('ul', 'pw-lista');
    const vuota = crea('div', 'pw-vuota');
    el.append(testa, lista, vuota);
    $('sezioni').appendChild(el);
    const s = { el, lista, vuota, bottoni };
    sezioni.set(chiave, s);
    return s;
  }
  for (const t of TIPI) {
    const b = [bottone(PARTI[t].aggiungi, 'sn-btn-secondary', () => nuova(t))];
    if (t === 'accessi') {
      bImporta.addEventListener('click', daBrowser);
      vociDi.set(bImporta, () => (dati && dati.browser ? [['Importa da un file…', () => importa()]] : []));
      b.unshift(bImporta);
    }
    sezione(t, PARTI[t].titolo, b).vuota.textContent = PARTI[t].vuota;
  }
  sezione('esclusi', 'Siti dove non chiede di salvare', []);
  sezione('cancellate', 'Cancellate', [bottone('Elimina tutte', 'sn-btn-secondary', () => svuota())]);

  // Le righe si riusano e si spostano solo se cambia l'ordine: il modulo aperto e il fuoco restano dove sono.
  function metti(chiave, tipo, voci, disegna) {
    const s = sezioni.get(chiave);
    const tenute = new Set();
    let dopo = s.lista.firstElementChild;
    for (const x of voci) {
      const k = `${chiave} ${x.id || x.origine}`;
      tenute.add(k);
      let r = righe.get(k);
      if (!r) { r = disegna(x); r.el.dataset.voce = k; righe.set(k, r); }
      r.x = x;
      r.segna(x);
      if (r.el === dopo) dopo = dopo.nextElementSibling;
      else s.lista.insertBefore(r.el, dopo);
    }
    for (const [k, r] of righe) if (k.startsWith(`${chiave} `) && !tenute.has(k)) { r.el.remove(); righe.delete(k); }
    return voci.length;
  }

  function scheletro(tag) {
    const el = crea('li', 'pw-voce');
    const riga = crea(tag, 'pw-riga');
    const segno = crea('span', 'pw-segno');
    const nome = crea('span', 'pw-nome');
    const dett = crea('span', 'pw-dett');
    riga.append(segno, nome, dett);
    el.appendChild(riga);
    const scrivi = (el2, t) => { if (el2.textContent !== t) { el2.textContent = t; el2.title = t; } };
    return { el, riga, bottone: riga, segno, segnaTesti: (n, d) => { scrivi(nome, n); scrivi(dett, d); } };
  }

  function rigaVoce(tipo) {
    return () => {
      const r = scheletro('button');
      r.riga.type = 'button';
      r.riga.setAttribute('aria-expanded', 'false');
      r.segno.innerHTML = icona(PARTI[tipo].icona, 18);
      r.riga.addEventListener('click', () => { if (aperta && aperta.id === r.x.id) chiudi(); else apri(tipo, r.x.id); });
      vociDi.set(r.riga, () => vociDellaRiga(tipo, r.x));
      r.segna = (x) => {
        r.segnaTesti(PARTI[tipo].nome(x), PARTI[tipo].dettaglio(x));
        const m = aperta && aperta.id === x.id ? aperta : null;
        if (!m) return;
        // Cambiata altrove: si aggiornano i campi che l'utente non sta toccando.
        const scambiata = JSON.stringify(m.x.altre) !== JSON.stringify(x.altre);
        m.x = x;
        // Scambiata la password, quella scoperta qui sopra non è più la sua.
        if (scambiata) { segnaAltre(m); copri(m); }
        for (const c of m.campi.values()) if (!c.come && c.el.value === c.prima && document.activeElement !== c.el) c.el.value = c.prima = String(x[c.chiave] || '');
      };
      return r;
    };
  }

  function rigaEsclusa() {
    const r = scheletro('div');
    r.segno.innerHTML = icona('globe', 18);
    const az = crea('span', 'pw-azioni');
    az.appendChild(tasto('undo', 'Chiedi di nuovo', () => mai(r.x.origine, false)));
    r.riga.appendChild(az);
    vociDi.set(r.riga, () => [['Chiedi di nuovo', () => mai(r.x.origine, false)]]);
    r.segna = (x) => r.segnaTesti(x.sito, '');
    return r;
  }

  function rigaCancellata() {
    const r = scheletro('div');
    const az = crea('span', 'pw-azioni');
    az.append(tasto('undo', 'Rimetti', () => rimetti(r.x)), tasto('trash', 'Elimina per sempre', () => eliminaPerSempre(r.x)));
    r.riga.appendChild(az);
    vociDi.set(r.riga, () => [['Rimetti', () => rimetti(r.x)], ['Elimina per sempre', () => eliminaPerSempre(r.x)]]);
    r.segna = (x) => {
      if (!r.segno.firstChild) r.segno.innerHTML = icona(PARTI[x.tipo].icona, 18);
      const giorni = Math.max(1, Math.ceil((x.scade - Date.now()) / 86400000));
      r.segnaTesti(PARTI[x.tipo].nome(x), [PARTI[x.tipo].dettaglio(x), giorni === 1 ? 'ancora un giorno' : `ancora ${giorni} giorni`].filter(Boolean).join(', '));
    };
    return r;
  }

  const semplice = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const passa = (...testi) => { const t = semplice(testi.join(' ')); return filtro.split(/\s+/).every((p) => t.includes(p)); };

  function avviso() {
    const { stato, incognito } = dati;
    const testo = !stato.disponibile ? stato.perche
      : stato.perse ? 'Una parte di quello che avevi salvato è cifrata con una chiave che adesso questo computer non ha. Filo la tiene da parte e la rimette qui quando la chiave torna.'
        : incognito ? 'In incognito quello che hai salvato si guarda e si usa, ma non si cambia.' : '';
    $('avviso').textContent = testo;
    $('avviso').hidden = !testo;
  }

  // Solo le voci di un numero cliccato nel conto dell'importazione.
  const PORTATE = {
    nuove: (n) => quante(n, 'password portata qui', 'password portate qui'),
    uguali: (n) => quante(n, 'password che c’era già', 'password che c’erano già'),
    diverse: (n) => quante(n, 'password che nell’altro browser era diversa', 'password che nell’altro browser erano diverse'),
  };
  let quali = '';
  function segnaPortate() {
    const ids = quali && dati.portate ? dati.portate[quali] : null;
    if (!ids) quali = '';
    $('portate').hidden = !quali;
    if (!quali) return null;
    const ci = dati.accessi.filter((x) => ids.includes(x.id));
    $('portate').replaceChildren(crea('span', '', PORTATE[quali](ci.length)), bottone('Mostra tutte', 'sn-btn-secondary', () => {
      history.replaceState(null, '', location.pathname);
      quali = '';
      disegna();
    }));
    return new Set(ids);
  }

  function disegna() {
    if (!dati) return;
    avviso();
    const solo = segnaPortate();
    bImporta.textContent = nomeImporta();
    bImporta.title = dati.browser ? `Filo le prende da ${dati.browser.nome || 'lì'}` : '';
    const scrive = dati.stato.disponibile && !dati.incognito;
    let tot = 0;
    for (const t of TIPI) {
      const p = PARTI[t];
      const l = (solo && t !== 'accessi' ? [] : dati[t])
        .filter((x) => (aperta && aperta.id === x.id) || ((!solo || solo.has(x.id)) && passa(p.nome(x), p.dettaglio(x), x.origine)))
        .sort((a, b) => p.ordine(a).localeCompare(p.ordine(b), 'it'));
      const n = metti(t, t, l, rigaVoce(t));
      const s = sezioni.get(t);
      s.vuota.hidden = !!n;
      s.el.hidden = !n && (!!filtro || !!solo || !scrive);
      for (const b of s.bottoni) b.hidden = !scrive;
      tot += n;
    }
    const e = metti('esclusi', '', dati.mai.filter((x) => !solo && passa(x.sito)), rigaEsclusa);
    const c = metti('cancellate', '', dati.cestino.filter((x) => !solo && passa(PARTI[x.tipo].nome(x), PARTI[x.tipo].dettaglio(x))), rigaCancellata);
    sezioni.get('esclusi').el.hidden = !e;
    sezioni.get('cancellate').el.hidden = !c;
    for (const k of ['esclusi', 'cancellate']) { sezioni.get(k).vuota.hidden = true; for (const b of sezioni.get(k).bottoni) b.hidden = !scrive || !!filtro; }
    $('cerca').hidden = !filtro && !(tot + e + c);
    $('vuoto').hidden = !filtro || !!(tot + e + c);
    $('vuoto').textContent = `Niente con «${$('cerca').value.trim()}».`;
  }

  let giro = 0;
  async function carica() {
    const mio = ++giro;
    const r = await chiedi('elenco');
    if (mio !== giro) return;
    if (!r.ok) {
      $('avviso').replaceChildren(crea('div', '', 'Non riesco a leggere quello che hai salvato.'), bottone('Riprova', 'sn-btn-secondary', () => carica()));
      $('avviso').hidden = false;
      return;
    }
    dati = r;
    disegna();
    document.body.dataset.pronto = '1';
  }

  // #voce=<id>, #importa=<id trovato>, #nuova=<tipo>&sito=<origine>, #portate=<quali>, #accessi, #indirizzi, #carte, #esclusi, #cancellate
  function vaiAllAncora() {
    const h = new URLSearchParams(location.hash.slice(1));
    const q = h.get('portate') || '';
    if (Object.hasOwn(PORTATE, q) || quali) { quali = Object.hasOwn(PORTATE, q) ? q : ''; disegna(); if (quali) return; }
    const id = h.get('voce');
    if (id) {
      const t = TIPI.find((x) => dati[x].some((v) => v.id === id));
      if (t && apri(t, id)) righe.get(`${t} ${id}`).el.scrollIntoView({ block: 'start' });
      return;
    }
    // Una volta sola: ricaricando la pagina la domanda non si ripete.
    const trovato = h.get('importa');
    if (trovato) { history.replaceState(null, '', location.pathname); importa(null, trovato); return; }
    const n = h.get('nuova');
    if (n &&PARTI[n] && dati.stato.disponibile && !dati.incognito) { nuova(n, n === 'accessi' && h.get('sito') ? { origine: h.get('sito') } : {}); return; }
    const s = sezioni.get(location.hash.slice(1));
    if (s && !s.el.hidden) s.el.scrollIntoView({ block: 'start' });
  }

  $('cerca').addEventListener('input', () => { filtro = semplice($('cerca').value).trim(); disegna(); });
  chrome.runtime.onMessage.addListener((m) => {
    if (m && m.type === MSG.PASSWORD_CAMBIATE) carica();
    // Un segreto non resta a schermo in una scheda che nessuno guarda. Lo dice il main: qui `document.hidden` resta falso.
    if (m && m.type === MSG.TAB_IN_VISTA && m.inVista === false && aperta) copri(aperta);
  });
  // Riletto: il conto dell'importazione nasce dopo che le voci sono cambiate.
  window.addEventListener('hashchange', () => carica().then(() => { if (dati) vaiAllAncora(); }));
  carica().then(() => { if (dati) vaiAllAncora(); });
})();
