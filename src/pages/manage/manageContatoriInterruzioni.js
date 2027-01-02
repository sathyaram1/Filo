// Quanto Filo interrompe (#4508), nella scheda Contatori di Gestione: i quattro numeri sopra «Azioni di Filo», le colonne
// del guardiano e ciò che una riga aperta mostra. I conti li fa il main (src/main/services/contatoriGuardianoSomme.js);
// tabella, lettura e menu stanno in manageContatori.js. Prove: tests/manage-contatori.spec.mjs.

(function () {
  'use strict';

  // Sotto questi casi una percentuale inganna: si scrive «3 su 4».
  const POCHI = 10;
  const VUOTO = '—';
  // Lo pseudonimo cambia ogni mese: su più mesi il conto delle copie non è il conto delle persone.
  const PIU_MESI = 'Una copia attiva in due mesi conta due volte.';

  function crea({ formatInt, breve, SOTTO, SPIEGA_SOTTO }) {
    const noto = (c) => !!c && !c.sotto && !c.vuoto;
    const scrivi = (c) => (noto(c) ? formatInt(c.n) : SOTTO);
    const decimale = (x) => x.toLocaleString('it-IT', { maximumFractionDigits: x < 1 ? 2 : 1, useGrouping: true });
    const quota = (r) => {
      if (!r || r.vuoto) return VUOTO;
      if (r.sotto) return SOTTO;
      return r.b < POCHI ? `${formatInt(r.a)} su ${formatInt(r.b)}` : `${Math.round((r.a / r.b) * 100)}%`;
    };
    const alGiorno = (r) => {
      if (!noto(r)) return quota(r);
      return r.b < POCHI ? `${formatInt(r.a)} in ${formatInt(r.b)} giorni` : decimale(r.a / r.b);
    };

    const NUMERI = [
      {
        id: 'domande', nome: 'Domande al giorno per persona', valore: alGiorno,
        spiega: 'Riquadri di conferma mostrati, divisi per i giorni in cui ogni persona ha usato Filo.',
        dettagli: (x, piuMesi) => [piuMesi ? `${scrivi(x.giorni)} giorni d’uso in tutto, da ${scrivi(x.persone)} copie di Filo. ${PIU_MESI}` : `${scrivi(x.persone)} persone, ${scrivi(x.giorni)} giorni d’uso in tutto.`,
          `A Normale, senza gli invii: ${alGiorno(x.normale)}. È il numero da tenere sotto 1.`],
      },
      {
        id: 'chiesto', nome: 'Azioni che hanno chiesto', valore: quota,
        spiega: 'Azioni con un riquadro di conferma, sul totale delle azioni di Filo.',
        dettagli: (x) => [`Dal costo 2 in su: ${quota(x.daDue)}. Le letture non chiedono mai e abbassano il totale.`],
      },
      {
        id: 'si', nome: 'Sì alle domande', valore: quota,
        spiega: 'Sì sul totale di sì e no. Chi non risponde resta fuori dal calcolo.',
        dettagli: (x) => [`${scrivi(x.si)} sì, ${scrivi(x.no)} no, ${scrivi(x.senza)} senza risposta.`],
      },
      {
        id: 'blocchi', nome: 'Blocchi smentiti', valore: quota,
        spiega: 'Blocchi del guardiano a cui l’utente ha detto sì, sul totale dei blocchi.',
        dettagli: (x, piuMesi) => [`${scrivi(x.si)} sì, ${scrivi(x.no)} no, ${scrivi(x.altra)} volte Filo ha trovato un’altra strada, ${scrivi(x.senza)} senza risposta.`,
          ...(x.copie ? [`Dati del guardiano da ${scrivi(x.copie.nuove)} ${piuMesi ? 'copie di Filo' : 'persone'} su ${scrivi(x.copie.tutte)}: le altre hanno una versione di prima.${piuMesi ? ` ${PIU_MESI}` : ''}`] : [])],
      },
    ];

    const date = (p) => (p.dal === p.al ? `il ${breve(p.dal)}` : `dal ${breve(p.dal)} al ${breve(p.al)}`);

    // I quattro numeri. `ordine`: il dato per cui è ordinata la tabella; `azioni`: ordina(id), rileggi(), copia(testo), frase(guasto).
    function numeri(box, somme, ordine, azioni) {
      const I = somme.interruzioni;
      const piuMesi = somme.dal.slice(0, 7) !== somme.al.slice(0, 7);
      const nodi = NUMERI.map((def) => {
        // Il guardiano si legge a parte: se non è arrivato, il suo numero è il modo di riprovare.
        const guasto = def.id === 'blocchi' ? I.guasto : '';
        const adesso = def.valore(I.adesso[def.id]);
        const prima = def.valore(I.prima[def.id]);
        const frase = `${def.nome}: ${adesso} (${date(somme)}; prima, ${date(I.periodoPrima)}: ${prima})`;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mg-ct-num';
        b.dataset.numero = def.id;
        const riga = document.createElement('span');
        riga.className = 'mg-ct-num-riga';
        const grande = document.createElement('b');
        grande.textContent = guasto ? 'Riprova' : adesso;
        if (guasto || adesso === SOTTO) grande.className = 'mg-ct-num-parole';
        riga.appendChild(grande);
        if (!guasto) {
          const p = document.createElement('small');
          p.textContent = `prima ${prima}`;
          riga.appendChild(p);
        }
        const nome = document.createElement('span');
        nome.className = 'mg-ct-num-nome';
        nome.textContent = guasto ? `${def.nome}: non si sono letti` : def.nome;
        b.append(riga, nome);
        if (guasto) {
          b.title = `I dati del guardiano non si sono letti: ${azioni.frase(guasto)}. Clic per riprovare.`;
          b.addEventListener('click', azioni.rileggi);
          b.addEventListener('contextmenu', (ev) => azioni.menu(ev, [], def.spiega));
          return b;
        }
        const dettagli = [
          ...def.dettagli(I.adesso[def.id], piuMesi).filter(() => adesso !== VUOTO),
          ...(adesso === VUOTO ? ['Nessuno ha ancora mandato questo dato.'] : []),
          ...(adesso === SOTTO ? [SPIEGA_SOTTO] : []),
          `Prima: ${date(I.periodoPrima)}.`,
        ];
        b.title = dettagli.join('\n');
        b.setAttribute('aria-pressed', ordine === def.id ? 'true' : 'false');
        b.addEventListener('click', () => azioni.ordina(def.id));
        b.addEventListener('contextmenu', (ev) => azioni.menu(ev, [{ testo: 'Copia', azione: () => azioni.copia(frase) }], [def.spiega, ...dettagli].join('\n')));
        b.draggable = true;
        b.addEventListener('dragstart', (ev) => { try { ev.dataTransfer.setData('text/plain', frase); } catch (_) {} });
        return b;
      });
      // Col fuoco su un numero, un ridisegno non lo porta via.
      const fuoco = box.contains(document.activeElement) ? document.activeElement.dataset.numero : '';
      box.replaceChildren(...nodi);
      if (fuoco) { const x = nodi.find((b) => b.dataset.numero === fuoco); if (x) x.focus({ preventScroll: true }); }
    }

    // Le colonne in fondo a quelle delle conferme. Un trattino: il guardiano non giudica mai quell'azione, o nessuno ha mandato il dato.
    const COLONNE = [
      { id: 'guardate', titolo: 'Guardate', spiega: 'Quante volte il guardiano ha giudicato quest’azione.' },
      {
        id: 'bloccate', titolo: 'Bloccate', spiega: 'Quante ne ha fermate, e quante sono sul totale di quelle guardate.',
        scrivi: (c) => (!noto(c.su) ? formatInt(c.n) : c.su.n < POCHI ? `${formatInt(c.n)} su ${formatInt(c.su.n)}` : `${formatInt(c.n)} (${Math.round((c.n / c.su.n) * 100)}%)`),
      },
      { id: 'smentite', titolo: 'Smentite', spiega: 'Quanti blocchi l’utente ha ribaltato dicendo sì. È la colonna che dice quale azione ritoccare.' },
    ].map((c) => ({ ...c, tipo: 'n', di: (r) => r.celle[c.id] }));

    // Dal più alto; ciò che non si mostra va in fondo, nell'ordine di prima.
    function ordinate(righe, ordine) {
      if (!ordine) return righe;
      const peso = (r) => {
        const c = ordine in r.celle.ordine ? r.celle.ordine[ordine] : r.celle[ordine];
        if (!noto(c)) return [-1, 0];
        return 'b' in c ? [c.a / c.b, c.b] : [c.n, 0];
      };
      return righe.map((r, i) => ({ r, i, p: peso(r) })).sort((x, y) => y.p[0] - x.p[0] || y.p[1] - x.p[1] || x.i - y.i).map((x) => x.r);
    }

    // ── La riga aperta ────────────────────────────────────────────────────────
    const ATTESE = ['fino a 0,5 s', 'fino a 1 s', 'fino a 2 s', 'fino a 5 s', 'fino a 10 s', 'fino a 30 s', 'oltre 30 s'];
    const IGNOTE = { 2: 'portate a 2', 3: 'rimaste a 3', 4: 'portate a 4' };
    const SCRIPT = {
      passato: 'passati', bloccato_da_chi_legge: 'bloccati da chi li legge', bloccato_dall_altro: 'bloccati dall’altro guardiano',
      non_leggibile: 'non leggibili',
    };
    const GRUPPI = {
      dopo_blocco: { titolo: 'Dopo un blocco' },
      muto: { titolo: 'Guardiano senza risposta' },
      attesa: { titolo: 'Attesa del guardiano', nome: (v, i) => ATTESE[i] || v },
      ignote: { titolo: 'Non riconosciute dal codice', nome: (v) => IGNOTE[v] || v },
      script: { titolo: 'Script', nome: (v) => SCRIPT[v] || v },
      livello: { titolo: 'Per livello' },
      costo: { titolo: 'Per costo', hover: (v) => (v === 'altro' ? 'Le versioni di Filo di prima mettevano qui il costo 4.' : '') },
    };
    const gruppi = (r) => (Array.isArray(r.dettaglio) ? r.dettaglio : []).filter((g) => GRUPPI[g.id]).map((g) => {
      const G = GRUPPI[g.id];
      return { ...G, id: g.id, voci: g.voci.map((v, i) => ({ ...v, nome: G.nome ? G.nome(v.nome, i) : v.nome, hover: G.hover ? G.hover(v.nome) : '' })) };
    });

    function dettaglio(r) {
      const box = document.createElement('div');
      box.className = 'mg-ct-dett';
      for (const g of gruppi(r)) {
        const t = document.createElement('table');
        t.dataset.gruppo = g.id;
        const testa = document.createElement('tr');
        for (const x of [g.titolo, ...g.voci[0].celle.map((c) => c.etichetta)]) {
          const th = document.createElement('th');
          th.textContent = x;
          testa.appendChild(th);
        }
        t.appendChild(testa);
        for (const v of g.voci) {
          const tr = document.createElement('tr');
          if (v.hover) tr.title = v.hover;
          const nome = document.createElement('td');
          nome.textContent = v.nome;
          tr.appendChild(nome);
          for (const c of v.celle) {
            const td = document.createElement('td');
            td.textContent = scrivi(c.cella);
            if (!noto(c.cella)) { td.className = 'mg-ct-sotto'; td.title = SPIEGA_SOTTO; }
            tr.appendChild(td);
          }
          t.appendChild(tr);
        }
        box.appendChild(t);
      }
      return box;
    }
    const testoDettaglio = (r) => gruppi(r).map((g) => `${g.titolo}: ${g.voci.map((v) => `${v.nome} ${v.celle.map((c) => [c.etichetta, scrivi(c.cella)].filter(Boolean).join(' ')).join(', ')}`).join('; ')}`);

    return { numeri, COLONNE, ordinate, dettaglio, testoDettaglio };
  }

  window.SN_MG_INTERRUZIONI = { crea };
})();
