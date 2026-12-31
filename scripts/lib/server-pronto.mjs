// Il clone di filo-security già sul ramo del lavoro prima che il ruolo parta (#3279): il git di rete lo lancia dispatch,
// perché il comando di un worker passa dal classificatore della modalità automatica, che su certi lavori lo nega sempre.
// Non spinge e non registra niente: spinta e `ramo-server` restano del ruolo. Prove: tests/unit/serverPronto.test.mjs.

import { spawnSync } from './lanci-nascosti.cjs';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ramoAccettabile } from './git-server.mjs';
import { rigaPerGuasto } from './riga-del-guasto.mjs';
import { baseDopoIlDaCapo, idNelRamo, leggiTentativo, tentativiSuperati, viviInCima } from './tentativi.mjs';

const RIGHE_DEL_GUASTO = 8;
export const RUOLI_COL_CLONE = Object.freeze(['new-work', 'fixer', 'verifier']);

function gitLocale(dir, args) {
  const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return { ok: r.status === 0, out: String(r.stdout || '').trim(), err: String(r.stderr || '').trim() || (r.error ? r.error.message : '') };
}

/**
 * Il git di rete per dispatch: lo stesso comando fisso del canale che il ruolo lanciava a mano, così il sì del server al
 * biglietto e le credenziali (token in locale, proxy in cloud) restano decisi in un posto solo.
 */
export function reteDalCanale({ canale, root, ticket, env = process.env, node = process.execPath }) {
  return (dir) => {
    const r = spawnSync(node, [canale, 'git-server', 'clone', dir, ...(ticket ? ['--ticket', ticket] : [])], {
      cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024,
    });
    const testo = [r.stdout, r.stderr].map((s) => String(s || '').trim()).filter(Boolean).join('\n')
      || (r.error ? `git-server non parte (${r.error.code || r.error.message})` : '');
    return { uscita: typeof r.status === 'number' ? r.status : 1, testo };
  };
}

/**
 * I tentativi di prima con lavoro che il main del server non ha, dal più recente. Si cercano qui e non fra le ripartenze
 * dell'app: un lavoro solo server lascia vuoto il ramo dell'app, che allora non riparte da nessuno (#2433.1).
 * `legato`: il ramo a cui il feedback era legato. `daCapoMs`: i nati prima non si guardano (#2712).
 */
function tentativiSulServer(git, clone, { id, legato = '', daCapoMs = 0 }, escludi) {
  const main = 'refs/remotes/origin/main';
  const cerca = [`worker/${idNelRamo(id)}-*`, ...(ramoAccettabile(legato) ? [legato] : [])];
  const righe = git(clone, ['for-each-ref', '--format=%(objectname) %(refname:lstrip=3)', ...cerca.map((c) => `refs/remotes/origin/${c}`)]).out;
  const antenato = (a, b) => git(clone, ['merge-base', '--is-ancestor', a, b]).ok;
  const linea = new Set(git(clone, ['rev-list', '--first-parent', main]).out.split('\n'));
  const rami = righe.split('\n').filter(Boolean).map((r) => ({ head: r.slice(0, r.indexOf(' ')), ramo: r.slice(r.indexOf(' ') + 1) }))
    .filter((t) => t.ramo !== escludi && (t.ramo === legato || leggiTentativo(t.ramo)?.id === idNelRamo(id)) && (!daCapoMs || baseDopoIlDaCapo(t.ramo, daCapoMs)))
    .map((t) => ({ ...t, fuso: antenato(t.head, main), vuoto: linea.has(t.head) }));
  const superati = tentativiSuperati(rami);
  const vivi = rami.filter((t) => !t.fuso && !superati.has(t.ramo));
  return [...viviInCima(vivi, (a, b) => antenato(a.head, b.head)), ...vivi.filter((t) => !leggiTentativo(t.ramo))].map((t) => t.ramo);
}

/**
 * Clona o aggiorna il clone e lo mette sul ramo che il ruolo userebbe. Le modifiche non salvate trovate nel clone si
 * mettono da parte (stash), mai buttate; un ramo locale con commit che il server non ha resta com'è. `ripartenze`: i
 * tentativi da cui riparte l'app; `precedenti` ({ id, legato, daCapoMs }): con che cosa cercare quelli del server.
 * → { ok: true, stato } | { ok: false, uscita, testo }
 */
