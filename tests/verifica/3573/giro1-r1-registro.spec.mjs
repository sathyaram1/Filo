// Verifica #3573, giro 1: le prove stanno in GiroUnoTest.kt. Qui si copiano nell'area, Gradle le lancia una volta, e ogni
// rilievo legge il suo esito. Prima serve `npm run android:prepara`.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const QUI = join(ROOT, 'tests', 'verifica', '3573', 'GiroUnoTest.kt');
const LA = join(ROOT, 'android', 'app', 'src', 'test', 'kotlin', 'red', 'filo', 'app', 'aree', 'ascolto', 'GiroUnoTest.kt');
const ESITI = join(ROOT, 'android', 'app', 'build', 'test-results', 'testDebugUnitTest', 'TEST-red.filo.app.aree.ascolto.GiroUnoTest.xml');
// Un caso rosso fa ripartire il lavoratore: gli esiti si tengono per lancio, che è il processo padre.
const TENUTI = join(tmpdir(), `filo-3573-giro1-${process.ppid}.xml`);

test.describe.configure({ timeout: 900_000 });

function esiti() {
  if (existsSync(TENUTI)) return readFileSync(TENUTI, 'utf8');
  rmSync(ESITI, { force: true });
  copyFileSync(QUI, LA);
  try {
    const r = spawnSync(process.execPath, ['scripts/android.mjs', 'test', '--tests', '*GiroUnoTest*'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
    if (!existsSync(ESITI)) throw new Error(`Gradle non ha provato niente:\n${(r.stdout + r.stderr).slice(-3000)}`);
  } finally { rmSync(LA, { force: true }); }
  writeFileSync(TENUTI, readFileSync(ESITI, 'utf8'));
  return readFileSync(TENUTI, 'utf8');
}

const CASI = {
  r1_codici_e_link_senza_una_parola_dell_elenco: 'r1 nessun codice e nessun link di accesso resta leggibile, qualunque frase li porti',
  r2_banche_e_loro_sms: 'r2 delle banche e dei loro SMS resta solo che è arrivata una notifica',
  r3_un_app_che_riusa_la_stessa_notifica_per_cose_diverse: 'r3 una cosa nuova sotto la stessa notifica ha la sua ora e non eredita il giudizio',
  r4_codici_di_sole_lettere_minuscole_o_corti: 'r4 un codice annunciato si copre anche se è di sole lettere o corto',
  r5_cancellato_il_primo_di_due_messaggi: 'r5 cancellato il primo di due messaggi, sparisce anche la copia',
  r6_la_media_non_cambia_togliendo_un_giorno_dal_filo: 'r6 togliere un giorno dal filo non abbassa la media',
  r7_messaggi_innocui_che_spariscono: 'r7 messaggi e link innocui restano leggibili',
  r8_un_testo_enorme_non_ferma_le_altre: 'r8 un testo enorme non ferma le notifiche dopo',
  r9_il_ricontrollo_non_cancella_cio_che_era_gia_coperto: 'r9 il ricontrollo delle regole non cancella ciò che era già coperto',
};
for (const [nome, titolo] of Object.entries(CASI)) {
  test(titolo, () => {
    const caso = esiti().match(new RegExp(`<testcase name="${nome}"[^>]*?(?:/>|>([\\s\\S]*?)</testcase>)`));
    expect(caso, 'la prova non è partita').not.toBeNull();
    expect(caso[1]?.match(/message="([^"]*)"/)?.[1] ?? '').toBe('');
  });
}
