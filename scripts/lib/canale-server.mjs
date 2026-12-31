// Il canale nei lavori server (SPEC-DOMANDE.md §7, mappa #1159 §1.5): il token per filo-security, git verso quel repo
// e la registrazione del ramo. Uno dei pezzi che scripts/routine-channel.mjs riesporta (#2495).

import { resolve, join } from 'node:path';
import { existsSync } from 'node:fs';
import { execFileSync, spawnSync } from './lanci-nascosti.cjs';
import { campiDellAttesa, testoDelLimite } from './motivi-del-server.mjs';
import {
  URL_SERVER, ambienteGitServer, ambienteViaProxy, chiHaRespinto, originDelServer, pianoGitServer, senzaToken, stradaGitServer,
  urlSenzaSegreti,
} from './git-server.mjs';
import { commitDelRamo } from './biglietto-locale.mjs';
import { accoda, chiSpinge, inviaSpinte, perAutore, rigaSpinte, spintaDi } from './spinte.mjs';
import { installaTraccia } from './copie-di-dati.mjs';
import { ROOT, callOltreIlLimite } from './canale-chiamate.mjs';
import { spedisciAppPrimaDelServer } from './canale-spedizione.mjs';

/** Il token di filo-lavori per il biglietto (routineGitToken). → { outcome:'ok', token, scadeIl } | { outcome, reason } */
export async function gitToken(t, opts) {
  const { status, body } = await callOltreIlLimite('routineGitToken', { ticket: t, repo: 'server' }, opts);
  if (status === 200 && body && body.ok && body.token) return { outcome: 'ok', token: String(body.token), scadeIl: Number(body.scadeIl) || 0 };
  if (status === 404 && !(body && body.reason)) return { outcome: 'fault', reason: 'routineGitToken non è ancora pubblicata sul server' };
  return Object.assign({
    outcome: status >= 500 || status === 0 ? 'fault' : 'refused',
    reason: String((body && body.reason) || `http_${status}`),
    detail: String((body && body.detail) || ''),
  }, body && body.rimedio ? { rimedio: String(body.rimedio).slice(0, 400) } : {}, campiDellAttesa(body));
}

/** Il ramo spinto su filo-security entra nel registro (routineRamoServer). → { outcome, sha?, ramoFidato?, reason? } */
export async function ramoServer(t, ramo, sha, opts, commits) {
  const corpo = Object.assign({ ticket: t, ramo: String(ramo || ''), sha: String(sha || '') }, Array.isArray(commits) ? { commits } : {});
  const { status, body } = await callOltreIlLimite('routineRamoServer', corpo, opts);
  if (status === 200 && body && body.ok) return { outcome: 'ok', sha: String(body.sha || ''), ramoFidato: body.ramoFidato === true, fiducia: body.fiducia, motivo: String(body.motivo || '') };
  if (status === 404 && !(body && body.reason)) return { outcome: 'fault', reason: 'routineRamoServer non è ancora pubblicata sul server' };
  return {
    outcome: status >= 500 || status === 0 ? 'fault' : 'refused',
    reason: String((body && body.reason) || `http_${status}`),
    detail: String((body && body.detail) || ''),
    ...campiDellAttesa(body),
  };
}

/**
 * `git-server <azione> <cartella> [<ramo>]`: un git verso filo-security solo dopo il sì del server al biglietto. In
 * locale il token di quel sì va a quella sola chiamata; in cloud no, autentica il proxy della sessione (#1761).
 * Una spinta parte solo dopo il ramo dell'app su origin (spedisciAppPrimaDelServer, #1914).
 * Una spinta riuscita scrive anche la voce del registro.
 * → exit: 0 fatto, 1 uso o git fallito, 3 guasto, 4 token rifiutato. `lancia`, `token`, `app`, `registra` ed `eco` per
 * le prove.
 */
