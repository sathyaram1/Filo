// Il riquadro rapido accanto alla barra laterale (#4318): il volume col cursore, il Bluetooth col suo interruttore.
// Il resto lo fa l'app nella home.

(function (global) {
  'use strict';

  const VOLUMI = [0, 25, 50, 75, 100];
  const PASSO = 5;
  // Quanto il valore appena scelto vale più di quello letto: il computer risponde un attimo dopo.
  const MIO_MS = 1500;
  const ROTELLA = 40;

  // p: { nodo, svg(nome, px), comando(d), app(id) }
  function crea(p) {
    const { nodo } = p;
    let quale = '';
    let mio = null;
    let voce = null;
    let corsa = 0;

    const livelloDi = (v) => (mio && Date.now() - mio.quando < MIO_MS ? mio.livello : v.livello);
    const metti = (livello) => {
      const n = Math.max(0, Math.min(100, Math.round(livello)));
      mio = { livello: n, quando: Date.now() };
      p.comando({ cosa: 'volume', livello: n });
      return n;
    };

    function tasto(classe, fai) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `tasto ${classe}`.trim();
      b.addEventListener('click', (e) => { if (e.isTrusted) fai(); });
      return b;
    }
    function riga(classe, ...figli) {
      const d = document.createElement('div');
      d.className = `riga ${classe}`.trim();
      d.append(...figli);
      return d;
    }
    function apriLApp() {
      const b = tasto('', () => p.app(quale));
      b.textContent = 'Apri l\'app';
      return b;
    }

    const parti = {};
    function monta() {
      nodo.replaceChildren();
      nodo.setAttribute('aria-label', quale === 'volume' ? 'Volume' : 'Bluetooth');
      if (quale === 'volume') {
        parti.muto = tasto('quadro', () => p.comando({ cosa: 'volume', muto: !(voce && voce.volume && voce.volume.muto) }));
        parti.cursore = document.createElement('input');
        Object.assign(parti.cursore, { type: 'range', min: 0, max: 100, step: 1 });
        parti.cursore.setAttribute('aria-label', 'Volume');
        parti.cursore.addEventListener('input', () => { parti.numero.textContent = String(metti(Number(parti.cursore.value))); });
        parti.numero = document.createElement('span');
        parti.numero.className = 'numero';
        nodo.append(riga('', parti.muto, parti.cursore, parti.numero), riga('pronti', ...VOLUMI.map((n) => {
          const b = tasto('', () => { parti.cursore.value = String(metti(n)); parti.numero.textContent = String(n); });
          b.textContent = String(n);
          b.setAttribute('aria-label', `Volume ${n}%`);
          return b;
        })), apriLApp());
      } else {
        parti.acceso = tasto('', () => p.comando({ cosa: 'bluetooth', acceso: !(voce && voce.bluetooth && voce.bluetooth.acceso) }));
        parti.nomi = document.createElement('ul');
        parti.nomi.className = 'collegati';
        nodo.append(parti.acceso, parti.nomi, apriLApp());
      }
    }

    function aggiorna() {
      if (quale === 'volume') {
        const v = voce.volume;
        const l = livelloDi(v);
        parti.muto.innerHTML = p.svg(voce.icona, 18);
        parti.muto.setAttribute('aria-pressed', v.muto ? 'true' : 'false');
        parti.muto.setAttribute('aria-label', v.muto ? 'Riattiva l\'audio' : 'Muto');
        if (!parti.cursore.matches(':active')) parti.cursore.value = String(l);
        parti.numero.textContent = v.muto ? 'Muto' : String(l);
      } else {
        const b = voce.bluetooth;
        parti.acceso.innerHTML = p.svg(voce.icona, 18);
        parti.acceso.append(b.acceso ? 'Spegni il Bluetooth' : 'Accendi il Bluetooth');
        parti.acceso.setAttribute('aria-pressed', b.acceso ? 'true' : 'false');
        parti.nomi.hidden = !b.nomi.length;
        parti.nomi.replaceChildren(...b.nomi.map((n) => { const li = document.createElement('li'); li.textContent = n; li.title = n; return li; }));
      }
    }

    return {
      stato(r) {
        voce = (r && r.voce) || null;
        if (!voce || !(voce.volume || voce.bluetooth)) { nodo.hidden = true; quale = ''; return; }
        if (quale !== r.quale) { quale = r.quale; monta(); }
        nodo.hidden = false;
        aggiorna();
      },
      posa(y) { nodo.style.top = `${Math.max(8, Math.min(y, innerHeight - nodo.offsetHeight - 8))}px`; },
      // Ciò che si usa subito dalla tastiera: il cursore, o l'interruttore.
      primo: () => nodo.querySelector('input') || nodo.querySelector('button'),
      // La rotella sull'icona del volume: su alza, giù abbassa.
      rotella(e, v) {
        corsa += e.deltaY;
        if (Math.abs(corsa) < ROTELLA) return;
        const verso = corsa > 0 ? -PASSO : PASSO;
        corsa = 0;
        metti(livelloDi(v) + verso);
      },
    };
  }

  global.SN_BARRA_RIQUADRO = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : this);
