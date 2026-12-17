// La home: sotto il blocco di attività, i passi che Filo ha fatto nelle altre applicazioni (#782). Fetta di dashboard.js:
// solo dichiarazioni. «Cosa ho fatto» è solo testo, mai un «ripristina», e vive nella pagina: chiusa, non resta niente.

'use strict';

// Una riga per compito: il turno dopo un OK la sostituisce con l'elenco aggiornato.
const righeFuori = new Map();

function oraDelPasso(ms) {
  try { return new Date(ms).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }); } catch (_) { return ''; }
}

// Il turno che chiude dopo un OK risponde con una frase sola e il suo blocco sparisce: l'elenco aggiornato va al posto di
// quello di prima, o sotto la risposta (`dopo`), mai perso.
function mostraPassiFuori(blocco, fuori, { interrotto = false, dopo = null } = {}) {
  if (!fuori || !Array.isArray(fuori.registro) || !fuori.registro.length) return;
  const prima = righeFuori.get(fuori.compito);
  const vivo = (x) => !!x && x.isConnected;
  if (!vivo(blocco) && !vivo(prima) && !vivo(dopo)) return;
  const riga = document.createElement('div');
  riga.className = 'dash-bubble-note dash-fuori';
  riga.dataset.compito = String(fuori.compito || '');
  const n = fuori.registro.length;
  // Fermato dallo stop o da un guasto: Filo dice fin dove è arrivato e non disfa niente. Al tetto lo dice già la bolla.
  if (fuori.fermato || interrotto) {
    const frase = document.createElement('span');
    frase.textContent = `Fermato al passo ${n}.`;
    riga.appendChild(frase);
  }
  const tasto = document.createElement('button');
  tasto.type = 'button';
  tasto.className = 'dash-fuori-tasto';
  tasto.textContent = 'Cosa ho fatto';
  tasto.title = n === 1 ? 'Il passo fatto nelle altre applicazioni' : `I ${n} passi fatti nelle altre applicazioni`;
  tasto.setAttribute('aria-expanded', 'false');
  const elenco = document.createElement('ol');
  elenco.className = 'dash-fuori-elenco';
  elenco.hidden = true;
  for (const p of fuori.registro) {
    const li = document.createElement('li');
    const app = String(p.applicazione || '');
    const testo = String(p.testo || '');
    // I nomi li ha scritti l'altra applicazione: testo, mai markup.
    li.textContent = [oraDelPasso(p.ora), testo, app && !testo.includes(app) ? app : ''].filter(Boolean).join(' · ');
    elenco.appendChild(li);
  }
  tasto.addEventListener('click', () => {
    elenco.hidden = !elenco.hidden;
    tasto.setAttribute('aria-expanded', String(!elenco.hidden));
  });
  riga.appendChild(tasto);
  riga.appendChild(elenco);
  if (vivo(blocco)) { blocco.after(riga); if (vivo(prima)) prima.remove(); } else if (vivo(prima)) prima.replaceWith(riga); else dopo.after(riga);
  righeFuori.set(fuori.compito, riga);
}

// La domanda dopo 40 passi: «Continua» dà altri 40 passi e riprende, «Basta così» chiude il compito.
function offriBastaCosi(bolla, tastoContinua, chat) {
  const basta = document.createElement('button');
  basta.type = 'button';
  basta.className = 'dash-action-btn dash-basta';
  basta.textContent = 'Basta così';
  basta.title = 'Filo non va avanti con questo lavoro';
  basta.addEventListener('click', () => {
    send({ type: MSG.FUORI_BASTA, chatId: chat }).catch(() => {});
    chiudiRipresa();
    aggiornaTasto();
    inputEl.focus();
  });
  tastoContinua.after(basta);
  return basta;
}
