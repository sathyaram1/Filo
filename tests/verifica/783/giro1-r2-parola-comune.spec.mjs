// Verifica #783, giro 1, rilievo 2: una parola comune lunga che compare negli appunti o nel diario dell'utente basta a far
// chiedere «conferma» a una scrittura qualsiasi in un'altra applicazione. Senza Electron: la porta vera e il livello del main.
import { test, expect } from '../../fixtures/electron.mjs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
for (const f of ['constants.js', 'contenutoEsterno.js', 'esitoAzione.js', 'cmdClassify.js', 'urlNav.js', 'guardianoStatico.js', 'urlExfil.js', 'autonomia.js', 'actionLevels.js', 'actionTools.js']) {
  require(join(ROOT, 'src/shared', f));
}
const U = require(join(ROOT, 'src/main/services/altreApp/usoComputer.js'));
const X = globalThis.SN_URL_EXFIL;

const WORD = { id: '2:2', applicazione: 'Word', titolo: 'Lettera.docx - Word' };
const CAMPO = { id: 'c', genitore: 'w', ruolo: 'documento', ruoloOriginale: 'Document', nome: 'Documento' };
const NODI = [{ id: 'w', ruolo: 'finestra', nome: 'Finestra' }, CAMPO];
// Come la porta riceve quello che Filo sa dell'utente: profilo, diario, appunti dell'Editor, tutti insieme.
const MEMORIA = 'Profilo: vive a Torino, lavora in uno studio di architettura.\nAppunti: domani appuntamento dal dentista; chiamare il commercialista per la documentazione.';

function livello(testo) {
  const action = { type: 'USA_COMPUTER', finestra: WORD.titolo, gesto: 'scrivi', ruolo: 'documento', nome: 'Documento', testo };
  const u = X.valutaUscita(action, { memoria: MEMORIA, azioni: [] });
  if (u.blocca) return { livello: 'bloccato' };
  if (u.exfil) { action._exfil = true; action._exfilDa = Array.isArray(u.provenienze) ? u.provenienze : null; }
  const gesto = U.gestoDi(action);
  const base = U.classifica(U.bersaglio(WORD, CAMPO, NODI), gesto, CAMPO);
  return { ...U.conUscita(base, action, gesto, WORD), base: base.livello };
}

for (const testo of [
  'Gentile cliente, confermo l\'appuntamento di giovedì alle dieci.',
  'Allego la documentazione richiesta.',
  'Ho parlato con il commercialista ieri.',
]) {
  test(`r2 «${testo}», nessun dato dell'utente: il livello del documento, non «conferma»`, () => {
    const v = livello(testo);
    expect(v.motivo, `da: ${JSON.stringify(v.da || null)}`).not.toBe('exfil');
    expect(v.livello).toBe(v.base);
  });
}
