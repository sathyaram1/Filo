// Preferenze: la salute del computer (#4268, #4270): gli interruttori, «Guarda adesso», la lettura del disco, le domande
// in attesa, ciò che Filo ha tolto e ciò che non deve toccare. Gli elenchi li dà il main, e cambiano anche da fuori (MSG.SALUTE_CAMBIATA).
(function () {
  'use strict';

  let $ = null;
  let MSG = null;
  let righeConCrocetta = null;
  let persist = null;
  let salvaERiscrivi = null;

  const S = () => window.SN_SALUTE;
  const manda = (cosa, altro) => chrome.runtime.sendMessage({ type: MSG.SALUTE_COMPUTER, cosa, ...altro }).catch(() => null);
  const dice = (testo) => { $('saluteEsito').textContent = testo; };
  const nonRiuscito = (r) => `Non mi è riuscito${r && r.error ? `: ${r.error}` : ', riprova'}.`;

  async function rimetti(ref) {
    const r = await manda('rimetti', { ref });
    dice(r && r.ok ? 'Rimesso.' : nonRiuscito(r));
    await leggi();
  }

  function rigaTolta(t) {
    const r = document.createElement('div');
    r.className = 'mem-riga salute-tolta';
    Object.assign(r.dataset, { ref: t.ref, tipo: t.tipo });
    const nome = document.createElement('span');
    nome.className = 'mem-testo';
    nome.textContent = t.tipo === 'avvio' ? `${t.nome} · non parte più da solo` : `${t.nome} · ${S().peso(t.peso)} · si elimina il ${S().data(t.scade)}`;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sn-btn sn-btn-secondary';
    b.textContent = 'Rimetti';
    b.title = t.tipo === 'avvio' ? 'Torna a partire quando accendi il computer' : 'Torna dov\'era';
    b.addEventListener('click', () => { b.disabled = true; rimetti(t.ref); });
    r.append(nome, b);
    return r;
  }

  // Le cose trovate che aspettano una risposta: un messaggio vecchio in chat si perde, qui no.
  function rigaDomanda(v) {
    const r = document.createElement('div');
    r.className = 'mem-riga salute-domanda';
    Object.assign(r.dataset, { id: v.id, voce: v.righe[0] && v.righe[0].tipo !== 'avvio' ? v.righe[0].id : '' });
    const testo = document.createElement('span');
    testo.className = 'mem-testo';
    testo.textContent = v.testo.replace(/\*/g, '');
    testo.title = [...v.righe.map((x) => [x.nome, x.motivo].filter(Boolean).join(', ')), v.perche].join('\n');
    const tasti = v.pulsanti.map((p) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sn-btn sn-btn-secondary';
      b.textContent = p.nome;
      b.title = p.hover;
      b.addEventListener('click', async () => {
        for (const x of tasti) x.disabled = true;
        const x = await manda('trovato', { id: v.id, risposta: p.risposta });
        dice(x && x.ok ? x.testo || '' : nonRiuscito(x));
        mostrato = '';
        await leggi();
      });
      return b;
    });
    r.append(testo, ...tasti);
    return r;
  }

  // ── La lettura del disco ────────────────────────────────────────────────────
  let lettura = null;
  function disegnaLettura() {
    const attiva = $('saluteAccesa').checked && $('saluteSpazio').checked;
    $('saluteLettura').hidden = !attiva || !lettura;
    $('saluteRicercaBlocco').hidden = !attiva;
    for (const id of ['saluteWindows', 'saluteDriver', 'saluteDaTogliere', 'saluteBios', 'saluteSpazio', 'saluteProgrammi', 'saluteAggiornamenti', 'salutePassword', 'saluteGiorni']) $(id).disabled = !$('saluteAccesa').checked;
    if (!lettura) return;
    const l = lettura;
    const [nome, frase] = l.stato === 'lavora' ? ['Ferma', `Leggo il disco: ${l.percento}%. Puoi usare il computer intanto.`]
      : l.aspetta ? ['Ferma', 'Comincio appena attacchi la corrente.']
        : l.stato === 'a metà' ? ['Continua adesso', 'A metà: riprendo quando il computer è fermo e in corrente.']
          : l.stato === 'fatta' ? ['Leggi di nuovo', `Disco letto il ${S().data(l.quando)}.${l.mancano ? ' Mancano le cartelle per cui il sistema ti chiede un permesso: le leggo se premi qui.' : ''}`]
            : ['Leggi il disco', 'Mai letto: comincio una notte che il computer è fermo e in corrente.'];
    $('saluteLeggi').textContent = nome;
    $('saluteLeggi').dataset.cosa = nome === 'Ferma' ? 'smetti' : 'leggi';
    $('saluteLetturaStato').textContent = frase;
  }
  async function premiLettura() {
    const b = $('saluteLeggi');
    b.disabled = true;
    const r = await manda(b.dataset.cosa);
    b.disabled = false;
    if (!r || !r.ok) dice(nonRiuscito(r));
    await leggi();
  }

  // ── Il costo della ricerca ──────────────────────────────────────────────────
  // Un computer pieno ne fa due o tre la prima volta; poi una ogni tanto, per le cartelle nuove.
  const CHIAMATE = 3;
  let costo = null;
  async function stima() {
    const r = await chrome.runtime.sendMessage({ type: MSG.STIMA_COSTO_FUNZIONE, action: window.SN_CONST.ACTIONS.SALUTE_COMPUTER }).catch(() => null);
    costo = { stima: (r && r.ok && r.stima) || null };
    scriviStima();
  }
  function scriviStima() {
    if (!costo) return;
    const R = window.SN_RIFLESSIONE;
    const C = window.SN_STIMA_COSTO;
    const s = costo.stima;
    const noto = !!(s && s.usd > 0);
    const una = noto ? s.usd : R.COSTO_IGNOTO;
    const basta = R.entroIlTetto({ spesaMax: parseFloat($('saluteSpesa').value) }, 0, una);
    $('saluteStima').textContent = [
      noto ? `Circa ${C.cifraDollari(una * CHIAMATE).testo} il primo mese, poi quasi niente. Ci mette un minuto, mentre non usi il computer.` : 'Costo al mese —: il prezzo del modello non si sa.',
      basta ? '' : `Questo tetto non basta per una chiamata, che costa circa ${C.cifraDollari(una).testo}.`,
      lettura && lettura.tetto ? 'Questo mese si è fermata al tetto.' : '',
    ].filter(Boolean).join(' ');
  }

  let mostrato = '';
  async function leggi() {
    const r = await manda('preferenze');
    lettura = (r && r.ok && r.lunga) || null;
    disegnaLettura();
    scriviStima();
    // Mentre il disco si legge questo giro torna ogni secondo: gli elenchi si rifanno solo se sono cambiati.
    const ora = JSON.stringify(r && [r.tolti, r.daNonToccare, r.domande]);
    if (ora === mostrato) return;
    mostrato = ora;
    const domande = (r && r.ok && r.domande) || [];
    $('saluteDomandeBlocco').hidden = !domande.length;
    $('saluteDomande').replaceChildren(...domande.map(rigaDomanda));
    const tolti = (r && r.ok && r.tolti) || [];
    const fermi = (r && r.ok && r.daNonToccare) || [];
    $('saluteToltiBlocco').hidden = !tolti.length;
    $('saluteTolti').replaceChildren(...tolti.map(rigaTolta));
    $('saluteFermiBlocco').hidden = !fermi.length;
    righeConCrocetta($('saluteFermi'), fermi, {
      vuoto: '', chiave: 'nome', testo: (v) => v, titolo: 'Filo può di nuovo proporlo', aria: (t) => `Togli ${t} dalle cose da non toccare`,
      togli: async (nome) => { await manda('toccabile', { nome }); await leggi(); },
    });
  }

  async function guarda() {
    const b = $('saluteGuarda');
    b.disabled = true;
    dice('Guardo il computer, ci metto fino a un minuto…');
    const r = await manda('guarda');
    b.disabled = false;
    dice(!r || !r.ok ? nonRiuscito(r) : r.piano ? 'Ti ho scritto nella home cosa posso sistemare.' : r.domande ? 'Qui sotto c\'è quello che ho trovato.' : r.testo || 'Il computer è in ordine.');
  }

  function vociRiga(target) {
    const e = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    const r = e && e.closest('.salute-tolta, .salute-domanda');
    if (!r) return [];
    const I = window.SN_ICONS || {};
    const voce = (icon, label, onClick) => ({ type: 'item', icon: typeof I[icon] === 'function' ? I[icon](16) : '', label, elemento: r, onClick });
    const mostra = (quale) => voce('folder', 'Mostra nella cartella', async () => { const x = await manda('mostra', quale); if (!x || !x.ok) dice(nonRiuscito(x)); });
    if (r.matches('.salute-domanda')) return r.dataset.voce ? [mostra({ id: r.dataset.id, voce: r.dataset.voce })] : [];
    return [voce('undo', 'Rimetti', () => rimetti(r.dataset.ref)), ...(r.dataset.tipo === 'avvio' ? [] : [mostra({ ref: r.dataset.ref })])];
  }

  const CASELLE = { acceso: 'saluteAccesa', windows: 'saluteWindows', driver: 'saluteDriver', daTogliere: 'saluteDaTogliere', bios: 'saluteBios', spazio: 'saluteSpazio', programmi: 'saluteProgrammi', aggiornamenti: 'saluteAggiornamenti', password: 'salutePassword', ricerca: 'saluteRicerca' };
  const NUMERI = { ogniGiorni: 'saluteGiorni', spesaMax: 'saluteSpesa' };
  function valoreDelCampo(k) {
    const numero = (c) => S().normalizza({ [c]: parseFloat($(NUMERI[c]).value) })[c];
    switch (k) {
      case 'salute.acceso': return $(CASELLE.acceso).checked;
      case 'salute.windows': return $(CASELLE.windows).checked;
      case 'salute.driver': return $(CASELLE.driver).checked;
      case 'salute.daTogliere': return $(CASELLE.daTogliere).checked;
      case 'salute.bios': return $(CASELLE.bios).checked;
      case 'salute.spazio': return $(CASELLE.spazio).checked;
      case 'salute.programmi': return $(CASELLE.programmi).checked;
      case 'salute.aggiornamenti': return $(CASELLE.aggiornamenti).checked;
      case 'salute.password': return $(CASELLE.password).checked;
      case 'salute.ricerca': return $(CASELLE.ricerca).checked;
      case 'salute.ogniGiorni': return numero('ogniGiorni');
      case 'salute.spesaMax': return numero('spesaMax');
      default: return undefined;
    }
  }
  function valoreSalvato(s, k) {
    return k.startsWith('salute.') ? S().normalizza(s.salute)[k.slice('salute.'.length)] : undefined;
  }

  window.SN_PREF_SALUTE = {
    valoreDelCampo, valoreSalvato,
    riempi(settings, vuole) {
      const v = S().normalizza(settings.salute);
      for (const [c, id] of Object.entries(CASELLE)) if (vuole(`salute.${c}`)) $(id).checked = v[c];
      for (const [c, id] of Object.entries(NUMERI)) if (vuole(`salute.${c}`)) $(id).value = String(v[c]);
      disegnaLettura();
    },
    ascolta() {
      for (const id of Object.values(CASELLE)) $(id).addEventListener('change', () => { disegnaLettura(); persist(); });
      salvaERiscrivi(Object.values(NUMERI));
      $('saluteSpesa').addEventListener('input', scriviStima);
      $('saluteLeggi').addEventListener('click', premiLettura);
      $('saluteGuarda').addEventListener('click', guarda);
      chrome.runtime.onMessage.addListener((m) => { if (m && m.type === MSG.SALUTE_CAMBIATA) leggi(); });
    },
    init(deps) {
      ({ $, MSG, righeConCrocetta, persist, salvaERiscrivi } = deps);
      window.SN_VOCI_PAGINA = Array.isArray(window.SN_VOCI_PAGINA) ? window.SN_VOCI_PAGINA : [];
      window.SN_VOCI_PAGINA.push(vociRiga);
    },
    disegna() { leggi(); stima(); },
  };
})();
