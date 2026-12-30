// Le correzioni di «Valuta» sotto il parere dell'Aiuto (#1449): un clic scrive la correzione nel campo valutato, un
// altro la toglie. La spunta dice cosa c'è nel testo del campo adesso (src/shared/pezzoNelTesto.js), non cosa si è premuto.

(function (global) {
  'use strict';
  if (global.SN_CORREZIONI_VALUTA) return;

  const Pezzo = global.SN_PEZZO_NEL_TESTO;
  // Abbastanza da ritrovare il punto anche se il campo è cambiato altrove, poco da fallire se si è scritto proprio lì.
  const INTORNO = 16;

  // `campi`: legge, corregge e segue un campo, qui o nella pagina sotto lo strato. `riga(testo)`: una riga nella
  // conversazione. `conta(esito)`: i contatori. `gestoVero(e)`: il clic è dell'utente. `estratto(testo)`: accorciato.
  function crea({ campi, riga, conta, gestoVero, estratto }) {
    const T = (chiave, ...arg) => global.SN_I18N.t(chiave, ...arg);
    // { campo, aggiorna, lascia } di ogni lista mostrata.
    let liste = [];

    // `mandato`: il testo che il modello ha giudicato; da lì ogni correzione si segue fino al testo di adesso.
    async function mostra(afterEl, correzioni, { campo, mandato }) {
      const adesso = await campi.leggi(campo);
      if (!afterEl.isConnected) return 0;
      const wrap = document.createElement('div');
      wrap.className = 'sn-sidebar-correzioni';
      const divise = adesso && adesso.aBlocchi ? correzioni.flatMap(Pezzo.perRiga) : correzioni;
      const bottoni = divise.map((c) => bottone(c, campo, String(mandato || '')));
      for (const b of bottoni) wrap.appendChild(b.el);
      const aggiorna = (testo) => { for (const b of bottoni) b.aggiorna(testo); };
      const rileggi = async () => { const r = await campi.leggi(campo); if (r) aggiorna(r.testo); };
      for (const b of bottoni) b.suScritto = aggiorna;
      if (adesso) aggiorna(adesso.testo);
      // Una casella riscritta dal sito non avvisa nessuno: si rilegge prima che il clic parta.
      wrap.addEventListener('pointerenter', rileggi);
      afterEl.insertAdjacentElement('afterend', wrap);
      liste.push({ campo, rileggi, lascia: campi.segui(campo, rileggi) });
      return bottoni.length;
    }

    function bottone(c, campo, mandato) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sn-sidebar-correzione';
      const pezzo = (cls, testo) => {
        const el = document.createElement('span');
        el.className = cls;
        el.textContent = testo;
        return el;
      };
      const testa = pezzo('sn-sidebar-correzione-riga', '');
      testa.append(pezzo('sn-sidebar-correzione-prima', c.prima));
      if (c.dopo) testa.append(pezzo('sn-sidebar-correzione-freccia', '→'), pezzo('sn-sidebar-correzione-dopo', c.dopo));
      btn.appendChild(testa);
      if (c.perche) btn.appendChild(pezzo('sn-sidebar-correzione-perche', c.perche));

      const io = { el: btn, suScritto: () => {} };
      let stato = Pezzo.nasce(c, mandato);
      // Il pezzo tolto da una correzione che non scrive niente, com'era nel campo.
      let tolto = c.prima;
      // Un clic alla volta: nello strato la risposta della pagina arriva dopo, e un secondo clic scriverebbe due volte.
      let occupato = false;
      const disegna = () => {
        btn.classList.toggle('sn-sidebar-correzione-fatta', stato.scritta);
        btn.setAttribute('aria-pressed', stato.scritta ? 'true' : 'false');
        btn.title = T(stato.scritta ? 'help_correzione_togli' : 'help_correzione_applica');
      };
      disegna();
      io.aggiorna = (testo) => {
        if (occupato) return;
        stato = Pezzo.aggiorna(c, stato, testo);
        disegna();
      };

      async function scrivi() {
        const r = await campi.sostituisci(campo, c.prima, c.dopo, stato.posto ? stato.posto.start : 0);
        if (r.sparito) return 'help_correzione_sparito';
        if (r.fraBlocchi) return 'help_correzione_fra_blocchi';
        if (r.dove === undefined) return r.manca ? 'help_correzione_manca' : 'help_correzione_ferma';
        if (!c.dopo) tolto = r.tolto || c.prima;
        conta('correzione_accettata');
        return r.dove;
      }
      async function togli() {
        const { start } = stato.posto;
        const r = c.dopo ? await campi.sostituisci(campo, c.dopo, c.prima, start)
          : await campi.rimetti(campo, tolto, stato.testo.slice(Math.max(0, start - INTORNO), start), stato.testo.slice(start, start + INTORNO), start);
        if (r.sparito) return 'help_correzione_sparito';
        if (r.dove === undefined) return 'help_correzione_non_tolta';
        conta('correzione_tolta');
        return r.dove;
      }

      btn.addEventListener('click', async (e) => {
        if (!gestoVero(e) || occupato) return;
        occupato = true;
        try {
          const vista = stato.scritta;
          const prima = await campi.leggi(campo);
          if (!prima) { riga(T('help_correzione_sparito')); return; }
          stato = Pezzo.aggiorna(c, stato, prima.testo);
          // Il campo è già come il clic lo voleva: basta che il bottone lo dica.
          if (stato.scritta !== vista) return;
          const esito = await (vista ? togli() : scrivi());
          if (typeof esito === 'string') {
            const dato = esito === 'help_correzione_non_tolta' ? global.SN_TASTI?.etichetta?.('Ctrl+Z') || 'Ctrl+Z' : estratto(c.prima);
            riga(T(esito, dato));
            return;
          }
          const ora = await campi.leggi(campo);
          if (ora) stato = Pezzo.messa(c, ora.testo, esito, !vista);
        } finally {
          occupato = false;
          disegna();
          io.suScritto(stato.testo);
        }
      });
      return io;
    }

    return {
      mostra,
      // Il campo `uguale` è cambiato nella pagina.
      cambiato(uguale) { for (const l of liste) if (uguale(l.campo)) l.rileggi(); },
      lascia() { for (const l of liste) l.lascia(); liste = []; },
    };
  }

  global.SN_CORREZIONI_VALUTA = { crea };
})(typeof globalThis !== 'undefined' ? globalThis : self);
