// I file di prova che leggono la sessione restano verdi anche lanciati da soli con `node --test` dentro una sessione
// vera, routine o locale: il lanciatore degli unit toglie l'identità (#949.1), chi corre un file a mano no (#1109.1).
// Rifarli tutti dura minuti: ogni proveDaSoleInSessione<N>.test.mjs ne corre una fetta, così si dividono fra macchine (#4475).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDENTITA_SESSIONE, fileArgs, flagsConAvanzamento, lanciaSorvegliato, testoFermo, testoFileChiusi } from '../../scripts/run-unit-tests.mjs';
import { cartellaTemporanea, togliCartella } from './percorsi.mjs';
import { TETTO_ATTESA_MS } from './attese.mjs';
import { chiaviDelRegistroUnit } from '../../scripts/build-alarm.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const UNIT = join(ROOT, 'tests', 'unit');
export const FETTE = 4;
// Quelli che lanciati da soli in una sessione erano rossi: se uno perde l'import del helper, la prova lo rivede rosso.
const NOTI = ['dispatch', 'domandaChiusura', 'esitoPerCommit', 'routineChannelRilascio', 'routineRole', 'routineTicket', 'sessionReport']
  .map((n) => `${n}.test.mjs`);
const IMPORTA = /^import '\.\.\/helpers\/senzaSessione\.mjs';$/m;
// Le prove che rifanno gli altri file non rifanno sé stesse.
const DI_QUI = /^proveDaSoleInSessione\d*\.test\.mjs$/;
let corse = 0;

/**
 * Decine di file sotto carico durano quanto vuole la macchina: il tetto conta il tempo in cui niente va avanti, come nel
 * lanciatore, non la durata della corsa (#1214). `fermo` è il rosso col nome del file e il tempo, o null.
 */
export async function daSoli(file, sessione, { casa, tetto = TETTO_ATTESA_MS }) {
  // Con NODE_TEST_CONTEXT il figlio si crederebbe una sotto-prova di questa e non correrebbe niente.
  const { NODE_TEST_CONTEXT: _figlio, ...ambiente } = process.env;
  const avanzamento = join(casa, `avanzamento-${++corse}.jsonl`);
  const r = await lanciaSorvegliato(['--test', ...flagsConAvanzamento(['--test-reporter=tap'], avanzamento), ...fileArgs(file, ROOT)], {
    env: { ...ambiente, ...sessione }, avanzamento, tetto, raccogli: true,
  });
  // Gli avvisi del lanciatore, tutti: un file fermo lo chiude da solo il tetto per file (#1231), la corsa ferma dice chi.
  const avvisi = [r.chiusi?.length && testoFileChiusi(r.chiusi, tetto), r.fermo && testoFermo(r.fermo, tetto)].filter(Boolean);
  return { ...r, fermo: avvisi.length ? avvisi.join('\n') : null };
}

export const nomiRossi = (tap) => [...new Set([...String(tap || '').matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1].trim()))];

/**
 * I rossi che solo la sessione accende. Un rosso che il file ha anche senza sessione lo tiene già la sua chiave
 * `unit:<file>`: contato anche qui, l'allarme lo dava per un guasto nuovo di questo file (#2174).
 */
export async function rossiDiSessione(file, sessione, { casa, radice = ROOT }) {
  const con = await daSoli(file, sessione, { casa });
  if (con.fermo || con.status === 0) return { fermo: con.fermo, soloInSessione: [], dettaglio: '' };
  const dettaglio = String(con.stderr || con.error || '').slice(-4000);
  const rossiCon = nomiRossi(con.stdout);
  // Un'uscita rossa senza un caso rosso non si attribuisce: resta rossa.
  if (!rossiCon.length) return { fermo: null, soloInSessione: [`uscita ${con.status} senza un caso rosso`], dettaglio };
  const chiavi = chiaviDelRegistroUnit(con.stdout, radice);
  const daRifare = chiavi.includes('unit') ? file : chiavi.map((k) => join(radice, k.slice('unit:'.length)));
  const senza = await daSoli(daRifare, {}, { casa });
  if (senza.fermo) return { fermo: senza.fermo, soloInSessione: [], dettaglio };
  const rossiSenza = new Set(nomiRossi(senza.stdout));
  return { fermo: null, soloInSessione: rossiCon.filter((n) => !rossiSenza.has(n)), dettaglio };
}

/** La prova su una fetta (da 1 a FETTE) dei file che leggono la sessione. */
export function provaLaFetta(n) {
  test(`lanciati da soli in una sessione con tutta la sua identità accesa, i file che la leggono sono verdi, parte ${n} di ${FETTE} (#1109.1)`, async () => {
    const importano = readdirSync(UNIT).filter((f) => f.endsWith('.test.mjs') && !DI_QUI.test(f) && IMPORTA.test(readFileSync(join(UNIT, f), 'utf8')));
    const file = [...new Set([...NOTI, ...importano])].filter((_, i) => i % FETTE === n - 1);
    assert.ok(file.length, 'la fetta ha dei file');
    const casa = cartellaTemporanea('filo-prove-da-sole-');
    try {
      // Un transcript con un consumo vero: è quello che finiva nei corpi confrontati e nelle cartelle di prova.
      const sid = 'sessione-che-lancia-le-prove';
      const transcript = join(casa, `${sid}.jsonl`);
      const uso = { input_tokens: 12, output_tokens: 34, cache_read_input_tokens: 5600, cache_creation_input_tokens: 78 };
      writeFileSync(transcript, `${JSON.stringify({ type: 'assistant', message: { id: 'msg_1', model: 'claude-opus-4-8', usage: uso } })}\n`, 'utf8');
      const sessione = {
        FILO_ROUTINE: '1', FILO_ROUTINE_ROLE: 'verifier', FILO_ROUTINE_TICKET: 'biglietto-della-sessione-vera',
        FILO_TRANSCRIPT: transcript, FILO_SESSION_ID: sid, CLAUDE_PID: String(process.pid), CLAUDE_CODE_WORKER_EPOCH: '1',
      };
      assert.deepEqual(Object.keys(sessione).sort(), [...IDENTITA_SESSIONE].sort(), 'ogni voce dell\'identità della sessione è accesa');
      const r = await rossiDiSessione(file.map((f) => join(UNIT, f)), sessione, { casa });
      assert.equal(r.fermo, null, r.fermo);
      assert.deepEqual(r.soloInSessione, [], r.soloInSessione.join('\n') || r.dettaglio);
    } finally {
      togliCartella(casa);
    }
  });
}