export function preparaServer({ clone, ramo, ruolo, ripartenze = [], precedenti = null, rete, git = gitLocale }) {
  if (!ramoAccettabile(ramo)) return { ok: false, uscita: 1, testo: `«${ramo}» non è un nome di ramo da usare nel clone del server` };
  const r = rete(clone);
  if (r.uscita !== 0) return { ok: false, uscita: r.uscita, testo: r.testo || `git-server clone è uscito con ${r.uscita}, senza dire perché` };
  if (!existsSync(join(clone, '.git'))) return { ok: false, uscita: 1, testo: `dopo git-server clone in ${clone} non c'è un clone` };
  const ha = (ref) => git(clone, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).ok;
  if (!ha('refs/remotes/origin/main')) return { ok: false, uscita: 1, testo: `nel clone ${clone} manca origin/main dopo l'aggiornamento` };
  const stato = { clone, ramo, main: git(clone, ['rev-parse', 'refs/remotes/origin/main']).out };
  if (git(clone, ['status', '--porcelain']).out) {
    const prima = git(clone, ['rev-parse', '--abbrev-ref', 'HEAD']).out || 'HEAD';
    const s = git(clone, ['stash', 'push', '--include-untracked', '-m', `dispatch: lasciato su ${prima} prima di ${ramo}`]);
    if (!s.ok) return { ok: false, uscita: 1, testo: `il clone ${clone} ha modifiche non salvate che non riesco a mettere da parte: ${s.err}` };
    stato.messoDaParte = prima;
  }
  const remoto = ha(`refs/remotes/origin/${ramo}`);
  const locale = ha(`refs/heads/${ramo}`);
  let passo;
  if (remoto && locale && !git(clone, ['merge-base', '--is-ancestor', `refs/heads/${ramo}`, `refs/remotes/origin/${ramo}`]).ok) {
    [passo, stato.partenza] = [['checkout', '-q', ramo], 'locale'];
  } else if (remoto) {
    [passo, stato.partenza] = [['checkout', '-q', '-B', ramo, `origin/${ramo}`], 'remoto'];
  } else if (ruolo === 'verifier') {
    // Chi verifica non crea rami: senza il ramo sul server il lavoro sta tutto nell'app.
    [passo, stato.partenza] = [['checkout', '-q', '--detach', 'origin/main'], 'assente'];
  } else if (locale) {
    [passo, stato.partenza] = [['checkout', '-q', ramo], 'locale'];
  } else {
    [passo, stato.partenza] = [['checkout', '-q', '-b', ramo, 'origin/main'], 'main'];
  }
  const c = git(clone, passo);
  if (!c.ok) return { ok: false, uscita: 1, testo: `nel clone ${clone} git ${passo.join(' ')} non riesce: ${c.err}` };
  stato.head = git(clone, ['rev-parse', 'HEAD']).out;
  // Un ramo che ha già commit suoi ha già preso da quelli di prima ciò che serviva: rinominarli lo farebbe riportare.
  const vuoto = git(clone, ['merge-base', '--is-ancestor', 'HEAD', 'refs/remotes/origin/main']).ok;
  const sulServer = precedenti && vuoto ? tentativiSulServer(git, clone, precedenti, ramo) : [];
  stato.ripartenze = [...new Set([...ripartenze.filter(ramoAccettabile), ...sulServer])].map((x) => ({ ramo: x, sulServer: ha(`refs/remotes/origin/${x}`) }));
  return { ok: true, stato };
}

