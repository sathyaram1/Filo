// «Cosa è cambiato» nel lettore (#3493): la differenza fra il file di adesso e l'originale tenuto da Filo, i segni a
// margine, l'elenco con prima e dopo, tornare com'era. Tornare indietro è una modifica come le altre: si annulla.

(function (global) {
  'use strict';

  const MOSTRATI_MAX = 300;
  const C = () => global.SN_CAMBI_RIGHE;
  const quando = (t) => new Date(t).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

  // `d`: { testo(), manda(msg), file(), copri(testo), scrivi(testo), vaiARiga(n), apri(dato), menu(e, voci), avviso, MSG }
  function crea(d) {
    let base = '';
    let formatoBase = null;
    let originale = null;       // { quando, testo, formato } tenuto dal main
    let versioni = [];
    let cambi = [];

    const righe = (n) => `${n.toLocaleString('it-IT', { useGrouping: true })} ${n === 1 ? 'cambio' : 'cambi'}`;
    const una = (r) => (r.length ? d.copri(r.join('\n')) : '(niente)');

    async function rileggi() {
      const r = await d.manda({ type: d.MSG.CODICE_ORIGINALE, id: d.file().id });
      if (!r || !r.ok) return;
      originale = r.originale;
      versioni = r.versioni || [];
      if (originale) { base = originale.testo; formatoBase = originale.formato; }
      ricalcola();
    }

    // Senza un originale il confronto è con com'era all'apertura; `base` si sposta se il file cambia da fuori.
    function parti(testo, formato) { if (!originale) { base = testo; formatoBase = formato; } ricalcola(); }
    function ricalcola() { cambi = C().cambi(base, d.testo()); return cambi; }

    // Riga → { tipo, detto, rimetti }. Dove le righe sono tante quante prima, se ne rimette una sola.
    function segni() {
      const m = new Map();
      for (const c of cambi) {
        const pari = c.prima.length === c.dopo.length;
        const quante = Math.max(1, c.dopo.length);
        for (let i = 0; i < quante && m.size < 20000; i++) {
          const era = pari ? [c.prima[i]] : c.prima;
          const pezzo = pari ? { ...c, daDopo: c.daDopo + i, prima: [c.prima[i]], dopo: [c.dopo[i]] } : c;
          m.set(c.riga + i, {
            tipo: 'cambio',
            detto: !c.prima.length ? 'Riga nuova' : `${c.dopo.length ? 'Com\'era' : 'Qui c\'era'}: ${una(era).slice(0, 600)}`,
            rimetti: () => d.scrivi(C().rimetti(d.testo(), pezzo)),
          });
        }
      }
      return m;
    }

    function comEra() {
      const formato = formatoBase;
      if (!d.scrivi(base, formato)) return;
      d.avviso('Il file è tornato com\'era.', { annulla: true });
    }

    async function usaVersione(v, detto = 'Ho rimesso quella versione.') {
      const r = await d.manda({ type: d.MSG.CODICE_VERSIONE, id: d.file().id, versione: v });
      if (!r || !r.ok) { d.avviso('Quella versione non c\'è più.'); return; }
      if (d.scrivi(r.testo, r.formato)) d.avviso(detto, { annulla: true });
    }

    function destro() {
      return [
        ...versioni.slice(0, 8).map((v) => [`Torna alla versione del ${quando(v.quando)}${v.come === 'fuori' ? ' (di un altro programma)' : ''}`, () => usaVersione(v.id)]),
        ...(originale ? [
          ['Salva l\'originale come copia', async () => {
            const r = await d.manda({ type: d.MSG.CODICE_SALVA_COPIA, id: d.file().id, originale: true });
            if (r && r.ok) d.avviso(`Salvato: ${r.nome}`); else if (r && !r.annullato) d.avviso('La copia non si è salvata. Riprova.');
          }],
          ['Dimentica l\'originale e le versioni', async () => {
            const ok = await global.SN_CONFIRM_UI.confirm({ title: 'Dimenticare l\'originale?', text: 'Filo cancella la copia di com\'era il file e le versioni di mezzo. Il file resta com\'è adesso, e non si potrà più tornare indietro.', okLabel: 'Dimentica' });
            if (!ok) return;
            const r = await d.manda({ type: d.MSG.CODICE_DIMENTICA, id: d.file().id });
            if (!r || !r.ok) { d.avviso('Non ci sono riuscito. Riprova.'); return; }
            originale = null;
            versioni = [];
            parti(d.testo(), d.file().formato);
            d.dopo();
          }],
        ] : []),
      ];
    }

    function riquadro(host, dato) {
      const el = document.createElement('div');
      el.className = 'cd-el';
      host.appendChild(el);
      let ora = dato && dato.riga;
      function disegna() {
        el.replaceChildren();
        const capo = document.createElement('div');
        capo.className = 'cd-el-riga';
        const detto = document.createElement('span');
        detto.className = 'cd-el-dato';
        detto.textContent = cambi.length ? `${righe(cambi.length)}. Il resto è identico.` : 'Il file è identico all\'originale.';
        capo.appendChild(detto);
        if (cambi.length) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'cd-tasto';
          b.textContent = 'Torna com\'era';
          if (originale) b.title = `Com'era il ${quando(originale.quando)}`;
          b.addEventListener('click', comEra);
          capo.appendChild(b);
        }
        const lista = document.createElement('div');
        lista.className = 'cd-elenco';
        for (const c of cambi.slice(0, MOSTRATI_MAX)) {
          const v = document.createElement('button');
          v.type = 'button';
          v.className = 'cd-voce';
          if (ora >= c.riga && ora < c.riga + Math.max(1, c.dopo.length)) v.classList.add('cd-voce-ora');
          v.draggable = true;
          v.title = 'Va lì';
          const n = document.createElement('span');
          n.className = 'cd-voce-n';
          n.textContent = `Riga ${c.riga}`;
          v.appendChild(n);
          for (const [quali, classe] of [[c.prima, 'cd-prima'], [c.dopo, 'cd-dopo']]) {
            if (!quali.length) continue;
            const s = document.createElement('span');
            s.className = classe;
            const t = d.copri(quali.slice(0, 40).join('\n'));
            s.textContent = quali.length > 40 ? `${t}\n… e altre ${quali.length - 40} righe` : t || ' ';
            v.appendChild(s);
          }
          v.addEventListener('click', () => d.vaiARiga(c.riga));
          v.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            e.stopPropagation();
            d.menu(e, [
              ['Rimetti com\'era', () => d.scrivi(C().rimetti(d.testo(), c))],
              ...(c.prima.length ? [['Copia com\'era', () => d.copia(c.prima.join('\n'))]] : []),
            ]);
          });
          v.addEventListener('dragstart', (e) => {
            e.dataTransfer.setData('text/plain', `${d.file().nome}, riga ${c.riga}\nPrima: ${una(c.prima)}\nDopo: ${una(c.dopo)}`);
          });
          lista.appendChild(v);
        }
        el.append(capo, lista);
        if (cambi.length > MOSTRATI_MAX) {
          const nota = document.createElement('div');
          nota.className = 'cd-el-nota';
          nota.textContent = `Si vedono i primi ${MOSTRATI_MAX}. Gli altri hanno il segno accanto alla riga.`;
          el.appendChild(nota);
        }
        const qui = el.querySelector('.cd-voce-ora');
        if (qui) qui.scrollIntoView({ block: 'nearest' });
      }
      disegna();
      return { aggiorna: disegna, dato: (x) => { ora = x && x.riga; disegna(); } };
    }

    return {
      rileggi, parti, ricalcola, segni, riquadro, destro, comEra, usaVersione,
      elenco: () => cambi,
      serve: () => cambi.length > 0 || !!originale || versioni.length > 0,
      conOriginale: () => !!originale,
      quanti: () => righe(cambi.length),
    };
  }

  global.SN_LETTORE_CAMBI = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : this);
