// La home come chat accanto a una pagina (#2259, ?accanto=1): solo il filo e la casella, la X che la chiude, e quello che
// il main le porta (la selezione come riferimento, la spiegazione da mandare). Non ha stato suo: usa quello della home.
// Regole: patterns/spiegazione-e-aiuto-sono-la-chat-della-home-accanto-alla-pagina.md

'use strict';

// Una domanda scritta sotto un PDF (#3490): parte col gettone del documento, che Filo legge prima di rispondere, e con
// dove sta guardando chi chiede. Quello che c'è già nella casella della chat resta lì.
function chiediDelDocumento({ domanda, scheda, riferimento }) {
  const S = self.SN_SCHEDE_IN_CHAT;
  const chiesta = scheda ? S.normalizza(scheda) : null;
  // Letto poche domande fa, il documento è già davanti al modello: rimetterlo a ogni domanda lo pagherebbe ogni volta.
  const gia = chiesta && threadHistory.slice(-10).some((m) => (m.schede || []).some((x) => x.url === chiesta.url));
  const s = gia ? null : chiesta;
  const rif = [self.SN_RIFERIMENTI_CHAT.forma(riferimento)].filter(Boolean);
  const testo = s ? `${S.gettone(s)} ${domanda}` : domanda;
  const c = composizione(rif.length ? self.SN_RIFERIMENTI_CHAT.inCoda(testo, rif) : testo, {
    scritto: domanda, daFuori: rif.length > 0, schede: s ? [s] : [], riferimenti: rif.map((r) => ({ ...r, carta: '' })),
  });
  if (sending) accodaSeguito(c);
  else inviaComposto(c).catch(() => {});
}

function avviaAccanto() {
  document.documentElement.classList.add('dash-accanto');
  const T = self.SN_TASTI;
  const chiudi = document.createElement('button');
  chiudi.type = 'button';
  chiudi.className = 'dash-accanto-chiudi';
  chiudi.textContent = '×';
  chiudi.setAttribute('aria-label', 'Chiudi la chat');
  let tasto = '';
  try { tasto = T.etichettaFilo(T.scorciatoiaFilo('open-help-sidebar')); } catch (_) { tasto = ''; }
  chiudi.title = tasto ? `Chiudi (${tasto})` : 'Chiudi';
  chiudi.addEventListener('click', () => { send({ type: MSG.CHAT_ACCANTO_CHIUDI }).catch(() => {}); });
  document.getElementById('center').appendChild(chiudi);

  minutiCliccabili();
  avviaBarra();

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === MSG.CHAT_ACCANTO_FUOCO) { inputEl.focus(); return; }
    if (msg?.type !== MSG.CHAT_ACCANTO_PREPARA) return;
    // Prima che la home abbia finito di aprirsi un messaggio troverebbe la conversazione ancora da scegliere.
    Promise.race([avvioFinito, new Promise((ok) => { setTimeout(ok, 5000); })]).then(() => {
      if (msg.domanda) { chiediDelDocumento(msg); return; }
      if (msg.riferimento) aggiungiRiferimento(msg.riferimento);
      // La spiegazione parte da sola solo se il main l'ha chiesta (gesto vero sulla scelta); se no resta nella casella.
      if (typeof msg.invia === 'string' && msg.invia) submitMessage(msg.invia).catch(() => {});
      else inputEl.focus();
    });
  });
}

// Un minuto scritto in una risposta su un video (#3491) si clicca, e quel video ci va: chiuso, si riapre lì.
const MINUTO = /(?<![\d:.,])(?:\d{1,2}:)?\d{1,3}:[0-5]\d(?![\d:])/g;
function minutiCliccabili() {
  const L = self.SN_LETTORE_VIDEO;
  const vai = (e) => {
    const m = e.target.closest?.('.dash-minuto');
    if (!m || !e.isTrusted || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    send({ type: MSG.LETTORE_VIDEO_VAI, t: m.textContent, video: m.dataset.video }).catch(() => {});
  };
  const conRiferimento = (bolla) => self.SN_RIFERIMENTI_CHAT.separa(window.SN_DASH_RISPONDI.scritto(bolla) || '').riferimenti.map((r) => L.delContesto(r.testo)).find(Boolean) || null;
  // Il video di una risposta: quello portato dalla domanda. Se la domanda non ne porta, quello davanti mentre la risposta
  // arriva; in una conversazione riaperta, l'ultimo di cui si parlava.
  function videoDi(bolla, davanti) {
    const tutte = [...bubblesEl.querySelectorAll('.dash-bubble-user, .dash-bubble-md')];
    const domande = tutte.slice(0, tutte.indexOf(bolla)).filter((b) => b.classList.contains('dash-bubble-user')).reverse();
    const suo = domande.length ? conRiferimento(domande[0]) : null;
    if (suo) return suo;
    if (davanti && tutte[tutte.length - 1] === bolla) return davanti;
    return domande.map(conRiferimento).find(Boolean) || null;
  }
  bubblesEl.addEventListener('click', vai);
  bubblesEl.addEventListener('keydown', vai);
  async function segna() {
    const testi = [];
    for (const b of bubblesEl.querySelectorAll('.dash-bubble-md')) {
      const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) {
        const n = w.currentNode;
        if (n.data.search(MINUTO) >= 0 && !n.parentElement.closest('.dash-minuto, a, button, pre, code')) testi.push(n);
      }
    }
    if (!testi.length) return;
    const r = await send({ type: MSG.LETTORE_VIDEO_VAI }).catch(() => null);
    const davanti = r?.ok ? { dove: r.video, durata: r.durata } : null;
    for (const n of testi) {
      const bolla = n.isConnected && n.parentElement.closest('.dash-bubble-md');
      const suo = bolla && videoDi(bolla, davanti);
      if (!suo) continue;
      const pezzi = [];
      let fin = 0;
      for (const m of n.data.matchAll(MINUTO)) {
        // Un'ora del giorno non diventa un minuto: dove si sa quanto dura il video.
        if (suo.durata && L.secondi(m[0]) > suo.durata) continue;
        const s = document.createElement('span');
        s.className = 'dash-minuto';
        s.dataset.video = suo.dove;
        s.setAttribute('role', 'button');
        s.tabIndex = 0;
        s.textContent = m[0];
        pezzi.push(n.data.slice(fin, m.index), s);
        fin = m.index + m[0].length;
      }
      if (pezzi.length) n.replaceWith(...pezzi, n.data.slice(fin));
    }
  }
  let timer = null;
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(segna, 150); }).observe(bubblesEl, { childList: true, subtree: true });
}
