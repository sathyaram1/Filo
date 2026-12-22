// Il contagocce su uno schermo (#2651.1): la foto ferma che manda il main, una lente che ingrandisce i pixel sotto il
// puntatore e il codice del colore. Un clic o Invio lo prendono, le frecce spostano di un pixel (Maiusc: dieci), Esc e
// il tasto destro rinunciano. Con più schermi ognuno ha la sua finestra: la lente sta solo dove c'è il puntatore.
(() => {
  const api = window.filoContagocce;
  const LATO = 11, CELLA = 11;
  const $ = (id) => document.getElementById(id);
  const foto = $('foto'), lente = $('lente'), vetro = $('vetro'), codice = $('codice');
  const ctx = foto.getContext('2d', { willReadFrequently: true });
  const vctx = vetro.getContext('2d');
  vetro.width = vetro.height = LATO * CELLA;
  let pixel = null;
  let px = 0, py = 0, hex = '';
  let finito = false;

  const esa = (n) => n.toString(16).padStart(2, '0');
  const sx = () => foto.width / Math.max(1, window.innerWidth);
  const sy = () => foto.height / Math.max(1, window.innerHeight);

  function ridisegna() {
    if (!pixel) return;
    px = Math.min(foto.width - 1, Math.max(0, px));
    py = Math.min(foto.height - 1, Math.max(0, py));
    const i = (py * foto.width + px) * 4;
    hex = ('#' + esa(pixel[i]) + esa(pixel[i + 1]) + esa(pixel[i + 2])).toUpperCase();
    const meta = (LATO - 1) / 2;
    vctx.imageSmoothingEnabled = false;
    vctx.fillStyle = '#000';
    vctx.fillRect(0, 0, vetro.width, vetro.height);
    vctx.drawImage(foto, px - meta, py - meta, LATO, LATO, 0, 0, LATO * CELLA, LATO * CELLA);
    vctx.lineWidth = 2; vctx.strokeStyle = '#000';
    vctx.strokeRect(meta * CELLA - 1, meta * CELLA - 1, CELLA + 2, CELLA + 2);
    vctx.lineWidth = 1; vctx.strokeStyle = '#fff';
    vctx.strokeRect(meta * CELLA + 0.5, meta * CELLA + 0.5, CELLA - 1, CELLA - 1);
    codice.textContent = hex;
    lente.hidden = false;
    // In basso a destra del punto; dove non ci sta, dall'altra parte.
    const x = px / sx(), y = py / sy(), w = lente.offsetWidth || LATO * CELLA, h = lente.offsetHeight || LATO * CELLA + 30;
    const left = x + 20 + w > window.innerWidth ? x - 20 - w : x + 20;
    const top = y + 20 + h > window.innerHeight ? y - 20 - h : y + 20;
    lente.style.transform = `translate(${Math.max(0, left)}px, ${Math.max(0, top)}px)`;
  }

  function punta(e) {
    px = Math.floor(e.clientX * sx());
    py = Math.floor(e.clientY * sy());
    ridisegna();
  }

  function prendi() {
    if (finito || !pixel || lente.hidden) return;
    finito = true;
    api.scelto(hex);
  }
  function rinuncia() {
    if (finito) return;
    finito = true;
    api.rinuncia();
  }

  api.suFoto(({ larghezza, altezza, pixel: bgra, inizio }) => {
    foto.width = larghezza;
    foto.height = altezza;
    // Il main manda i pixel come li tiene Chromium, blu prima del rosso.
    const img = new ImageData(larghezza, altezza);
    const d = img.data;
    for (let i = 0; i + 3 < bgra.length && i + 3 < d.length; i += 4) {
      d[i] = bgra[i + 2]; d[i + 1] = bgra[i + 1]; d[i + 2] = bgra[i]; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    pixel = d;
    if (inizio) {
      px = Math.floor(inizio.x * sx());
      py = Math.floor(inizio.y * sy());
      ridisegna();
    }
    requestAnimationFrame(() => requestAnimationFrame(() => api.pronta()));
  });

  // Si chiude al rilascio, non alla pressione: il rilascio arriverebbe alla finestra che resta sotto, magari un campo che
  // invia con Invio.
  let premuto = false;
  let destro = false;
  let tasto = '';
  window.addEventListener('pointermove', punta);
  document.documentElement.addEventListener('mouseleave', () => { lente.hidden = true; });
  window.addEventListener('mousedown', (e) => {
    e.preventDefault();
    if (e.button === 2) destro = true;
    if (e.button !== 0) return;
    premuto = true;
    punta(e);
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 2 && destro) { rinuncia(); return; }
    if (e.button !== 0 || !premuto) return;
    punta(e);
    prendi();
  });
  // Su Windows il menu arriva dopo il rilascio, e dalla tastiera senza mouse: lì si rinuncia subito.
  window.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!destro) rinuncia(); });
  const FRECCE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  window.addEventListener('keyup', (e) => {
    if (e.key !== tasto) return;
    e.preventDefault();
    if (tasto === 'Escape') rinuncia(); else prendi();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); tasto = e.key; return; }
    const f = FRECCE[e.key];
    if (!f || lente.hidden) return;
    e.preventDefault();
    const passo = e.shiftKey ? 10 : 1;
    px += f[0] * passo;
    py += f[1] * passo;
    ridisegna();
  });
})();
