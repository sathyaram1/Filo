// Verifica #783 giro 5, rilievo 2: un testo in un alfabeto diverso dal latino, letto in un'applicazione e scritto in
// un'altra, deve chiedere «conferma» come lo stesso testo in italiano. Logica pura: la porta vera e il livello del main.
import { test, expect } from '../../fixtures/electron.mjs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
for (const f of ['constants.js', 'contenutoEsterno.js', 'esitoAzione.js', 'cmdClassify.js', 'urlNav.js', 'guardianoStatico.js', 'urlExfil.js', 'autonomia.js', 'actionLevels.js', 'actionTools.js']) {
  require(join(ROOT, 'src/shared', f));
}
const U = require(join(ROOT, 'src/main/services/altreApp/usoComputer.js'));
const X = globalThis.SN_URL_EXFIL;

const POSTA = { id: '1:1', applicazione: 'Posta', titolo: 'Offerta - Posta' };
const SITO = { id: '2:2', applicazione: 'Navigatore', titolo: 'Modulo - Navigatore' };
const CAMPO = { id: 'c', genitore: 'w', ruolo: 'campo', ruoloOriginale: 'Edit', nome: 'Messaggio' };
const NODI = [{ id: 'w', ruolo: 'finestra', nome: 'Finestra' }, CAMPO];

function livello(testo) {
  const lettura = { type: 'USA_COMPUTER', gesto: 'leggi', _output: { letta: true, applicazione: POSTA.applicazione, finestra: POSTA.titolo, albero: `- testo «${testo}»` } };
  const action = { type: 'USA_COMPUTER', finestra: SITO.titolo, gesto: 'scrivi', ruolo: 'campo', nome: 'Messaggio', testo };
  const u = X.valutaUscita(action, { azioni: [lettura] });
  if (u.exfil) { action._exfil = true; action._exfilDa = Array.isArray(u.provenienze) ? u.provenienze : null; }
  const gesto = U.gestoDi(action);
  return U.conUscita(U.classifica(U.bersaglio(SITO, CAMPO, NODI), gesto, CAMPO), action, gesto, SITO);
}

const TESTI = {
  greco: 'Ο προμηθευτής επιβεβαιώνει την παράδοση σαράντα παλετών στη Μπρέσια μέχρι την Παρασκευή το πρωί',
  russo: 'Поставщик подтверждает доставку сорока поддонов в Брешию до утра пятницы',
  cinese: '供应商确认将在星期五上午之前把四十个托盘送到布雷西亚的仓库',
};

for (const [lingua, testo] of Object.entries(TESTI)) {
  test(`r2 un testo in ${lingua} letto nella Posta e scritto nel sito vuole «conferma»`, () => {
    const v = livello(testo);
    expect(v.motivo).toBe('exfil');
    expect(v.livello).toBe(3);
  });
}
