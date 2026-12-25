// Un turno dell'intervista rimasto a metà riparte da solo, ma con due schede nuove ripartirebbe due volte: chi arriva
// primo prende la ripresa. In memoria: se il processo muore, muore con lui.

'use strict';

const ONB_RESUME_CLAIM_MS = 120000;
let onbResumeClaimedAt = 0;
// Un turno dell'intervista già in volo tiene la ripresa anche se nessuna scheda l'ha prenotata: una scheda nuova
// aperta mentre Filo risponde rimandava lo stesso messaggio, e la risposta arrivava due volte (#1219).
let onbTurniInVolo = 0;
function claimOnboardingResume() {
  if (onbTurniInVolo > 0) return false;
  const now = Date.now();
  if (onbResumeClaimedAt && now - onbResumeClaimedAt < ONB_RESUME_CLAIM_MS) return false;
  onbResumeClaimedAt = now;
  return true;
}
function releaseOnboardingResume() { onbResumeClaimedAt = 0; }
function turnoInVolo(n) { onbTurniInVolo += n; }

module.exports = { claimOnboardingResume, releaseOnboardingResume, turnoInVolo };
