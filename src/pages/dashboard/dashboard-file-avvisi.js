// Gli avvisi dell'app File (#4486): cosa è successo ai file, dove sono adesso e come si torna indietro; il progresso di
// una copia lunga. Una riga sola alla volta, con l'aspetto degli altri avvisi della home.
(function (global) {
  'use strict';

  const DURA_MS = 9000;
  let d = null;
  let nodo = null;
  let tempo = null;
  // La copia in corso: il suo progresso non scade e non copre l'esito che arriva dopo.
  let inCorso = '';

  const el = (...a) => global.SN_DASH_FILE_ELENCO.el(...a);
  function tasto(testo, fai, cls = 'dash-flash-azione') {
    const b = el('button', cls, testo);
    b.type = 'button';
    b.addEventListener('click', () => { chiudi(); fai(); }, { once: true });
    return b;
  }
  function riga() {
    if (!nodo) {
      nodo = el('div', 'dash-flash file-avviso');
      nodo.setAttribute('role', 'status');
      document.body.appendChild(nodo);
    }
    if (tempo) { tempo.chiudi(); tempo = null; }
    nodo.textContent = '';
    nodo.classList.remove('in-corso');
    return nodo;
  }
  function chiudi() { if (tempo) { tempo.chiudi(); tempo = null; } if (nodo) nodo.classList.remove('vista'); }

  /** `dove`: la cartella, un clic ci porta. `azioni`: [{ etichetta, fai }]. */
  function mostra({ frase, dove, resto = '', azioni = [] }) {
    const n = riga();
    n.append(frase);
    if (dove && dove.p) { n.append(' in '); n.appendChild(tasto(dove.n, () => d.vai(dove.p), 'dash-flash-azione file-avviso-dove')); }
    n.append(/[.!?]$/.test(frase) && !dove ? '' : '.');
    if (resto) n.append(` ${resto}`);
    for (const a of azioni) n.appendChild(tasto(a.etichetta, a.fai));
    n.classList.add('vista');
    tempo = global.SN_AVVISI.aTempo(n, azioni.length || dove ? DURA_MS : 4500, () => n.classList.remove('vista'), { pulsante: azioni.length > 0 });
  }

  function avanza(m) {
    if (m.finito) { if (inCorso === m.id) { inCorso = ''; if (nodo && nodo.classList.contains('in-corso')) nodo.classList.remove('vista'); } return; }
    if (inCorso !== m.id || !nodo || !nodo.classList.contains('in-corso')) {
      inCorso = m.id;
      const n = riga();
      n.classList.add('in-corso', 'vista');
      n._testo = el('span');
      n._barra = el('i', 'file-avviso-barra');
      n.append(n._testo, tasto('Ferma', () => d.send({ type: global.SN_MSG.MSG.CARTELLE_FERMA, id: m.id })), n._barra);
    }
    const A = global.SN_FILE_APP;
    const quota = m.pesoTotale > 0 ? m.byte / m.pesoTotale : m.totali ? m.fatti / m.totali : 0;
    nodo._testo.textContent = m.totali > 1 ? `${m.fatti} di ${m.totali} file, ${A.peso(m.byte)} di ${A.peso(m.pesoTotale)}` : `${A.peso(m.byte)} di ${A.peso(m.pesoTotale)}`;
    nodo._barra.style.transform = `scaleX(${Math.max(0, Math.min(1, quota))})`;
  }

  global.SN_DASH_FILE_AVVISI = { init(deps) { d = deps; }, mostra, avanza, chiudi };
})(typeof globalThis !== 'undefined' ? globalThis : self);
