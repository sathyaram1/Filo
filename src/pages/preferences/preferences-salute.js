// Preferenze: la salute del computer (#4268): l'interruttore, «Guarda adesso», ciò che Filo ha tolto e ciò che non deve
// toccare. Gli elenchi li dà il main, e cambiano anche da fuori (MSG.SALUTE_CAMBIATA).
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

  async function leggi() {
    const r = await manda('preferenze');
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
    dice('Guardo il computer, ci metto fino a mezzo minuto…');
    const r = await manda('guarda');
    b.disabled = false;
    dice(!r || !r.ok ? nonRiuscito(r) : r.piano ? 'Ti ho scritto nella home cosa posso sistemare.' : r.testo || 'Il computer è in ordine.');
  }

  function vociRiga(target) {
    const e = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    const r = e && e.closest('.salute-tolta');
    if (!r) return [];
    const I = window.SN_ICONS || {};
    const voce = (icon, label, onClick) => ({ type: 'item', icon: typeof I[icon] === 'function' ? I[icon](16) : '', label, elemento: r, onClick });
    return [
      voce('undo', 'Rimetti', () => rimetti(r.dataset.ref)),
      ...(r.dataset.tipo === 'avvio' ? [] : [voce('folder', 'Mostra nella cartella', async () => { const x = await manda('mostra', { ref: r.dataset.ref }); if (!x || !x.ok) dice(nonRiuscito(x)); })]),
    ];
  }

  const CAMPI = { 'salute.acceso': ['saluteAccesa', 'checked'], 'salute.ogniGiorni': ['saluteGiorni', 'value'] };
  const chiave = (k) => k.slice('salute.'.length);

  window.SN_PREF_SALUTE = {
    valoreDelCampo(k) {
      if (!CAMPI[k]) return undefined;
      const [id, prop] = CAMPI[k];
      return S().normalizza({ [chiave(k)]: $(id)[prop] })[chiave(k)];
    },
    valoreSalvato: (s, k) => (CAMPI[k] ? S().normalizza(s.salute)[chiave(k)] : undefined),
    riempi(settings, vuole) {
      const s = S().normalizza(settings.salute);
      for (const [k, [id, prop]] of Object.entries(CAMPI)) if (vuole(k)) $(id)[prop] = s[chiave(k)];
    },
    ascolta() {
      $('saluteAccesa').addEventListener('change', persist);
      salvaERiscrivi(['saluteGiorni']);
      $('saluteGuarda').addEventListener('click', guarda);
      chrome.runtime.onMessage.addListener((m) => { if (m && m.type === MSG.SALUTE_CAMBIATA) leggi(); });
    },
    init(deps) {
      ({ $, MSG, righeConCrocetta, persist, salvaERiscrivi } = deps);
      window.SN_VOCI_PAGINA = Array.isArray(window.SN_VOCI_PAGINA) ? window.SN_VOCI_PAGINA : [];
      window.SN_VOCI_PAGINA.push(vociRiga);
    },
    disegna: leggi,
  };
})();
