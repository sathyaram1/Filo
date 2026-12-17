// La riga del guardiano di uscita sotto una risposta (#536): perché la risposta è stata fermata o non controllata, e il
// testo fermato a un clic, con l'avviso sopra e mai come markdown. Le frasi le scrive il main (src/shared/guardiano.js).
(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  let send = null;

  function init(deps) { send = deps.send; }

  async function mostraFermato(id) {
    let res = null;
    try { res = await send({ type: MSG.FILO_TESTO_FERMATO, id }); } catch (_) { res = null; }
    const voce = res && res.voce;
    const UI = global.SN_CONFIRM_UI;
    if (!voce) {
      await UI.notify({ title: 'Testo fermato', text: 'Non c\'è più: è stato tolto dalla pagina Sicurezza.', okLabel: 'Chiudi' });
      return;
    }
    await UI.notify({
      title: 'Il testo che ho fermato',
      parti: [`${voce.avviso || ''}\nMotivo: ${voce.motivo}.`, { citazione: voce.testo }],
      okLabel: 'Chiudi',
    });
  }

  // `g`: { esito: 'riscritta'|'fermata'|'senza', riga?, nota?, id? }. Con 'fermata' la riga sta già nella bolla.
  function riga(g) {
    const note = document.createElement('div');
    note.className = 'dash-bubble-note dash-guardiano-riga';
    note.dataset.esito = String(g.esito || '');
    const frase = g.esito === 'riscritta' ? g.riga : g.esito === 'senza' ? g.nota : '';
    if (frase) note.append(document.createTextNode(frase));
    if (g.id) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dash-bubble-note-btn';
      b.textContent = g.esito === 'fermata' ? 'Mostra il testo fermato' : 'Mostra';
      b.title = 'Il testo che il controllo ha fermato';
      b.addEventListener('click', () => { mostraFermato(g.id); });
      note.append(b);
    }
    return note;
  }

  global.SN_DASH_GUARDIANO = { init, riga, mostraFermato };
})(typeof self !== 'undefined' ? self : globalThis);
