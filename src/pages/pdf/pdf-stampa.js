// La stampa e la copia del lettore PDF (#3490). La stampa manda le pagine come immagini a 200 punti per pollice, con ciò
// che è scritto nei campi; la finestra della stampante è quella del sistema.

(function (global) {
  'use strict';

  const DPI = 200;

  // opts: { foglio, nome(), d, MSG, avviso(testo) }
  function crea(opts) {
    const F = opts.foglio;
    let inCorso = null;

    function velo() {
      const v = document.createElement('div');
      v.className = 'pdf-lavoro';
      v.setAttribute('role', 'status');
      const t = document.createElement('span');
      const b = document.createElement('progress');
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'pdf-bottone';
      x.textContent = 'Annulla';
      v.append(t, b, x);
      document.body.append(v);
      return { v, t, b, x };
    }

    async function stampa(pagine = null) {
      if (inCorso || !F.doc) return;
      const quali = pagine || Array.from({ length: F.quante() }, (_, i) => i + 1);
      const mio = inCorso = { fermo: false };
      const w = velo();
      const ferma = () => { mio.fermo = true; if (mio.compito) mio.compito.cancel(); };
      w.x.addEventListener('click', ferma);
      const casa = document.createElement('div');
      casa.className = 'pdf-carta-stampa';
      const regola = document.createElement('style');
      const url = [];
      try {
        const giro = F.giro();
        const scritto = F.doc.annotationStorage.print;
        for (let i = 0; i < quali.length && !mio.fermo; i++) {
          w.t.textContent = quali.length > 1 ? `Preparo la stampa, pagina ${i + 1} di ${quali.length}` : 'Preparo la stampa';
          w.b.max = quali.length;
          w.b.value = i;
          const p = await F.doc.getPage(quali[i]);
          const r = (p.rotate + giro) % 360;
          const uno = p.getViewport({ scale: 1, rotation: r });
          const vp = p.getViewport({ scale: Math.min(DPI / 72, Math.sqrt(16e6 / (uno.width * uno.height))), rotation: r });
          const c = document.createElement('canvas');
          c.width = Math.round(vp.width);
          c.height = Math.round(vp.height);
          mio.compito = p.render({ canvas: c, viewport: vp, intent: 'print', annotationMode: 3, printAnnotationStorage: scritto });
          await mio.compito.promise;
          const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
          c.width = 0;
          const u = URL.createObjectURL(blob);
          url.push(u);
          const foglio = document.createElement('div');
          // Ogni foglio ha la misura della sua pagina: un disegno largo in mezzo a un testo non esce rimpicciolito.
          const nome = `m${Math.round(uno.width)}x${Math.round(uno.height)}`;
          if (!regola.textContent.includes(`@page ${nome} `)) regola.textContent += `@page ${nome} { size: ${uno.width / 72}in ${uno.height / 72}in; margin: 0; }\n`;
          foglio.style.page = nome;
          // L'immagine arrotonda al punto: una riga in più della pagina farebbe uscire un foglio bianco dopo ognuno.
          foglio.style.height = `calc(${uno.height / 72}in - 1px)`;
          const img = document.createElement('img');
          img.src = u;
          img.alt = '';
          foglio.append(img);
          casa.append(foglio);
          await img.decode().catch(() => {});
        }
        if (mio.fermo) return;
        w.v.remove();
        document.head.append(regola);
        document.body.append(casa);
        document.title = opts.nome();
        await new Promise((ok) => { global.addEventListener('afterprint', ok, { once: true }); global.print(); });
      } catch (e) {
        if (!mio.fermo) { console.warn('[Filo] stampa del PDF:', e); opts.avviso('La stampa non è partita. Riprova, o salva una copia e stampala da un altro programma.'); }
      } finally {
        w.v.remove();
        casa.remove();
        regola.remove();
        for (const u of url) URL.revokeObjectURL(u);
        inCorso = null;
      }
    }

    function scarica(dati, nome, tipo = 'application/octet-stream') {
      const u = URL.createObjectURL(new Blob([dati], { type: tipo }));
      const a = document.createElement('a');
      a.href = u;
      a.download = String(nome || 'allegato');
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 60000);
    }

    // Con qualcosa scritto nei campi la copia lo porta con sé; senza, è il file di partenza, byte per byte.
    async function copia() {
      try {
        if (F.doc.annotationStorage.size > 0) { scarica(await F.doc.saveDocument(), opts.nome(), 'application/pdf'); return true; }
        const r = await chrome.runtime.sendMessage({ type: opts.MSG.PDF_SALVA_COPIA, d: opts.d });
        if (!r || !r.ok) throw new Error((r && r.motivo) || 'scrittura');
        return true;
      } catch (e) {
        opts.avviso(e && e.message === 'assente' ? 'Il file non c\'è più dove l\'avevi aperto, quindi non si può copiare.'
          : e && e.message === 'pieno' ? 'Non c\'è abbastanza spazio sul disco per la copia.' : 'La copia non è riuscita. Riprova.');
        return false;
      }
    }

    return { stampa, copia, scarica };
  }

  global.SN_PDF_STAMPA = { crea };
})(window);
