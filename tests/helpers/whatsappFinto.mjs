// Una pagina che imita la struttura di WhatsApp Web (#2984): elenco delle chat in #pane-side (righe role=listitem, nome e
// anteprima in span[title], non letti con aria-label), la chat aperta in #main (intestazione e messaggi con
// data-pre-plain-text). Comandi dalla prova: arriva(chat, chi, testo), apri(nome) come il clic dell'utente, aperte (log).

export function paginaWhatsapp(chat, aperta) {
  return `<title>WhatsApp</title>
<style>body{margin:0;font:14px sans-serif;display:flex;height:100vh} #pane-side{width:320px;overflow:auto;border-right:1px solid #ccc}
[role=listitem]{padding:8px;border-bottom:1px solid #eee;cursor:pointer;white-space:nowrap;overflow:hidden} #main{flex:1;padding:8px}
.anteprima{display:block;overflow:hidden;text-overflow:ellipsis;max-width:280px;color:#555}</style>
<div id="app"><div id="pane-side"><div role="list" id="lista"></div></div><div id="main"></div></div>
<script>
const stato = ${JSON.stringify({ chat, aperta })};
window.aperte = [];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Come l'app: un'anteprima lunga si accorcia già nel testo, title compreso.
const corta = (t) => (t.length > 60 ? t.slice(0, 60) + '…' : t);
function disegna() {
  const nomi = Object.keys(stato.chat).sort((a, b) => stato.chat[b].ultimo - stato.chat[a].ultimo);
  document.getElementById('lista').innerHTML = nomi.map((n) => {
    const c = stato.chat[n];
    const m = c.msgs[c.msgs.length - 1] || { chi: '', testo: '' };
    const chi = c.gruppo && m.chi ? '<span dir="auto">' + esc(m.mio ? 'Tu' : m.chi) + '</span>: ' : '';
    const non = c.nonLetti ? '<span aria-label="' + c.nonLetti + ' unread messages">' + c.nonLetti + '</span>' : '';
    return '<div role="listitem" data-chat="' + esc(n) + '"><div><span dir="auto" title="' + esc(n) + '">' + esc(n) + '</span></div>'
      + '<div><span class="anteprima">' + chi + '<span dir="ltr" title="' + esc(corta(m.testo)) + '">' + esc(corta(m.testo)) + '</span></span>' + non + '</div></div>';
  }).join('');
  const c = stato.chat[stato.aperta];
  document.getElementById('main').innerHTML = !c ? '' : '<header><span dir="auto" title="' + esc(stato.aperta) + '">' + esc(stato.aperta) + '</span></header>'
    + c.msgs.map((m) => '<div role="row"><div class="' + (m.mio ? 'message-out' : 'message-in') + '"><div class="copyable-text" data-pre-plain-text="[18:0'
      + (m.n % 10) + ', 07/12/2026] ' + esc(m.mio ? 'Io' : m.chi) + ': "><span class="selectable-text">' + esc(m.testo) + '</span></div></div></div>').join('');
}
let n = 0;
for (const c of Object.values(stato.chat)) { c.nonLetti = c.nonLetti || 0; c.ultimo = ++n; c.msgs.forEach((m) => { m.n = ++n; }); }
window.apri = (nome) => { stato.aperta = nome; stato.chat[nome].nonLetti = 0; window.aperte.push(nome); disegna(); };
window.arriva = (chat, chi, testo, mio = false) => {
  const c = stato.chat[chat];
  c.msgs.push({ chi, testo, mio, n: ++n });
  c.ultimo = n;
  if (chat !== stato.aperta && !mio) c.nonLetti += 1;
  disegna();
};
document.getElementById('lista').addEventListener('click', (e) => {
  const r = e.target.closest('[role=listitem]');
  if (r) window.apri(r.dataset.chat);
});
disegna();
</script>`;
}
