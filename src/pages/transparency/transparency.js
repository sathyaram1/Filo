// Documenti di trasparenza, generati dai markdown in transparency/.
// Il documento sta nella QUERY (?doc=…): l'indirizzo dice cosa stai leggendo e un link a
// una sezione precisa porta davvero lì.

(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const T = window.SN_TRANSPARENCY;
  const UI = window.SN_TRANSPARENCY_UI;

  function $(id) { return document.getElementById(id); }

  // Il documento chiesto nell'indirizzo, così com'è scritto. Serve anche quando
  // non esiste: chi arriva da un link che prometteva la privacy deve leggere
  // che quella sezione non è scritta, non trovarsi un altro documento al suo
  // posto mentre l'indirizzo continua a dire «privacy» (#515).
  // Normalizzato come lo normalizza la chat: «Models», « models » e «MODELS»
  // sono lo stesso documento. Un indirizzo lo si scrive a mano o lo si ricopia
  // da un messaggio, e la maiuscola ci finisce da sé; negare un documento che
  // esiste è la bugia da cui parte tutto questo (#515).
  function requestedId() {
    const q = new URLSearchParams(window.location.search).get('doc');
    return String(q == null ? '' : q).replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 60);
  }

  function currentId() {
    const q = requestedId();
    const doc = T.get(q);
    if (doc) return doc.id;
    return q ? '' : (T.ids()[0] || '');
  }

  function renderNav(activeId) {
    const nav = $('nav');
    nav.textContent = '';
    for (const item of T.NAV) {
      const doc = T.get(item.id);
      const a = document.createElement('a');
      a.className = 'sn-nav-item' + (doc ? '' : ' is-soon') + (item.id === activeId ? ' is-active' : '');
      a.href = '?doc=' + encodeURIComponent(item.id);
      a.textContent = item.label;
      // Anche le sezioni non ancora scritte si cliccano, e portano alla pagina
      // che lo dice: spente e mute erano un vicolo cieco, e "in arrivo" lo
      // sapeva solo chi ci fermava sopra il mouse (#515).
      if (!doc) {
        a.title = 'in arrivo';
        a.setAttribute('aria-label', item.label + ': non ancora scritta');
      }
      nav.appendChild(a);
    }
  }

  // La sezione chiesta non c'è: lo si dice, e si dice cosa c'è. Mostrare al suo
  // posto un altro documento senza avvisare è la stessa promessa a vuoto che
  // questa pagina esiste per non fare.
  function renderMissing(chiesto) {
    const voce = T.NAV.find((n) => n.id === T.idDi(chiesto));
    const nome = chiesto ? (voce ? voce.label : chiesto) : 'Trasparenza';
    document.title = 'Filo — ' + nome;
    $('title').textContent = nome;
    // Senza niente nell'indirizzo non c'è nessuna sezione da negare: qui non
    // c'è proprio ancora niente di scritto, e lo dice il corpo della pagina.
    // Una nota dice già da sé che la sezione non è scritta: sta al posto della frase.
    const nota = voce ? T.nota(voce.id) : '';
    $('subtitle').textContent = !chiesto || nota ? ''
      : (voce ? 'Questa sezione non è ancora scritta.' : 'Questa sezione non esiste.');
    $('meta').textContent = '';

    const body = $('doc-body');
    body.textContent = '';
    if (nota) {
      const n = document.createElement('p');
      n.textContent = nota;
      body.appendChild(n);
    }
    const p = document.createElement('p');
    const docs = T.all();
    if (!docs.length) {
      p.textContent = 'Non c’è ancora nessun documento di trasparenza.';
    } else {
      p.appendChild(document.createTextNode(nota ? 'Intanto puoi leggere: ' : 'Quello che c’è scritto: '));
      docs.forEach((d, i) => {
        if (i) p.appendChild(document.createTextNode(', '));
        const a = document.createElement('a');
        a.href = '?doc=' + encodeURIComponent(d.id);
        a.textContent = d.title;
        p.appendChild(a);
      });
      p.appendChild(document.createTextNode('.'));
    }
    body.appendChild(p);
    renderNav(voce ? voce.id : chiesto);
  }

  function render() {
    const id = currentId();
    const doc = id ? T.get(id) : null;
    if (!doc) { renderMissing(requestedId()); return; }

    document.title = 'Filo — ' + doc.title;
    $('title').textContent = doc.title;
    $('subtitle').textContent = doc.subtitle || '';
    $('meta').textContent = doc.updated ? 'Ultima revisione: ' + doc.updated : '';

    const body = $('doc-body');
    // `doc.html` è generato in fase di build dai markdown del repo, con escape
    // applicato al testo: non è contenuto d'utente né di rete.
    const scritto = window.SN_CORSIA_VELOCE.NEL_DOCUMENTO;
    body.innerHTML = doc.html.split(scritto).join(`<span data-corsia-nome>${scritto}</span>`);
    nomeDellaCorsia(body, scritto);

    renderNav(id);
    UI.applyGlossary(body, T.GLOSSARY);
    UI.mountGlossaryUi(body, $('gloss-pop'));
    nominaModelli(doc, body);

    // Il browser non salta all'ancora se il contenuto è arrivato dopo il load.
    if (window.location.hash) {
      const target = document.getElementById(window.location.hash.slice(1));
      if (target) target.scrollIntoView();
    }
  }

  // Il classificatore si cambia dalla configurazione, il documento no: qui si legge quello in uso (#3273).
  async function nomeDellaCorsia(body, scritto) {
    const punti = body.querySelectorAll('[data-corsia-nome]');
    if (!punti.length) return;
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.CORSIA_NOME_IN_USO });
      if (r && r.ok && r.nome && r.nome !== scritto) for (const p of punti) p.textContent = r.nome;
    } catch (_) { /* resta quello scritto nel documento */ }
  }

  // Il documento nomina il modello che una funzione usa di serie: qui si dice quello che usa davvero.
  async function nominaModelli(doc, body) {
    if (!(doc.modelli || []).length) return;
    const r = await chrome.runtime.sendMessage({ type: MSG.TRASPARENZA_MODELLI, doc: doc.id }).catch(() => null);
    if (!r || !r.ok) return;
    for (const el of body.querySelectorAll('[data-modello]')) {
      const voce = doc.modelli.find((m) => m.funzione === el.dataset.modello && m.nome === el.textContent);
      if (voce) el.textContent = T.nomeModello(voce, r.inUso[voce.funzione]);
    }
  }

  // I link alle fonti sono verso l'esterno: aprono una scheda, non portano via
  // la pagina interna.
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest && e.target.closest('a[target="_blank"]');
    if (!a) return;
    const url = a.getAttribute('href');
    if (!url || !/^https?:/i.test(url)) return;
    e.preventDefault();
    chrome.runtime.sendMessage({ type: MSG.OPEN_URL, url });
  });

  (async function init() {
    try {
      const settings = await window.SN_STORAGE.getSettings();
      window.SN_PAGE_BOOTSTRAP.applyTheme(settings.theme);
    } catch (_) { /* il tema di default va benissimo */ }
    render();
  })();
})();
