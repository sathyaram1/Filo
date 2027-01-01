// L'avviso al centro dello schermo (#4306): disegna quello che manda il main e dice quando è finito. I nomi di reti,
// dispositivi e file li sceglie qualcun altro: si scrivono come testo, mai come markup. Manda anche la batteria, che
// Chromium dice a ogni cambio senza processi.
(() => {
  const api = window.filoAvviso;
  const av = document.getElementById('avviso');
  const $ = (s) => av.querySelector(s);

  const NO = '<path class="sbarra" pathLength="1" d="M4 4 20 20"/>';
  const ARCHI = '<path d="M12 19.25h.01"/><path class="a1" d="M8.75 15.75a4.75 4.75 0 0 1 6.5 0"/><path class="a2" d="M5.5 12.5a9.5 9.5 0 0 1 13 0"/><path class="a3" d="M2.5 9a14 14 0 0 1 19 0"/>';
  const SCARICATO = '<path class="freccia" d="M12 3v11.5M7.2 10l4.8 4.8L16.8 10"/><path class="vassoio" d="M4 17v2.2A1.8 1.8 0 0 0 5.8 21h12.4a1.8 1.8 0 0 0 1.8-1.8V17"/>';

  // Il disegno della libreria senza la sua cornice: qui entra in un gruppo che si muove.
  function diLibreria(nome) {
    const I = window.SN_ICONS || {};
    const fn = Object.prototype.hasOwnProperty.call(I, nome) ? I[nome] : I.dispAltro;
    if (typeof fn !== 'function') return '';
    const t = document.createElement('template');
    t.innerHTML = fn(24);
    const svg = t.content.querySelector('svg');
    return svg ? svg.innerHTML : '';
  }
  const dispositivo = (icona) => diLibreria(`disp${String(icona || 'altro').replace(/^./, (c) => c.toUpperCase())}`);

  function disegnoDi(v) {
    switch (v.tipo) {
      case 'caduta': return `<g class="male">${ARCHI}${NO}</g>`;
      case 'tornata': return `<g class="sale">${ARCHI}</g>`;
      case 'cambiata': return `<g class="${v.poi ? 'scambio' : 'sale'}">${ARCHI}</g>`;
      case 'collegato': return `<g class="arriva">${dispositivo(v.icona)}</g>`;
      case 'staccato': return dispositivo(v.icona) + NO;
      case 'radio': return diLibreria('bluetooth') + NO;
      case 'download': return SCARICATO;
      default: return dispositivo(v.icona);
    }
  }

  function disegnaBatteria(v) {
    av.dataset.cosa = 'batteria';
    $('.livello').setAttribute('width', String(Math.max(5, 1.76 * v.livello)));
    $('.fulmine').style.display = v.conFulmine ? '' : 'none';
    $('.batteria text').setAttribute('x', v.conFulmine ? '120' : '98');
    $('.n').textContent = String(v.livello);
  }
  function disegnaNotizia(v) {
    av.dataset.cosa = 'notizia';
    const n = $('.notizia');
    n.classList.toggle('sola', !v.testo);
    $('.notizia u').style.width = `${v.carica || 0}%`;
    $('.icona').innerHTML = `<svg viewBox="0 0 24 24">${disegnoDi(v)}</svg>`;
    $('.notizia b').replaceChildren(...[v.testo, v.poi].filter(Boolean).map((t, i) => {
      const s = document.createElement('span');
      s.textContent = t;
      if (v.poi) s.className = i ? 'viene' : 'via';
      return s;
    }));
    $('.notizia i').textContent = v.nota || '';
  }

  let anim = null;
  function mostra(v) {
    // Parte dall'opacità in cui trova quello di prima: la stessa notizia ripetuta non sfarfalla.
    const da = Number(getComputedStyle(av).opacity) || 0;
    av.dataset.tono = v.tono || '';
    av.style.setProperty('--sn-motion', v.fermo === true || matchMedia('(prefers-reduced-motion: reduce)').matches ? '0' : '1');
    av.style.setProperty('--s', String(v.grandezza));
    if (v.batteria) disegnaBatteria(v); else disegnaNotizia(v);
    av.querySelectorAll('.corpo').forEach((c) => { c.style.opacity = String(v.corpo); });
    const tot = Math.max(1, v.comparsaMs + v.restaMs + v.svanisceMs);
    if (anim) { anim.onfinish = null; anim.cancel(); }
    anim = av.animate([
      { opacity: da }, { opacity: v.pieno, offset: v.comparsaMs / tot },
      { opacity: v.pieno, offset: (v.comparsaMs + v.restaMs) / tot, easing: 'ease-in-out' }, { opacity: 0 },
    ], { duration: tot });
    anim.onfinish = () => { anim = null; api.finito(v.id); };
    if (v.suona > 0) suona(v.suona);
  }

  let audio = null;
  // Un colpo solo di campanello, mai una suoneria. `forte`: il volume scelto, 1 è quello approvato.
  function suona(forte) {
    try {
      audio = audio || new AudioContext();
      if (audio.state === 'suspended') audio.resume();
      const t = audio.currentTime + 0.02;
      for (const [f, v, d] of [[392, 0.16, 1.1], [784, 0.05, 0.6], [1176, 0.02, 0.3]]) {
        const o = audio.createOscillator();
        const g = audio.createGain();
        o.frequency.value = f;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(v * forte, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g).connect(audio.destination);
        o.start(t);
        o.stop(t + d);
      }
      // Acceso, il motore audio terrebbe sveglia la scheda: si spegne finita la nota.
      setTimeout(() => { try { audio.suspend(); } catch (_) {} }, 1500);
    } catch (_) {}
  }

  api.suMostra(mostra);
  try {
    navigator.getBattery().then((b) => {
      const di = () => api.batteria({ livello: b.level * 100, collegata: b.charging });
      b.addEventListener('levelchange', di);
      b.addEventListener('chargingchange', di);
      di();
    }).catch(() => {});
  } catch (_) {}
  try { navigator.mediaDevices.addEventListener('devicechange', () => api.dispositivi()); } catch (_) {}
})();