export async function eseguiGitServer({
  azione, cartella, ramo, biglietto, root = ROOT, env = process.env, strada = stradaGitServer(env),
  lancia = (argv, o) => spawnSync('git', argv, o), token = gitToken, registra = ramoServer, scrivi = (r) => console.error(r),
  app = (dove, b) => spedisciAppPrimaDelServer(dove, b, { env }),
  eco = (dove, testo) => (dove === 'out' ? process.stdout : process.stderr).write(testo), spinte = dichiaraSpintaServer,
} = {}) {
  const clonato = Boolean(String(cartella || '').trim()) && existsSync(join(resolve(String(cartella)), '.git'));
  const piano = pianoGitServer({ azione, cartella, ramo, root, clonato });
  if (piano.errore) { scrivi(`git-server: ${piano.errore} Il server non è stato chiamato.`); return 1; }
  if (piano.nota) scrivi(`git-server: ${piano.nota}`);
  if (piano.controllaOrigin) {
    const { env: ambienteNudo } = ambienteGitServer(env, '');
    const url = (dove) => {
      const r = lancia(['-C', piano.dir, 'remote', 'get-url', ...dove, 'origin'], { env: ambienteNudo, encoding: 'utf8' });
      return r && r.status === 0 ? String(r.stdout || '').trim() : '';
    };
    for (const u of [url([]), url(['--push'])]) {
      if (originDelServer(u)) continue;
      scrivi(`git-server: l'origin del clone è «${urlSenzaSegreti(u) || 'assente'}», non ${URL_SERVER}: il token non esce. Il server non è stato chiamato.`);
      return 1;
    }
  }
  if (!biglietto) { scrivi('NESSUN BIGLIETTO: il server non è stato chiamato. Passalo con --ticket <codice>.'); return 1; }
  const t = await token(biglietto);
  if (t.outcome !== 'ok') {
    const motivo = `${t.reason}${t.detail ? `: ${t.detail}` : ''}`;
    scrivi(t.outcome === 'refused' ? `RIFIUTATO dal server: niente token per filo-security (${motivo}).` : testoDelLimite(t) || `guasto ${motivo}`);
    // Un no per la fiducia (#1969): la strada la dice il server, che al rilascio rimette il lavoro in coda.
    if (t.outcome === 'refused' && t.rimedio) scrivi(`${t.rimedio.charAt(0).toUpperCase()}${t.rimedio.slice(1)}.`);
    return t.outcome === 'refused' ? 4 : 3;
  }
  // Dopo il sì del server, che dice il biglietto vivo: il ramo dell'app non si spedisce per un biglietto chiuso.
  if (azione === 'push') {
    const a = app(root, biglietto);
    for (const riga of a.righe || []) scrivi(`git-server: ${riga}`);
    if (!a.ok) {
      scrivi(`git-server: il ramo dell'app${a.branch ? ` '${a.branch}'` : ''} NON è arrivato su origin (${a.reason}), quindi quello del server non parte: la sua suite proverebbe l'app com'era prima. Non spingere a mano: se la causa sta nel ramo dell'app sistemala e rilancia lo stesso comando, che rispedisce da sé; altrimenti è un guasto (guasto: github, col messaggio qui sopra).`);
      return 1;
    }
    scrivi(a.skipped
      ? `git-server: ramo dell'app non spedito (${a.reason}).`
      : `git-server: ramo dell'app '${a.branch}' su origin${a.forced ? ' (storia riscritta: --force-with-lease)' : ''}, prima di quello del server.`);
  }
  // In cloud il sì serve lo stesso: biglietto pulito, ambito e registro del ramo li decide il server a ogni chiamata,
  // anche se il token che porta resta qui e non arriva a git.
  const viaProxy = strada === 'proxy';
  const segreto = viaProxy ? '' : t.token;
  const { env: figlio, tolte } = viaProxy ? { env: ambienteViaProxy(env), tolte: [] } : ambienteGitServer(env, t.token);
  const verbo = piano.argv[0] === 'clone' ? 'clone' : piano.argv[2];
  if (viaProxy) {
    scrivi(`git-server: il server dà il via al biglietto. In cloud git ${verbo} su filo-security passa dal proxy della sessione, con le sue credenziali: il token non si usa.`);
  } else {
    const scade = t.scadeIl ? ` (scade alle ${new Date(t.scadeIl).toISOString().slice(11, 16)} UTC)` : '';
    scrivi(`git-server: token del biglietto ottenuto${scade}, git ${verbo} su filo-security.`);
    if (tolte.length) scrivi(`git-server: tolti per questa chiamata: ${[...new Set(tolte)].join(', ')}.`);
  }
  // I commit che il worker ha creato si leggono prima della spinta: dopo, il ref remoto li contiene già (#1362).
  const propri = azione === 'push' ? spinte.prima(piano.dir, String(ramo || '').trim()) : null;
  // L'URL con dentro il token può finire in un messaggio di git: l'uscita passa da qui, ripulita, mai diretta.
  const r = lancia(piano.argv, { env: figlio, stdio: ['inherit', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r && r.stdout) eco('out', senzaToken(r.stdout, segreto));
  if (r && r.stderr) eco('err', senzaToken(r.stderr, segreto));
  if (r && r.error) { scrivi(`git-server: git non parte o si è fermato (${r.error.code || r.error.message}).`); return 1; }
  if (viaProxy && (!r || r.status !== 0)) {
    const respinto = chiHaRespinto(r && r.stderr)
      ? 'le credenziali le mette il proxy della sessione, che serve solo i repository agganciati alla sessione: se '
        + 'filo-security non è fra i repository della routine (claude.ai/code/routines), aggiungerlo è un passo dell\'owner. '
        + 'Il testo esatto, sopra, è quello da riportare.'
      : 'il motivo è nel testo di git, sopra.';
    scrivi(`git-server: git è uscito con ${r ? (r.status ?? r.signal) : '?'}. In cloud ${respinto}`);
    return 1;
  }
  if (!r || r.status !== 0) {
    const chi = {
      proxy: 'a respingerlo è il proxy della sessione, non GitHub: il token non è arrivato a GitHub. Il testo esatto, sopra, è quello da riportare.',
      github: 'GitHub l\'ha respinto (scaduto, revocato, o il biglietto non porta il repo).',
      ignoto: 'il rifiuto non dice chi lo manda: può essere GitHub o il proxy della sessione. Il testo esatto, sopra, è quello da riportare.',
    }[chiHaRespinto(r && r.stderr)] || 'il motivo è nel testo di git, sopra.';
    scrivi(`git-server: git è uscito con ${r ? (r.status ?? r.signal) : '?'}. Il token c'era, nell'URL di ${URL_SERVER} per questa sola chiamata: ${chi}`);
    return 1;
  }
  if (propri) {
    const riga = await spinte.dopo(piano.dir, biglietto, propri);
    if (riga) scrivi(`git-server: ${riga}`);
  }
  // Il clone appena fatto scrive da subito la traccia dei commit che ci nasceranno: senza, non li dichiarerebbe nessuno.
  if (azione === 'clone' && spinte.traccia) spinte.traccia(piano.dir);
  if (azione === 'push') await registraSpinta({ dir: piano.dir, ramo: String(ramo).trim(), biglietto, env, lancia, registra, scrivi });
  return 0;
}

/**
 * La voce della punta appena spinta, nello stesso passo della spinta (#1648): un worker fermo fra i due lascerebbe su
 * GitHub una punta che il server, a biglietto chiuso, segnala come ramo riscritto fuori registro. La spinta resta
 * riuscita anche se la voce no: il rimedio è ramo-server, che il ruolo chiede comunque. Porta i commit come lui (#1362).
 */
async function registraSpinta({ dir, ramo, biglietto, env, lancia, registra, scrivi }) {
  const rimedio = `La spinta è fatta: registra la punta con ramo-server ${ramo}.`;
  const { env: ambienteNudo } = ambienteGitServer(env, '');
  const letta = lancia(['-C', dir, 'rev-parse', '--verify', '--quiet', `refs/heads/${ramo}^{commit}`], { env: ambienteNudo, encoding: 'utf8' });
  const sha = letta && letta.status === 0 ? String(letta.stdout || '').trim() : '';
  if (!/^[0-9a-f]{40}$/i.test(sha)) { scrivi(`git-server: non leggo la punta di ${ramo} nel clone, la voce del registro non è scritta. ${rimedio}`); return; }
  let v;
  try { v = await registra(biglietto, ramo, sha, undefined, commitDelRamo(dir, sha)); } catch (e) { v = { outcome: 'fault', reason: String((e && e.message) || e) }; }
  if (v.outcome === 'ok') {
    scrivi(`git-server: ramo del server registrato: ${ramo} a ${String(v.sha || sha).slice(0, 12)}${v.ramoFidato ? '' : ` (il registro dice: non fidato${v.motivo ? `, ${v.motivo}` : ''})`}.`);
    return;
  }
  const motivo = `${v.reason}${v.detail ? `: ${v.detail}` : ''}`;
  scrivi(`git-server: voce del registro non scritta (${v.outcome === 'refused' ? 'rifiutata' : 'guasto'}: ${motivo}). ${rimedio}`);
}

/** La spinta di un worker su filo-security, dichiarata col suo biglietto (#1362): i commit prima, l'invio dopo. */
export const dichiaraSpintaServer = {
  prima(dir, ramo) {
    try {
      const locale = execFileSync('git', ['-C', dir, 'rev-parse', `refs/heads/${ramo}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      return spintaDi(dir, { locale, ramo });
    } catch (_) {
      return null;
    }
  },
  async dopo(dir, biglietto, spinta) {
    try {
      // La traccia decide anche qui: un commit arrivato da fuori, o col lavoro di un altro, non parte col biglietto.
      const chi = chiSpinge({ root: dir, env: { FILO_ROUTINE_TICKET: biglietto } });
      for (const g of perAutore(dir, chi, [spinta])) accoda(dir, g.chi, 'server', g.spinte);
      return rigaSpinte(await inviaSpinte({ root: dir }));
    } catch (e) {
      return `spinta non dichiarata (${String((e && e.message) || e)}): i suoi commit valgono di nessuno e il lavoro non risulta fidato.`;
    }
  },
  traccia(dir) {
    try { installaTraccia(dir, 'server'); } catch (_) { /* senza, i commit del clone restano di nessuno: non fidati */ }
  },
};
