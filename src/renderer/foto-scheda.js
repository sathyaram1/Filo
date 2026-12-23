// L'anteprima di una scheda che si sta ricaricando, disegnata sotto la sua vista finché la pagina non compare.
// Decide il main (src/main/tabs/fotoAlRitorno.js); qui solo l'immagine, dietro a tutto ciò che la shell apre.
(() => {
  'use strict';
  let quadro = null;
  window.filoShell?.onFotoScheda?.(async (dati) => {
    quadro?.remove();
    quadro = null;
    if (!dati) return;
    const { x, y, width, height } = dati.area;
    const q = quadro = new Image();
    q.id = 'foto-scheda';
    q.alt = '';
    q.src = dati.src;
    Object.assign(q.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
    await q.decode().catch(() => {});
    // Nel frattempo la pagina può essere arrivata, o la scheda cambiata.
    if (quadro === q) document.body.prepend(q);
  });
})();
