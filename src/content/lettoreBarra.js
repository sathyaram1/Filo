// La barra del tempo del lettore video (#3491): play, minuto, traccia con le figurine al passaggio, il pezzo da ripetere
// coi suoi due segni da spostare, durata. Legge il video, i salti li chiede a chi la usa: è lui che li conta e li annulla.

(function (global) {
  'use strict';

  // `v`: il video; `durata()`; `foto()`: i fotogrammi, o null; `comeSiVede(tela)`: girata e specchiata come il video;
  // `vai(t, { trascina, da })`; `pezzo(p, { fine })`: il pezzo coi segni spostati; `play()`.
  function crea({ v, durata, foto, comeSiVede, vai,pezzo: cambiaPezzo, play, presa = () => {} }) {
    const L = global.SN_LETTORE_VIDEO;
    const Icone = global.SN_ICONS;
    const div = (classe) => { const d = document.createElement('div'); d.className = classe; return d; };

    const barra = div('lv-barra');
    const avvia = document.createElement('button');
    avvia.type = 'button';
    avvia.className = 'lv-icona lv-play';
    avvia.addEventListener('click', (e) => { if (e.isTrusted) play(); });
    const ora = div('lv-tempo');
    const lunga = div('lv-tempo');
    const traccia = div('lv-traccia');
    traccia.tabIndex = 0;
    traccia.setAttribute('role', 'slider');
    traccia.setAttribute('aria-label', 'Punto del video');
    const binario = div('lv-binario');
    const caricato = div('lv-caricato');
    const fatto = div('lv-fatto');
    const tratto = div('lv-tratto');
    const proposto = div('lv-tratto lv-proposto');
    const pomo = div('lv-pomo');
    const segni = { da: div('lv-segno lv-segno-da'), a: div('lv-segno lv-segno-a') };
    segni.da.dataset.tip = 'Inizio del pezzo';
    segni.a.dataset.tip = 'Fine del pezzo';
    const figurina = div('lv-figurina');
    figurina.hidden = true;
    const quadro = document.createElement('canvas');
    const minuto = div('lv-minuto');
    figurina.append(quadro, minuto);
    binario.append(caricato, tratto, proposto, fatto);
    traccia.append(binario, segni.da, segni.a, pomo, figurina);
    barra.append(avvia, ora, traccia, lunga);

    let pezzo = null;
    let trascino = null; // { cosa: 'punto'|'da'|'a', da }
    let sotto = null;

    const parte = (t) => { const d = durata(); return d > 0 ? Math.max(0, Math.min(1, t / d)) * 100 : 0; };
    const tempoSotto = (e) => {
      const r = traccia.getBoundingClientRect();
      return Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))) * durata();
    };

    const scrivi = (el, testo) => { if (el.textContent !== testo) el.textContent = testo; };
    const metti = (el, da, a) => {
      el.hidden = false;
      el.style.left = `${parte(da)}%`;
      el.style.width = `${Math.max(0.2, parte(a) - parte(da))}%`;
    };
    function aggiorna() {
      const d = durata();
      const t = trascino && trascino.cosa === 'punto' ? trascino.t : v.currentTime;
      scrivi(ora, L.tempo(t));
      scrivi(lunga, d > 0 ? L.tempo(d) : '-');
      fatto.style.width = `${parte(t)}%`;
      pomo.style.left = `${parte(t)}%`;
      let fin = 0;
      for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= t + 0.5) fin = Math.max(fin, v.buffered.end(i));
      caricato.style.width = `${parte(fin)}%`;
      const nome = v.paused ? 'play' : 'pause';
      if (avvia.dataset.icona !== nome) {
        avvia.dataset.icona = nome;
        avvia.innerHTML = Icone[nome](20);
        avvia.dataset.tip = `${v.paused ? 'Riproduci' : 'Pausa'} (Spazio)`;
        avvia.setAttribute('aria-label', v.paused ? 'Riproduci' : 'Pausa');
      }
      traccia.setAttribute('aria-valuemax', String(Math.round(d) || 0));
      traccia.setAttribute('aria-valuenow', String(Math.round(t) || 0));
      traccia.setAttribute('aria-valuetext', L.tempo(t));
    }
    function mostraPezzo(p) {
      pezzo = p;
      // Segnato solo l'inizio: un segno, e il pezzo ancora aperto.
      segni.da.hidden = !p;
      segni.a.hidden = !p || p.a == null;
      if (!p) { tratto.hidden = true; return; }
      segni.da.style.left = `${parte(p.da)}%`;
      if (p.a == null) { tratto.hidden = true; return; }
      segni.a.style.left = `${parte(p.a)}%`;
      metti(tratto, p.da, p.a);
    }
    function proponi(p) { if (p) metti(proposto, p.da, p.a); else proposto.hidden = true; }

    async function mostraFigurina(t, x) {
      sotto = t;
      const larga = traccia.clientWidth;
      minuto.textContent = L.tempo(t);
      figurina.hidden = false;
      const f = foto();
      const gia = f && f.pronta(t);
      const disegna = (tela) => {
        const c = comeSiVede(tela);
        quadro.hidden = false;
        quadro.width = c.width;
        quadro.height = c.height;
        quadro.getContext('2d').drawImage(c, 0, 0);
        posa();
      };
      // Al bordo la figurina si ferma: non esce dallo schermo.
      const posa = () => {
        const m = figurina.offsetWidth / 2;
        figurina.style.left = `${Math.max(m - 40, Math.min(larga - m + 40, x))}px`;
      };
      if (gia) disegna(gia);
      posa();
      if (gia || !f) return;
      try { const c = await f.figurina(t); if (c && sotto === t) disegna(c); } catch (_) {}
    }
    function nascondiFigurina() { sotto = null; figurina.hidden = true; quadro.hidden = true; }

    const x = (e) => e.clientX - traccia.getBoundingClientRect().left;
    traccia.addEventListener('pointerdown', (e) => {
      if (!e.isTrusted || e.button !== 0 || !(durata() > 0)) return;
      e.preventDefault();
      const cosa = e.target === segni.da ? 'da' : e.target === segni.a ? 'a' : 'punto';
      trascino = { cosa, da: v.currentTime, t: tempoSotto(e), prima: pezzo && { ...pezzo } };
      presa(true);
      traccia.setPointerCapture(e.pointerId);
      if (cosa === 'punto') vai(trascino.t, { trascina: true });
      aggiorna();
    });
    traccia.addEventListener('pointermove', (e) => {
      if (!(durata() > 0)) return;
      const t = tempoSotto(e);
      mostraFigurina(t, x(e));
      if (!trascino) return;
      trascino.t = t;
      if (trascino.cosa === 'punto') { vai(t, { trascina: true }); aggiorna(); return; }
      const p = { ...pezzo };
      if (trascino.cosa === 'da') p.da = Math.min(t, (p.a ?? durata()) - L.PEZZO_MIN_S); else p.a = Math.max(t, p.da + L.PEZZO_MIN_S);
      mostraPezzo(p);
      cambiaPezzo(p, { fine: false });
    });
    const rilascia = (e) => {
      if (!trascino) return;
      const x0 = trascino;
      trascino = null;
      presa(false);
      if (x0.cosa === 'punto') vai(x0.t, { da: x0.da });
      else cambiaPezzo(e.type === 'pointerup' ? pezzo : x0.prima, { fine: true, prima: x0.prima });
      aggiorna();
    };
    traccia.addEventListener('pointerup', rilascia);
    traccia.addEventListener('pointercancel', rilascia);
    traccia.addEventListener('pointerleave', () => { if (!trascino) nascondiFigurina(); });

    mostraPezzo(null);
    proponi(null);
    aggiorna();
    return { barra, traccia, aggiorna, mostraPezzo, proponi, tempoSotto, trascina: () => !!trascino };
  }

  global.SN_LETTORE_BARRA = { crea };
})(typeof globalThis !== 'undefined' ? globalThis : self);
