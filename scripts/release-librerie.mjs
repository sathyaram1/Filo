// Il controllo giornaliero delle librerie di altri (.github/workflows/librerie.yml, #4394), senza modelli.
// Uso: elenco | prepara <nome> <tipo> [versioni corrette] [--scrivi] | prova | chiudi | guasto. Lo stato di una libreria
// passa da un comando all'altro in $STATO. `--scrivi` applica l'aggiornamento a questa cartella: serve a chi ne ripara uno
// rosso, che riceve le versioni corrette dal lavoro perché dalle sessioni delle routine gli avvisi di GitHub non si leggono.

import { execFileSync } from './lib/lanci-nascosti.cjs';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commitSuRamo, chiedi, github } from './lib/commitGithub.mjs';
import { elenco, L, leggi, prepara, semverDiNpm } from './lib/librerie.mjs';
import { avvisiAndroid } from './lib/librerieAndroid.mjs';
import { allarmi, giudizioCorsa } from './lib/librerieAllarmi.mjs';
import { parolaDellaCostruzione, spedisciAllarme } from './build-alarm.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = process.env.FILO_ROUTINE_API || 'https://europe-west1-filo-8b9cb.cloudfunctions.net';
const PROVE = 'importanti.yml';
const ATTESA_PROVE_MS = 3 * 3600_000;
const repo = process.env.GITHUB_REPOSITORY || 'sathyaram1/Filo';
const gh = github({ token: process.env.GH_TOKEN, repo });
const pausa = (ms) => new Promise((r) => { setTimeout(r, ms); });

