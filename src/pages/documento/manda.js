// L'uscita del documento: la copia con le modifiche, da rimandare alla pagina da cui è arrivato, salvare o trascinare
// fuori. L'originale non cambia, e l'invio lo fa l'utente: qui si dice «copia pronta», mai «inviato».

(function (global) {
  'use strict';

  function crea(D) {
    const { MSG, manda, doc, storia, campi, foglio } = D;
    const M = doc.modifica;
    let formato = D.formato;
    // La copia tiene l'estensione dell'originale: un modello chiamato .docx resta un modello dentro, e Word lo rifiuta.
    const sua = global.SN_NOMI_FILE.estensioneScritto(D.nome);
    const TIPI = { pdf: '.pdf', [D.formato]: sua && /^\.o/.test(sua) === (D.formato === 'odt') ? sua : `.${D.formato}` };

    // ── cosa è cambiato, in parole ────────────────────────────────────────
    const compilati = () => campi.tutti().filter(({ P, c }) => !c.vuoto && storia.cambiato(storia.gruppoDi(P)));
    // Un gruppo cambiato solo dentro i suoi spazi è un modulo compilato, non un testo corretto.
    function corretti() {
      const pieni = new Set(compilati().map(({ c }) => c.n));
      return storia.cambiati().filter((n) => !pieni.has(n) && storia.originale(n).testo.trim() !== storia.testoOra(n).trim());
    }
    function differenza(prima, dopo) {
      const a = prima.split(/(\s+)/);
      const b = dopo.split(/(\s+)/);
      let i = 0;
      while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
      let j = 0;
      while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j += 1;
      const corto = (l) => { const s = l.join('').replace(/\s+/g, ' ').trim(); return s.length > 90 ? `${s.slice(0, 89)}…` : s; };
      return [corto(a.slice(i, a.length - j)), corto(b.slice(i, b.length - j))];
    }
    function racconto() {
      const c = corretti();
      const testa = compilati().length ? 'Ecco il documento compilato.' : c.length ? 'Ecco il documento con le mie modifiche.' : 'Ecco il documento.';
      const righe = c.slice(0, 8).map((n) => {
        const [x, y] = differenza(storia.originale(n).testo, storia.testoOra(n));
        return !x ? `aggiunto «${y}»` : !y ? `tolto «${x}»` : `«${x}» diventa «${y}»`;
      });
      if (c.length > righe.length) righe.push(`e altri ${c.length - righe.length} punti`);
      return righe.length ? `${testa}\n${righe.map((r) => `- ${r}`).join('\n')}` : testa;
    }

    // ── il nome della copia ───────────────────────────────────────────────
    const tronco = () => D.nome.slice(0, D.nome.length - sua.length);
    function proposto() {
      const t = tronco();
      if (!D.modificato()) return t;
      if (corretti().length || !compilati().length) {
        const v = /^(.*?[ _.-]?v(?:er(?:sione)?)?[ ._]?)(\d{1,3})(?!\d)(?:[ _-]*(?:def(?:initiv[oa])?|final[ei]?|ok|ultim[oa]))*(.*)$/i.exec(t);
        if (v) return `${v[1]}${String(Number(v[2]) + 1).padStart(v[2].length, '0')}${v[3]}`;
      }
      const fine = compilati().length ? ' - compilato' : ' - modificato';
      return t.endsWith(fine) ? t : `${t}${fine}`;
    }

    // ── la copia ──────────────────────────────────────────────────────────
    async function byte(f) {
      if (f === 'pdf') { await D.finito; const r = await manda(MSG.DOCUMENTO_PDF); if (!r || !r.ok) throw new Error('pdf'); return new Uint8Array(r.bytes); }
      return global.SN_DOC_ZIP.scrivi(D.zip, await doc.esporta());
    }
    async function salva(nome, f) {
      let b;
      try { b = await byte(f); } catch (e) { console.warn('[Filo] copia', e); D.avviso('Non riesco a preparare la copia. Riprova.'); return false; }
      const r = await manda(MSG.DOCUMENTO_COPIA, { nome: `${nome}${TIPI[f]}`, bytes: b });
      if (r && r.ok) { D.avviso(`Copia pronta: ${r.nome}`, { azione: 'Mostra nella cartella', fa: () => manda(MSG.DOCUMENTO_MOSTRA, { copia: true }) }); return true; }
      if (r && r.annullata) return false;
      const perche = { originale: 'Quello è l\'originale, e Filo non lo cambia mai. Dai un altro nome alla copia.', spazio: 'Il disco è pieno: la copia non è salvata.', permessi: 'In quella cartella il computer non lascia scrivere. Scegline un\'altra.', solaLettura: 'In quella cartella non si può scrivere. Scegline un\'altra.', occupato: 'Un file con quel nome è aperto in un altro programma. Chiudilo o cambia nome.' };
      D.avviso(perche[r && r.motivo] || 'Non riesco a salvare la copia. Riprova.', { durata: 9000 });
      return false;
    }
    // Con le modifiche, il programma apre una copia: aprire l'originale mostrerebbe il foglio com'era.
    async function apriFuori() {
      if (D.modificato() && !(await salva(proposto(), D.formato))) return;
      const r = await manda(MSG.DOCUMENTO_APRI_FUORI, { copia: D.modificato() });
      if (!r || !r.ok) D.avviso((r && r.frase) || 'Il programma non si è aperto.');
      else if (r.detto) D.avviso(r.detto);
    }

    // ── gli avvisi, solo se veri ──────────────────────────────────────────
    function avvisi() {
      const out = [];
      const vuoti = D.vuoti();
      if (vuoti.length && (D.modificato() || compilati().length)) out.push({ testo: vuoti.length === 1 ? 'Uno spazio è ancora vuoto' : `${vuoti.length} spazi sono ancora vuoti`, vai: vuoti[0] });
      const firme = campi.tutti().filter(({ P, c }) => c.vuoto && campi.eFirma(P, c));
      if (firme.length && !D.host.querySelector('.dc-firma')) out.push({ testo: 'Manca la firma', vai: firme[0] });
      if (formato !== 'pdf') {
        let rev = 0;
        for (const P of doc.paragrafi()) for (const p of doc.pezzi(P)) if (p.rev) rev += 1;
        const c = doc.commenti.size;
        const dette = [c && (c === 1 ? 'un commento' : `${c} commenti`), rev && 'le revisioni'].filter(Boolean);
        if (dette.length) out.push({ testo: `${c > 1 || (c && rev) || rev ? 'Restano' : 'Resta'} ${dette.join(' e ')}: chi riceve il file li vede` });
      }
      return out;
    }

    // ── il riquadro ───────────────────────────────────────────────────────
    async function apri({ f = null } = {}) {
      if (f) formato = f;
      const r = document.createElement('div');
      r.className = 'dc-riq dc-manda';
      r.innerHTML = `<div class="dc-manda-foglio" draggable="true"></div>
        <div class="dc-manda-lato"><textarea class="dc-manda-nome" rows="1" aria-label="Nome della copia" spellcheck="false"></textarea>
        <div class="dc-formati" role="group" aria-label="Formato"></div><div class="dc-avvisi"></div><div class="dc-manda-fine"></div></div>`;
      const vista = r.querySelector('.dc-manda-foglio');
      const nome = r.querySelector('textarea');
      const formati = r.querySelector('.dc-formati');
      const scatolaAvvisi = r.querySelector('.dc-avvisi');
      const fine = r.querySelector('.dc-manda-fine');
      const q = D.riquadro(r, { nome: 'Manda' });
      vista.title = 'Trascinalo in una pagina o in una cartella';
      nome.value = proposto();
      const cresci = () => { nome.style.height = 'auto'; nome.style.height = `${nome.scrollHeight + 2}px`; };
      const nomeVero = () => nome.value.replace(/\s+/g, ' ').trim() || proposto();

      const mini = foglio.pagine[0].cloneNode(true);
      mini.querySelectorAll('.dc-toccato, .dc-campo, .dc-cella').forEach((x) => x.classList.remove('dc-toccato', 'dc-campo', 'dc-cella', 'dc-saputo'));
      const di = foglio.pagine[0].querySelectorAll('.dc-img');
      mini.querySelectorAll('.dc-img').forEach((x, i) => { if (di[i].src) x.src = di[i].src; });
      const scatola = document.createElement('div');
      scatola.className = 'dc-mini';
      scatola.style.cssText = `${doc.cssBase()};pointer-events:none`;
      scatola.append(mini);
      vista.append(scatola);
      const misura = () => {
        const s = foglio.pagine[0]._sez;
        const b = vista.getBoundingClientRect();
        const v = Math.min((b.width - 40) / (s.w * 4 / 3), (b.height - 40) / (s.h * 4 / 3));
        const z = b.width / vista.offsetWidth || 1;
        scatola.style.transform = `scale(${v / z})`;
        scatola.style.left = `${(b.width / z - s.w * 4 / 3 * v / z) / 2}px`;
        scatola.style.top = `${(b.height / z - s.h * 4 / 3 * v / z) / 2}px`;
      };

      // La copia si prepara subito: chi la trascina, o la rimanda, non aspetta.
      let pronta = null;
      let attesa = 0;
      function prepara(ritardo = 0) {
        clearTimeout(attesa);
        const mia = pronta = {};
        mia.fatto = new Promise((ok) => {
          attesa = setTimeout(async () => {
            try { const x = await manda(MSG.DOCUMENTO_PRONTA, { nome: `${nomeVero()}${TIPI[formato]}`, bytes: await byte(formato) }); mia.chiave = x && x.ok ? x.chiave : ''; } catch (e) { console.warn('[Filo] copia', e); mia.chiave = ''; }
            ok(mia.chiave);
          }, ritardo);
        });
      }
      vista.addEventListener('dragstart', (e) => {
        e.preventDefault();
        if (pronta && pronta.chiave) manda(MSG.DOCUMENTO_TRASCINA, { chiave: pronta.chiave });
        else D.avviso(pronta && pronta.chiave === '' ? 'Non riesco a preparare la copia. Riprova.' : 'Un attimo: preparo la copia.');
      });

      function disegnaAvvisi() {
        scatolaAvvisi.replaceChildren(...avvisi().map((a) => {
          const b = document.createElement(a.vai ? 'button' : 'div');
          b.className = 'dc-avviso';
          b.textContent = a.testo;
          if (a.vai) { b.type = 'button'; b.addEventListener('click', () => { q.chiudi(); D.vaiA(a.vai.P, a.vai.c.da, { lampo: true }); }); }
          return b;
        }));
      }
      function disegnaFormati() {
        formati.replaceChildren(...[D.formato, 'pdf'].map((x) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = x === 'pdf' ? 'PDF' : x === 'odt' ? 'LibreOffice' : 'Word';
          b.setAttribute('aria-pressed', String(x === formato));
          b.addEventListener('click', () => { if (formato === x) return; formato = x; disegnaFormati(); disegnaAvvisi(); prepara(); });
          return b;
        }));
      }
      const tasto = (testo, pieno, fa) => { const b = document.createElement('button'); b.type = 'button'; b.className = `dc-tasto${pieno ? ' pieno' : ''}`; b.textContent = testo; b.addEventListener('click', async () => { b.disabled = true; await fa(); b.disabled = false; }); return b; };
      const salvaQui = async () => { if (await salva(nomeVero(), formato)) q.chiudi(); };
      function tasti(d) {
        const l = [];
        if (d && d.ok) {
          const b = tasto(`Rimanda a ${d.nome}`, true, async () => {
            const chiave = await pronta.fatto;
            const x = chiave && await manda(MSG.DOCUMENTO_RIMANDA, { chiave, testo: racconto() });
            if (x && x.ok) q.chiudi(); else D.avviso('Non riesco a tornare a quella pagina. Salva una copia e allegala da lì.');
          });
          if (d.titolo) b.title = d.titolo;
          l.push(b);
        }
        l.push(tasto('Salva una copia', !l.length, salvaQui));
        fine.replaceChildren(...l);
      }
      nome.addEventListener('input', () => { cresci(); prepara(500); });
      nome.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const b = fine.querySelector('.pieno'); if (b) b.click(); } });
      disegnaFormati();
      disegnaAvvisi();
      tasti(null);
      cresci();
      misura();
      prepara();
      if (D.da) tasti(await manda(MSG.DOCUMENTO_DESTINAZIONE));
    }

    const voci = () => [
      { label: D.formato === 'odt' ? 'Manda come LibreOffice' : 'Manda come Word', icona: 'share', onClick: () => apri({ f: D.formato }) },
      { label: 'Manda come PDF', icona: 'export', onClick: () => apri({ f: 'pdf' }) },
      { label: 'Salva una copia', icona: 'saveForLater', onClick: () => salva(proposto(), D.formato) },
      { label: `Apri in ${D.fuori()}`, icona: 'openTab', onClick: apriFuori },
    ];
    return { apri, voci, apriFuori, proposto, racconto, salva };
  }

  global.SN_DOC_MANDA = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : this);