/** Le ultime righe di quello che git-server ha detto, in una riga da dare a `--guasto`. PURA. */
export function rigaDelFallimento(esito) {
  const righe = String((esito && esito.testo) || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return rigaPerGuasto(righe.slice(-RIGHE_DEL_GUASTO).join(' | '), 900);
}

/**
 * Il clone per un ruolo con la busta del server. → null se il lavoro non tocca il server; { esito } da mostrare al ruolo;
 * { esito, guasto } se il ruolo non deve partire: un lavoro server senza clone non si fa, e il guasto si dichiara da sé.
 * Il no del server al biglietto (uscita 4) arriva al ruolo, che ha la regola per ogni motivo; così anche un lavoro che
 * il server tocca solo se serve, che può restare tutto nell'app.
 */
export function serverPerIlRuolo(bucket, payload, { clone, rete, git } = {}) {
  const ls = payload && payload.lavoroServer;
  // Gli stessi ruoli a cui serverCtx passa le istruzioni del server: il controllo di sicurezza ha il diff dal server.
  if (!ls || typeof ls !== 'object' || !RUOLI_COL_CLONE.includes(bucket && bucket.role)) return null;
  const rip = bucket && bucket.ripartenza;
  const ripartenze = rip ? [rip.ramo, ...(Array.isArray(rip.altri) ? rip.altri.map((a) => a && a.ramo) : [])].filter(Boolean) : [];
  const precedenti = bucket.role === 'new-work' && bucket.id ? { id: bucket.id, legato: bucket.ramoLegato, daCapoMs: bucket.daCapoMs } : null;
  const esito = preparaServer({ clone, ramo: String((bucket && bucket.branch) || ''), ruolo: bucket && bucket.role, ripartenze, precedenti, rete, ...(git ? { git } : {}) });
  if (esito.ok || ls.seServe === true || esito.uscita === 4) return { esito };
  return { esito, guasto: `guasto: filo-security: ${rigaDelFallimento(esito)}` };
}

const PARTENZE = {
  remoto: (r) => `dalla sua punta sul server (\`origin/${r}\`)`,
  main: () => 'nuovo, nato da `origin/main`: sul server non c\'è ancora',
  locale: () => 'il ramo locale di questa macchina, con commit che il server non ha: lasciato com\'era',
  assente: () => 'sul server non c\'è: il clone è fermo su `origin/main`, senza ramo, e il lavoro sta tutto nell\'app',
};

/** Il blocco che chiude le istruzioni del server: com'è il clone che il ruolo trova, o perché non c'è. PURA. */
export function testoServerPronto(esito, { canale = '' } = {}) {
  if (!esito) return '';
  const avanti = (p) => String(p || '').split('\\').join('/');
  if (!esito.ok) {
    const riga = rigaDelFallimento(esito);
    return [
      '### Il clone di questo lavoro NON è pronto',
      '',
      `Dispatch ha lanciato \`git-server clone\` per te e non è riuscito (uscita ${esito.uscita}):`,
      '',
      '```',
      String(esito.testo || '').trim(),
      '```',
      '',
      'Non rilanciarlo tu, né in un\'altra forma. Con l\'uscita 4 vale la regola qui sopra per quell\'uscita. Altrimenti, se il',
      `lavoro tocca il server, è un guasto: \`--guasto "guasto: filo-security: ${riga}"\` nel rilascio${canale ? ` (\`node "${avanti(canale)}" release …\`)` : ''}.`,
    ].join('\n');
  }
  const s = esito.stato;
  return [
    '### Il clone di questo lavoro, già pronto',
    '',
    `Dispatch ha clonato o aggiornato filo-security in \`${avanti(s.clone)}\` prima di consegnarti il ruolo: \`git-server clone\``,
    'e il `fetch` per partire non li lanci.',
    '',
    `- Ramo \`${s.ramo}\`: ${(PARTENZE[s.partenza] || (() => s.partenza))(s.ramo)}. Punta: \`${String(s.head || '').slice(0, 12)}\`.`,
    `- \`origin/main\` del server: \`${String(s.main || '').slice(0, 12)}\`, com'era alla consegna.`,
    ...(s.ripartenze || []).map((x) => (x.sulServer
      ? `- Tentativo di prima \`${x.ramo}\`: ha una parte server, \`origin/${x.ramo}\` c'è già nel clone.`
      : `- Tentativo di prima \`${x.ramo}\`: sul server non c'è, non aveva una parte server.`)),
    ...(s.messoDaParte ? [`- Il clone aveva modifiche non salvate (su \`${s.messoDaParte}\`): messe da parte, \`git -C "${avanti(s.clone)}" stash list\`.`] : []),
  ].join('\n');
}