const testo = (f) => readFileSync(join(ROOT, f), 'utf8');
const json = (f) => JSON.parse(testo(f));
const stato = () => JSON.parse(readFileSync(process.env.STATO, 'utf8'));
const salva = (s) => writeFileSync(process.env.STATO, JSON.stringify(s));
const esce = (k, v) => { if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`); };
const contesto = () => ({ pkg: json('package.json'), lock: json('package-lock.json'), ferme: json('scripts/librerie-ferme.json'), adesso: Date.now(), semver: semverDiNpm() });

const comandi = {
  async elenco() {
    const { voci, setteZip } = await elenco(contesto());
    for (const v of voci) console.log(`${v.tipo.padEnd(10)} ${v.nome}${v.nome === L.SETTE_ZIP ? ` ${setteZip}` : ''}`);
    esce('voci', JSON.stringify(voci));
    esce('sette_zip', setteZip);
  },

  // Il commit nasce sul main di questo checkout, con due file soli, in un ramo a parte.
  async prepara(nome, tipo, ...altro) {
    const scrivi = altro.includes('--scrivi');
    const corrette = altro.find((x) => x !== '--scrivi')?.split(',');
    const c = contesto();
    const r = tipo === 'android'
      ? { esito: 'niente', nome, fuori: await avvisiAndroid(testo('android/gradle/verification-metadata.xml'), leggi, Object.keys(c.ferme.avvisiAccettati)) }
      : await prepara({ nome, tipo, corrette, costruita: process.env.SETTE_ZIP_CHIESTA ? !!process.env.SETTE_ZIP_URL : undefined }, { ...c, urlSetteZip: process.env.SETTE_ZIP_URL || '' });
    const { pkg, lock, ...esito } = r;
    console.log(JSON.stringify(esito, null, 1));
    const file = pkg && { 'package.json': `${JSON.stringify(pkg, null, 2)}\n`, 'package-lock.json': `${JSON.stringify(lock, null, 2)}\n` };
    if (scrivi) { for (const [f, t] of Object.entries(file || {})) writeFileSync(join(ROOT, f), t); return; }
    const main = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
    const ramo = `librerie/${nome.replace(/^@/, '').replace(/[^a-zA-Z0-9._-]/g, '-')}`;
    let sha = '';
    if (esito.esito === 'pronta') {
      sha = await commitSuRamo(gh, {
        ramo, genitore: main, file: Object.fromEntries(Object.entries(file).map(([f, t]) => [f, Buffer.from(t)])),
        messaggio: `librerie: ${nome === 'indirette' ? `${esito.cambiate} indirette` : `${nome} ${esito.versione}`}`,
      });
    }
    salva({ ...esito, tipo, main, ramo, sha });
    esce('esito', esito.esito);
  },

  // Le prove girano in un'altra corsa, su un ramo, dove non c'è nessun segreto: qui si aspetta solo il verdetto.
  async prova() {
    const s = stato();
    await gh('POST', `/actions/workflows/${PROVE}/dispatches`, { ref: s.ramo });
    const fine = Date.now() + ATTESA_PROVE_MS;
    while (Date.now() < fine) {
      await pausa(30_000);
      const corsa = (await gh('GET', `/actions/workflows/${PROVE}/runs?head_sha=${s.sha}&per_page=1`))?.workflow_runs?.[0];
      if (corsa?.status !== 'completed') continue;
      const lavori = (await gh('GET', `/actions/runs/${corsa.id}/jobs?per_page=50`))?.jobs || [];
      const main = (await gh('GET', `/actions/workflows/${PROVE}/runs?branch=main&status=completed&per_page=10`))?.workflow_runs || [];
      s.corsa = { url: corsa.html_url, ...giudizioCorsa(corsa.conclusion, lavori, main.map((x) => x.conclusion)) };
      salva(s);
      console.log(`${corsa.conclusion}: ${corsa.html_url}`);
      return;
    }
    throw new Error('le prove non sono finite in tre ore');
  },

  // L'unico passo con la parola della costruzione: chiede la fusione al server, o apre il lavoro.
  async chiudi() {
    const s = stato();
    try {
      const daAprire = [...(s.fuori || [])];
      if (s.esito === 'pronta' && s.corsa?.esito === 'verde') {
        const r = await chiediFusione(s);
        console.log(r.ok ? `fusa: ${r.mergeSha || ''}` : `non fusa: ${r.reason} ${r.detail || ''}`);
        if (!r.ok && !r.riprova) daAprire.push({ ...s, esito: 'rifiutata', dettaglio: String(r.reason) });
      } else if (s.esito === 'pronta' && s.corsa?.esito === 'incerta') {
        console.log('::warning::prove senza un verdetto sulla libreria (annullate, o rosse anche su main): si riprova domani.');
      } else if (s.esito === 'attesa') {
        console.log(`::notice::${s.nome}: ${s.dettaglio}. Entra da sola, non si apre un lavoro.`);
      } else if (s.esito !== 'niente') daAprire.push(s.esito === 'pronta' ? { ...s, esito: 'rossa' } : s);
      for (const x of daAprire) {
        const a = allarmi(x);
        // Una chiave per libreria: finché il suo lavoro è aperto, i giri dei giorni dopo non ne aprono un altro.
        if (!(await spedisciAllarme(a.titolo, a.testo, [a.chiave], { commit: s.main }))) process.exitCode = 1;
      }
    } finally {
      if (s.sha) await gh('DELETE', `/git/refs/heads/${s.ramo}`).catch((e) => console.log(`::warning::${e.message}`));
    }
  },

  // Il controllo che si rompe in silenzio lascerebbe Filo senza nessuno che guarda gli avvisi.
  async guasto() {
    const a = allarmi({ esito: 'guasto', corsa: { url: process.env.ESECUZIONE } });
    if (!(await spedisciAllarme(a.titolo, a.testo, [a.chiave]))) process.exitCode = 1;
  },
};

// Motivi che domani passano da soli: main si è mosso sulle stesse librerie, o GitHub non ha risposto al server.
const RIPROVA = /^(main_cambiato|main_in_movimento|main_moved|conflict|corsa_assente|rate_limited|github_(unreachable|limite|rimandata|5\d\d))$/;
// Il server non è riuscito a giudicare: ripetuto in silenzio ogni giorno, nessun aggiornamento entrerebbe più.
const GUASTO = /^(server_error|bad_passphrase|registro_muto|github_\w+)$/;

async function chiediFusione({ ramo, sha }) {
  const r = await chiedi(`${SERVER}/librerieFondi`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(320_000),
    body: JSON.stringify({ passphrase: parolaDellaCostruzione(), ramo, sha }),
  }, { tentativi: 2 });
  const esito = await r.json().catch(() => ({}));
  if (esito.ok === true) return esito;
  const riprova = RIPROVA.test(esito.reason);
  if (!esito.reason || (!riprova && GUASTO.test(esito.reason))) throw new Error(`il server non ha giudicato la fusione: ${r.status} ${esito.reason || ''} ${esito.detail || ''}`);
  return { ...esito, riprova };
}

const [comando, nome, tipo, opzione] = process.argv.slice(2);
if (!comandi[comando]) { console.error(`Comandi: ${Object.keys(comandi).join(', ')}`); process.exit(2); }
await comandi[comando](nome, tipo, opzione === '--scrivi');
