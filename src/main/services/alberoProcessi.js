// Ferma un processo lanciato da Filo insieme ai suoi figli: la regola sta qui sola, per salvataggio video, comandi e
// terminale. Su Windows `kill()` lascia vivi i figli (ffmpeg, npm…), quindi taskkill /T; se non parte o non riesce si
// ferma almeno il processo, e un suo 'error' senza ascoltatore sarebbe un'eccezione nel main (#2922).

'use strict';

const { spawn, spawnSync } = require('node:child_process');
const { programmaIntero } = require('./programmaIntero');

// `subito`: Filo sta uscendo e chi chiama aspetta il comando. `gruppo`: il processo è stato lanciato staccato, e fuori
// da Windows si ferma tutto il suo gruppo.
function fermaAlbero(figlio, { subito = false, gruppo = false, segnale = 'SIGTERM' } = {}) {
  if (!figlio || figlio.exitCode !== null || figlio.signalCode) return;
  const ripiego = () => { try { figlio.kill(segnale); } catch (_) {} };
  if (process.platform === 'win32') {
    const taskkill = programmaIntero('taskkill.exe');
    if (!figlio.pid || !taskkill) { ripiego(); return; }
    const a = ['/pid', String(figlio.pid), '/T', '/F'];
    try {
      if (subito) {
        const r = spawnSync(taskkill, a, { windowsHide: true, stdio: 'ignore' });
        if (r.error || r.status !== 0) ripiego();
      } else {
        const t = spawn(taskkill, a, { windowsHide: true, stdio: 'ignore' });
        t.on('error', ripiego);
        t.on('exit', (codice) => { if (codice) ripiego(); });
      }
    } catch (_) { ripiego(); }
  } else if (gruppo && figlio.pid) {
    try { process.kill(-figlio.pid, segnale); } catch (_) { ripiego(); }
  } else {
    ripiego();
  }
}

module.exports = { fermaAlbero };
