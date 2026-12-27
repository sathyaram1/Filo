// Verifica #3573, giro 2: le prove stanno in GiroDueTest.kt. Qui si copiano nell'area, Gradle le lancia una volta, e ogni
// rilievo legge il suo esito. Prima serve `npm run android:prepara`.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const QUI = join(ROOT, 'tests', 'verifica', '3573', 'GiroDueTest.kt');
const LA = join(ROOT, 'android', 'app', 'src', 'test', 'kotlin', 'red', 'filo', 'app', 'aree', 'ascolto', 'GiroDueTest.kt');
const ESITI = join(ROOT, 'android', 'app', 'build', 'test-results', 'testDebugUnitTest', 'TEST-red.filo.app.aree.ascolto.GiroDueTest.xml');
// Un caso rosso fa ripartire il lavoratore: gli esiti si tengono per lancio, che è il processo padre.
const TENUTI = join(tmpdir(), `filo-3573-giro2-${process.ppid}.xml`);

test.describe.configure({ timeout: 900_000 });

function esiti() {
  if (existsSync(TENUTI)) return readFileSync(TENUTI, 'utf8');
  rmSync(ESITI, { force: true });
  copyFileSync(QUI, LA);
  try {
    const r = spawnSync(process.execPath, ['scripts/android.mjs', 'test', '--tests', '*GiroDueTest*'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
    if (!existsSync(ESITI)) throw new Error(`Gradle non ha provato niente:\n${(r.stdout + r.stderr).slice(-3000)}`);
  } finally { rmSync(LA, { force: true }); }
  writeFileSync(TENUTI, readFileSync(ESITI, 'utf8'));
  return readFileSync(TENUTI, 'utf8');
}

const CASI = {
  r1_sms_e_app_di_banche_e_salute: 'r1 di SMS e app di banche e salute resta solo che è arrivata una notifica',
  r2_la_password_accanto_a_un_altra_cosa_coperta: 'r2 una password si copre anche se accanto è già coperto altro',
  r3_il_segreto_chiesto_dall_utente_nella_stessa_chat: 'r3 la risposta a «qual è la password?» si copre',
  r4_un_codice_coperto_non_torna_leggibile: 'r4 un codice già coperto non torna leggibile',
  r5_codici_password_e_link_in_altre_frasi: 'r5 codici, password e link si coprono anche in queste frasi',
  r6_il_nome_di_una_chat_non_e_un_codice: 'r6 il nome di una chat resta leggibile',
  r7_telefoni_totali_e_anni_restano_leggibili: 'r7 telefoni, totali e anni restano leggibili',
  r8_due_messaggi_nello_stesso_secondo: 'r8 un messaggio uscito per fare posto non sparisce',
};
for (const [nome, titolo] of Object.entries(CASI)) {
  test(titolo, () => {
    const caso = esiti().match(new RegExp(`<testcase name="${nome}"[^>]*?(?:/>|>([\\s\\S]*?)</testcase>)`));
    expect(caso, 'la prova non è partita').not.toBeNull();
    expect(caso[1]?.match(/message="([^"]*)"/)?.[1] ?? '').toBe('');
  });
}
