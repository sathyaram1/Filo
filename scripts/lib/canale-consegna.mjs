// Il canale alla consegna: spinte dichiarate, invio col suo esito sospeso, impronta del commit, e i testi per chi consegna.
// Uno dei pezzi che scripts/routine-channel.mjs riesporta (#2495).

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from './lanci-nascosti.cjs';
import { rigaPerGuasto } from './riga-del-guasto.mjs';
import { campiDellAttesa, limiteDiGithub, testoDelLimite } from './motivi-del-server.mjs';
import { IDENTITY_REJECT_LIMIT } from './branch-integrity.mjs';
import { inviaSpinte, rigaSpinte } from './spinte.mjs';
import { commitDelRamo } from './biglietto-locale.mjs';
import { consegnaIgnotaPrima, dimenticaConsegnaIgnota, fileConsegneIgnote, ricordaConsegnaIgnota } from './consegne-ignote.mjs';
import { ROOT, attesaDelLimite, callOltreIlLimite, classifyReply, defaultSleep, esitoDaAspettare } from './canale-chiamate.mjs';
import { pushRamoCorrente } from './canale-spedizione.mjs';
import '../../src/shared/consegna.js';

/** Le consegne dopo cui la punta è di chi consegna, come le conta il server (deliver.consegnaCheSpinge). PURA. */
export function consegnaCheSpinge(intent, data) {
  return intent === 'fixed' || intent === 'verdict' || (intent === 'status' && !!data && data.status === 'revision_capability');
}

/**
 * Prima di una consegna che spinge (#1362): le spinte in coda partono, col biglietto ancora vivo, e la consegna porta i
 * commit del ramo oltre main fino allo sha timbrato. Il server controlla che li abbia dichiarati tutti un biglietto
 * pulito: un guasto qui non ferma la consegna, lascia il lavoro non fidato e lo dice. Dentro una prova solo con `root`.
 */
export async function conSpinteDichiarate(intent, data, opts = {}) {
  const o = opts || {};
  const corpo = Object.assign({}, data);
  if (!consegnaCheSpinge(intent, corpo) || !/^[0-9a-f]{40}$/i.test(String(corpo.sha || ''))) return corpo;
  if (!o.root && process.env.NODE_TEST_CONTEXT) return corpo;
  const root = o.root || ROOT;
  const riga = rigaSpinte(await (o.inviaSpinte || inviaSpinte)({ root, deps: o.fetchImpl ? { fetchImpl: o.fetchImpl } : {} }));
  if (riga) console.error(riga);
  if (!Array.isArray(corpo.commits)) {
    const commits = (o.commitDelRamo || commitDelRamo)(root, corpo.sha);
    if (Array.isArray(commits)) corpo.commits = commits;
  }
  return corpo;
}

/**
 * Una consegna che porta la punta della cartella la porta anche su origin, prima del server (#2263): lui la confronta
 * leggendola da GitHub, e un commit fatto a mano (il `git rm` di una prova) restava qui fino al rilascio, con la critica
 * respinta come «stale». Un guasto non ferma la consegna: torna la riga che lo dice ('' quando non c'è niente da dire).
 */
export function spedisciPuntaConsegnata(data, opts = {}) {
  const o = opts || {};
  const sha = String((data && data.sha) || '').toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(sha)) return '';
  if (!o.root && process.env.NODE_TEST_CONTEXT) return '';
  const root = o.root || ROOT;
  const exec = o.exec || execFileSync;
  let head = '';
  try {
    head = String(exec('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) || '').trim().toLowerCase();
  } catch (_) { return ''; }
  // Uno sha che non è la punta di questa cartella non è un commit da spedire da qui.
  if (head !== sha) return '';
  const p = (o.spedisci || pushRamoCorrente)(root, { exec, env: o.env || process.env });
  const righe = p.avviso ? [p.avviso] : [];
  if (!p.ok) righe.push(`Il ramo non è arrivato su origin prima della consegna: ${p.reason}. Il server legge la punta ${sha.slice(0, 12)} da GitHub, e senza trovarla può respingere la consegna.`);
  else if (p.punta && p.punta.toLowerCase() !== sha) righe.push(`La spedizione ha rifatto i commit: la consegna porta ${sha.slice(0, 12)}, su origin c'è ${p.punta.slice(0, 12)}. Rilancia lo stesso comando, che porta la punta nuova.`);
  return righe.join('\n');
}

/**
 * Consegna un intento al server. `data` NON contiene mai il feedback su cui si
 * agisce: quello il server lo legge dal biglietto.
 * `reply` è ciò che il server ha da dire a chi ha consegnato: per la critica
 * del verificatore (feedback #561) porta l'esito calcolato e, se c'è da
 * correggere, la fase 2. Per le altre consegne non c'è.
 * La stessa consegna porta la stessa impronta, anche rilanciando il comando: il server ridà la risposta di una già
 * registrata invece di applicarla due volte (functions/src/routine/consegnaRipetibile.js di filo-security).
 * Una richiesta che può essere arrivata lascia l'esito ignoto finché una risposta non dice com'è andata la stessa
 * consegna (una riuscita): un no o un collegamento mai partito dopo non lo dicono (#2810.1). Vale anche fra un lancio e
 * l'altro, e quando il server dice di averla vista partire senza esito (#2810.2): lì l'istruzione è fermarsi.
 * @returns {{ outcome:'ok'|'refused'|'fault', reason?, id?, num?, reply?, ripetuta?, esitoIgnoto?, guastoGithub?, noDentro? }}
 */
export async function deliver(t, intent, data, opts) {
  const o = opts || {};
  const entro = Date.now() + (Number.isFinite(o.tettoConsegnaMs) ? o.tettoConsegnaMs : TETTO_CONSEGNA_MS);
  const consegna = improntaConsegna(t, intent, data || {});
  const memoria = memoriaIgnote(o);
  const ignotaPrima = !!consegnaIgnotaPrima(memoria, consegna);
  // Dopo l'impronta: i link cambiano a ogni caricamento, e un rilancio non sarebbe più la stessa consegna.
  const { conBozzeCaricate } = await import('./bozze.mjs');
  const bozze = await conBozzeCaricate(data || {}, o.caricaBozza ? { carica: o.caricaBozza } : {});
  if (!bozze.ok) return { outcome: 'refused', reason: 'bozza_non_caricata', detail: bozze.errore };
  // Prima delle spinte dichiarate: il pre-push di questa spedizione accoda i commit che conSpinteDichiarate manda.
  const spedita = spedisciPuntaConsegnata(data || {}, opts);
  if (spedita) console.error(spedita);
  // Il contratto di QUESTA copia degli strumenti (#2905): un campo che non sa mandare il server lo chiede come strumenti vecchi.
  // Non sulla perizia: il server ne rifiuta ogni campo in più, perché lì passerebbe testo di un non fidato.
  const corpo = await conSpinteDichiarate(intent, bozze.data, opts);
  if (intent !== 'perizia') corpo.contratto = globalThis.SN_CONSEGNA.CONTRATTO;
  const richiesta = { ticket: t, intent, data: corpo, consegna };
  const limite = attesaDelLimite(o);
  let { status, body, forseArrivata, durataMs } = await callOltreIlLimite('routineDeliver', richiesta, { ...o, entro }, limite);
  let ignoto = forseArrivata || ignotaPrima || esitoPersoSulServer(body);
  let attesa = esitoDaAspettare(status, body);
  let aspettatoMs = 0;
  const attese = Array.isArray(o.atteseConsegna) ? o.atteseConsegna : atteseDallAmbiente(process.env.FILO_ROUTINE_ATTESE_MS);
  for (let i = 0; i < attese.length; i++) {
    // Dopo una richiesta forse arrivata, anche un canale caduto si richiede: la risposta di allora può ancora tornare.
    if (!attesa && !(ignoto && classifyReply(status, body) === 'fault')) break;
    // La ripartenza era lontana: queste pause non ci arrivano.
    if (limiteDiGithub(body && body.reason)) break;
    const pausa = pausaNelTetto(attese[i], durataMs, entro + limite.fattaMs - Date.now());
    if (pausa < 0) break;
    console.error(rigaDellAttesa(attesa || 'ignoto', body, pausa));
    await (o.sleep || defaultSleep)(pausa);
    aspettatoMs += pausa;
    ({ status, body, forseArrivata, durataMs } = await callOltreIlLimite('routineDeliver', richiesta, { ...o, attempts: 1, entro }, limite));
    ignoto = ignoto || forseArrivata || esitoPersoSulServer(body);
    attesa = esitoDaAspettare(status, body);
  }
  const risposta = classifyReply(status, body);
  const sospesa = risposta === 'ok' ? '' : ignoto ? 'ignoto' : attesa;
  const outcome = sospesa === 'ignoto' ? 'fault' : risposta;
  if (sospesa === 'ignoto') ricordaConsegnaIgnota(memoria, consegna, intent);
  else if (outcome === 'ok') dimenticaConsegnaIgnota(memoria, consegna);
  if (outcome === 'ok' && body.ripetuta) console.error('Il server aveva già registrato questa stessa consegna: la risposta è quella di allora, niente è stato registrato due volte.');
  return {
    outcome,
    reason: String((body && body.reason) || (outcome === 'ok' ? '' : `http_${status}`)),
    // La frase del rifiuto, quando il server la dà: senza, «malformed» non dice
    // se manca il riassunto, il commit o il testo di un rilievo.
    detail: String((body && body.detail) || ''),
    id: body && body.id,
    num: body && body.num,
    reply: body && typeof body.reply === 'object' ? body.reply : undefined,
    prova: body && body.prova && typeof body.prova === 'object' ? body.prova : undefined,
    ...(outcome === 'ok' && body.ripetuta ? { ripetuta: true } : {}),
    ...(sospesa === 'ignoto' ? { esitoIgnoto: true } : sospesa === 'github' ? { guastoGithub: true } : {}),
    // L'ultima risposta dice qualcosa (un no, un collegamento mai partito), ma non com'è andata la richiesta di prima.
    ...(sospesa === 'ignoto' && esitoDaAspettare(status, body) !== 'ignoto' ? { ultimaNonDice: true } : {}),
    // Il no arrivato dopo, che chi lo legge giudica da sé (la presa in carico di dispatch).
    ...(sospesa === 'ignoto' && risposta === 'refused' ? { ultimoNo: true } : {}),
    // Dentro l'esito perso, il no di adesso intero: anche quello si giudica (#2810.3).
    ...(sospesa === 'ignoto' && esitoPersoSulServer(body) ? { noDentro: noDentroLEsitoPerso(body) } : {}),
    // Già il rilancio, o il server che l'ha vista partire senza esito: un altro lancio darebbe lo stesso.
    ...(sospesa === 'ignoto' && (ignotaPrima || esitoPersoSulServer(body)) ? { daFermare: true } : {}),
    ...(sospesa === 'github' ? campiDellAttesa(body) : {}),
    ...(sospesa ? { attesaS: Math.round((aspettatoMs + limite.fattaMs) / 1000) } : {}),
  };
}

// Il server ha visto partire la stessa consegna, senza che lasciasse il suo esito, e adesso dice no (#2810.2).
const ESITO_PERSO = 'consegna_esito_perso';
function esitoPersoSulServer(body) { return String((body && body.reason) || '') === ESITO_PERSO; }
// Un server di prima di #2810.3 portava solo il motivo.
function noDentroLEsitoPerso(body) {
  const no = body.no && typeof body.no === 'object' ? body.no : { reason: body.motivo };
  return { reason: String(no.reason || ''), detail: String(no.detail || '') };
}

// Accanto ai pezzi della consegna. Nelle prove sul progetto stesso solo se data: due prove con la stessa impronta non
// si toccano; il comando vero lanciato da una prova su una sua cartella la ha.
function memoriaIgnote(o) {
  if (o.memoriaIgnote !== undefined) return o.memoriaIgnote || '';
  return process.env.NODE_TEST_CONTEXT && ROOT === resolve(fileURLToPath(new URL('../..', import.meta.url))) ? '' : fileConsegneIgnote(ROOT);
}

// Dopo i ritentativi lampo di call(), una consegna dall'esito ignoto o fermata da GitHub si richiede con queste pause
// (#2806.1, #2809), accorciate dal tetto della consegna.
export const ATTESE_CONSEGNA_MS = [15000, 30000, 45000];

// Tutta la consegna, spedizione del ramo compresa, sta in un minuto e mezzo: il comando che la lancia deve finire
// dentro i due minuti di una chiamata in primo piano, avvio e controlli di dispatch compresi (#2810.1).
export const TETTO_CONSEGNA_MS = 90 * 1000;

/**
 * La pausa prima di richiedere una consegna: quella prevista, accorciata perché pausa e richiesta (lunga come l'ultima)
 * stiano nel tempo che resta; negativa se non ci stanno. PURA.
 */
export function pausaNelTetto(previstaMs, ultimaMs, restaMs) {
  const spazio = restaMs - Math.max(0, ultimaMs || 0);
  return spazio < 0 ? -1 : Math.min(previstaMs, spazio);
}

/** Le pause da `FILO_ROUTINE_ATTESE_MS` («0,0,0»: le prove che lanciano il comando vero), o quelle di sempre. PURA. */
export function atteseDallAmbiente(v) {
  const n = String(v || '').split(',').map((x) => x.trim()).filter(Boolean).map(Number);
  return n.length && n.every((x) => Number.isFinite(x) && x >= 0) ? n : ATTESE_CONSEGNA_MS;
}

/** L'impronta della consegna: biglietto, intento e dati, come li ha scritti chi consegna. PURA. */
export function improntaConsegna(ticket, intent, data) {
  return createHash('sha256').update(JSON.stringify([String(ticket || ''), String(intent || ''), data || {}])).digest('hex').slice(0, 32);
}

/** La riga stampata prima di ogni pausa. PURA. */
export function rigaDellAttesa(attesa, body, ms) {
  const s = Math.round(ms / 1000);
  const motivo = String((body && body.reason) || 'nessuna risposta');
  return attesa === 'github'
    ? `GitHub non risponde al server (${motivo}): la consegna non è registrata. Riprovo da solo fra ${s} s, non interrompere.`
    : `Il server non ha dato una risposta leggibile (${motivo}): la consegna può essere arrivata. La richiedo uguale fra ${s} s, non interrompere: se era registrata il server ridà la sua risposta.`;
}

/**
 * Le righe finali di una consegna rimasta senza esito o fermata da GitHub, una istruzione sola e quella del contratto
 * dei worker (#2806.1, #2809); '' per gli altri esiti. La usano dispatch e `deliver`. PURA.
 */
export function testoConsegnaSospesa(r) {
  if (!r) return '';
  const dopo = r.attesaS ? ` per ${r.attesaS} s` : '';
  if (r.guastoGithub && limiteDiGithub(r.reason)) return testoDelLimite(r);
  if (r.guastoGithub) {
    const motivo = unaRigaSola([r.reason, r.detail].filter(Boolean).join(': '));
    return [
      `GITHUB NON RISPONDE AL SERVER: ${motivo}`,
      `Ho riprovato da solo${dopo}. La consegna NON è registrata, e il tuo commit non c'entra.`,
      `Fermati e dichiara il guasto nel rilascio: --guasto "guasto: github: ${rigaPerGuasto(motivo, 300)}". Il lavoro riprende quando GitHub torna.`,
    ].join('\n');
  }
  if (r.esitoIgnoto && r.daFermare) {
    const ultima = unaRigaSola([r.reason, r.detail].filter(Boolean).join(': ')) || 'nessuna risposta';
    const perche = esitoPersoSulServer(r)
      ? `il server ha visto partire questa stessa consegna senza che lasciasse il suo esito (${ultima})`
      : `questa stessa consegna era rimasta senza esito al lancio di prima, e la risposta di adesso (${ultima}) può venire proprio da lei, registrata`;
    return [
      `ESITO IGNOTO: ${perche}.`,
      'Non rilanciarla ancora: darebbe la stessa risposta. Fermati e rilascia il biglietto: lo stato vero lo tiene il server, e chi riprende il lavoro parte da lì.',
    ].join('\n');
  }
  if (r.esitoIgnoto) {
    const ultima = unaRigaSola([r.reason, r.detail].filter(Boolean).join(': ')) || 'nessuna risposta';
    const perche = r.ultimaNonDice
      ? `una richiesta è rimasta senza una risposta leggibile, e l'ultima (${ultima}) non dice com'è andata quella`
      : `il server non ha dato una risposta leggibile (${unaRigaSola(r.reason || 'nessuna risposta')})`;
    return [
      `ESITO IGNOTO: ${perche}, e la consegna può essere già registrata.`,
      `L'ho richiesta uguale${dopo} senza saperlo. Rilancia lo stesso comando identico una volta, prima del rilascio: se era registrata il server ti ridà la sua risposta senza registrarla due volte, se no la registra adesso. Se torna questo messaggio, fermati: il lavoro riprende quando il canale torna.`,
    ].join('\n');
  }
  return '';
}

function unaRigaSola(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }

// ─── L'impronta dichiarata a mano ────────────────────────────────────────────
//
// L'impronta del contenuto la timbra lo strumento. Una dichiarata sulla riga di
// comando può solo CONFERMARE quella vera, mai sostituirla: è la stessa regola
// che questo canale applica al nome del ramo (feedback #485).
//
// Confermare però vuol dire riconoscere la STESSA versione, non ricopiarla
// lettera per lettera nella forma lunga. Gli strumenti stampano le impronte
// accorciate a dodici lettere dappertutto, e git stesso tratta la forma corta
// come il commit intero: rifiutare chi conferma con quello che ha appena letto
// a schermo è attrito, e il rifiuto arrivava con un messaggio che si
// contraddiceva («hai dichiarato 1774f56387b9, ma la directory è su
// 1774f56387b9»: le stesse dodici lettere due volte, con dentro scritto che
// sono diverse).

/** Sotto questo numero di lettere un pezzo di impronta non conferma niente. */
export const MIN_IMPRONTA_CHARS = 7;

/**
 * L'impronta dichiarata conferma quella vera? PURA.
 *
 * Confermano: la stessa impronta, scritta in maiuscolo o minuscolo (sono
 * lettere esadecimali, la forma non cambia il commit), e una sua forma
 * abbreviata di almeno `MIN_IMPRONTA_CHARS` lettere. Non conferma un pezzo più
 * corto di così, che combacerebbe anche con commit diversi, né un'impronta che
 * non è un inizio di quella vera.
 *
 * `motivo`: 'punta_sconosciuta' | 'troppo_corta' | 'altro_commit'.
 */
export function confermaImpronta(dichiarato, punta) {
  const d = String(dichiarato || '').trim().toLowerCase();
  const p = String(punta || '').trim().toLowerCase();
  if (!d) return { ok: true, motivo: '' };
  if (!p) return { ok: false, motivo: 'punta_sconosciuta' };
  if (d === p) return { ok: true, motivo: '' };
  if (p.startsWith(d)) return d.length >= MIN_IMPRONTA_CHARS ? { ok: true, motivo: '' } : { ok: false, motivo: 'troppo_corta' };
  return { ok: false, motivo: 'altro_commit' };
}

/**
 * Il rifiuto per un'impronta che non conferma la punta vera. PURA.
 *
 * Le impronte si stampano accorciate, come ovunque, TRANNE quando le due forme
 * corte coincidono: lì mostrarle accorciate direbbe due volte la stessa cosa e
 * manderebbe chi legge a cercare una differenza che sullo schermo non c'è.
 */
export function testoImprontaDiversa(quale, dichiarato, punta, motivo = 'altro_commit') {
  const d = String(dichiarato || '');
  const p = String(punta || '');
  if (motivo === 'troppo_corta') {
    return `${quale}: hai dichiarato ${d}, che è più corto di ${MIN_IMPRONTA_CHARS} lettere, e la directory è su ${p.slice(0, 12)}. Un pezzo così corto combacia anche con commit diversi, quindi non conferma niente.\n`
      + 'Niente è stato consegnato: togli --sha e rilancia, che l\'impronta la timbra lo strumento, oppure scrivila per intero.';
  }
  const stessoCorto = d.slice(0, 12).toLowerCase() === p.slice(0, 12).toLowerCase();
  const mostra = (s) => (stessoCorto ? s : s.slice(0, 12));
  return `${quale}: hai dichiarato il commit ${mostra(d)}, ma la directory è su ${mostra(p)}.\n`
    + 'Niente è stato consegnato: un esito vale per il contenuto che hai davvero davanti, e l\'impronta la timbra lo strumento. Togli --sha e rilancia, oppure posizionati sul commit che hai esaminato.';
}

/**
 * Il rifiuto di una consegna fatta da fuori del ramo assegnato (#772): dov'è la cartella, qual è il ramo assegnato e
 * come tornarci. PURA. `g` è l'esito di guardiaConsegna; `sospesa` ({ ok, motivo }) c'è se il rifiuto ha toccato la soglia.
 */
export function testoConsegnaFuoriRamo(quale, g, sospesa = null) {
  const x = g || {};
  const nulla = 'Niente è stato consegnato.';
  const sospeso = (testa) => {
    const nonArrivata = sospesa && !sospesa.ok ? ` (ma la sospensione non è arrivata al server: ${sospesa.motivo || 'motivo ignoto'})` : '';
    return `${testa}Rifiuto ${x.count} di fila: la lavorazione automatica di questo feedback è sospesa e passa all'owner${nonArrivata}. Non rilanciare: rilascia il biglietto.`;
  };
  const conta = () => (x.count ? ` Rifiuto ${x.count} di ${IDENTITY_REJECT_LIMIT}: al ${IDENTITY_REJECT_LIMIT}° di fila il lavoro passa all'owner.` : '');
  if (x.motivo === 'rebase') {
    const di = x.rebaseDi && x.rebaseDi !== '?' ? ` del ramo "${x.rebaseDi}"` : '';
    return `${quale}: c'è un rebase in corso${di}. ${nulla}\n`
      + 'Finiscilo (risolvi i file in conflitto, `git add`, `git rebase --continue`), controlla che la cartella sia tornata sul ramo, poi rilancia lo stesso comando.';
  }
  if (x.motivo === 'cartella') {
    const ramo = x.current ? ` (ramo "${x.current}")` : '';
    const sul = x.assigned ? `, sul ramo assegnato "${x.assigned}"` : '';
    const testa = `${quale}: la consegna parte dalla cartella "${x.cartella}"${ramo}, ma il lavoro si consegna dalla cartella in cui è stato posizionato, "${x.radice}"${sul}. ${nulla}\n`;
    if (x.escalated) return sospeso(testa);
    return `${testa}Porta lì i commit del lavoro (\`git -C "${x.radice}" cherry-pick <i tuoi commit>\`), poi rilancia lo stesso comando da "${x.radice}".${conta()}`;
  }
  if (x.motivo === 'altrove') {
    const a = x.altrove || {};
    const n = (a.commit || []).length;
    const ramo = a.ramo ? ` (ramo "${a.ramo}")` : '';
    const testa = `${quale}: la cartella "${a.cartella}"${ramo} ha ${n === 1 ? 'un commit fatto' : `${n} commit fatti`} dopo l'inizio di questo lavoro che il ramo assegnato "${x.assigned}" non contiene: il lavoro sta lì, e la verifica non lo troverebbe. ${nulla}\n`;
    if (x.escalated) return sospeso(testa);
    return `${testa}Portali sul ramo assegnato (\`git -C "${a.radice}" cherry-pick ${(a.commit || []).map((c) => c.slice(0, 12)).join(' ')}\`), poi rilancia lo stesso comando. Se quei commit non sono di questo lavoro, togli quella cartella (\`git worktree remove "${a.cartella}"\`: il suo ramo resta) e rilancia.${conta()}`;
  }
  if (x.motivo === 'dichiarato') {
    return `${quale}: hai dichiarato il ramo "${x.declared}", ma la cartella è sul ramo "${x.current}". ${nulla} Il ramo lo legge lo strumento dalla cartella: uno dichiarato può solo confermarlo.\n`
      + (x.assigned && x.assigned === x.current
        ? 'La cartella è sul ramo assegnato: togli --branch e rilancia.'
        : `Se il lavoro sta su "${x.declared}", torna lì (\`git checkout ${x.declared}\`) e rilancia; se sta su "${x.current}", togli --branch.`);
  }
  const dove = x.current ? `sul ramo "${x.current}"${x.motivo === 'principale' ? ', la linea principale' : ''}`
    : x.rebaseDi ? (x.rebaseDi === '?' ? 'a metà di un rebase' : `a metà del rebase di "${x.rebaseDi}"`) : 'staccata, su nessun ramo';
  const atteso = x.assigned ? `il ramo assegnato a questo lavoro è "${x.assigned}"` : 'una consegna che va in verifica parte dal ramo del lavoro';
  const testa = `${quale}: la cartella è ${dove}, ma ${atteso}. ${nulla}\n`;
  if (x.escalated) return sospeso(testa);
  const prima = !x.current && x.rebaseDi ? 'Chiudi quel rebase (`git rebase --continue` o `git rebase --abort`), poi torna' : 'Torna';
  const comando = `git checkout ${x.assigned || '<il ramo del tuo lavoro>'}`;
  const lavoro = x.current ? ` su "${x.current}"` : '';
  return `${testa}${prima} sul ramo ${x.assigned ? 'assegnato' : 'del lavoro'} con \`${comando}\`; se hai committato il lavoro${lavoro}, portalo lì (\`git cherry-pick\` dei tuoi commit) e rilancia lo stesso comando.${conta()}`;
}

/**
 * Cosa stampa una consegna registrata. Una con una domanda che blocca ferma il lavoro: chi consegna deve saperlo
 * adesso, o crede di averlo mandato in verifica; una domanda con «blocca» false (#1577) non lo ferma. PURA.
 */
export function testoConsegnaRiuscita(r, data = {}, intento = '') {
  const reply = r && r.reply && typeof r.reply === 'object' ? r.reply : null;
  const ok = r && r.num ? `OK: ${r.num}` : 'OK';
  const conDomanda = !!data.domanda && typeof data.domanda === 'object' && intento !== 'domanda';
  const cosa = conDomanda ? 'la domanda' : 'la fermata';
  if (reply && reply.outcome === 'stop') {
    const dom = typeof reply.domanda === 'string' && reply.domanda ? `, domanda ${reply.domanda}` : '';
    return `${ok}: il lavoro è FERMO e aspetta l'owner (${cosa} è consegnata${dom}). Rilascia il biglietto.`;
  }
  const provv = reply && (reply.outcome === 'provvisoria' ? reply.domanda : reply.domandaProvvisoria);
  if (typeof provv === 'string' && provv) return `${r.num ? ok : 'OK: consegnato'}. La domanda ${provv} non ferma il lavoro: vale la consigliata finché l'owner non risponde.`;
  if (reply && reply.outcome === 'risposta') return `${ok}: NON chiuso. ${RISPOSTA_ARRIVATA} Il lavoro torna in coda, e chi lo riprende la riceve. Rilascia il biglietto.`;
  if (reply && reply.rispostaArrivata) return `${ok}. ${RISPOSTA_ARRIVATA} Il lavoro resta in verifica, e chi verifica la riceve.`;
  if (reply && reply.outcome === 'server') return `${ok}: passato ai lavori server, che lo riprendono dal ramo. Rilascia il biglietto.`;
  if (conDomanda) return `${r && r.num ? ok : 'OK: consegnato'}. ATTENZIONE: la consegna portava ${cosa} ma il server non ha fermato il lavoro (server vecchio?).`;
  return r && r.num ? ok : 'OK: consegnato.';
}

/** Gli intenti che una consegna conosce: decidono se la prima parola di `deliver` è un intento o un biglietto. */
export const INTENTI_CONSEGNA = ['verdict', 'fixed', 'secaudit', 'status', 'note', 'feedback', 'domanda', 'piano', 'pagina', 'perizia'];

/** «Manca l'intento, o è scritto storto»: il testo è uno, per chi passa il biglietto a mano e per chi no. PURA. */
export function testoIntentoNonCapito(parola) {
  const p = String(parola || '');
  return `${p ? `Intento non capito: «${p.slice(0, 40)}».` : 'Manca l\'intento della consegna.'} Gli intenti sono: ${INTENTI_CONSEGNA.join(', ')}. Non ho consegnato niente.`;
}

/**
 * Una fermata (`--status design`) senza la domanda scritta da chi si ferma non parte (#1790): il server non ne compone
 * più. Fa eccezione `locale`, che va ai lavori server o ai Ricevuti senza domanda; un guasto non è una fermata e si
 * dichiara nel rilascio. Il testo del rifiuto, o ''. PURA.
 */
export function fermataSenzaDomanda(intento, data = {}) {
  if (intento !== 'status' || data.status !== 'design') return '';
  if (data.reason === 'guasto') {
    return 'Un guasto non è una fermata e non è una domanda (#1790): il guasto arriva al manutentore, che sblocca il lavoro quando la causa è passata. Dichiaralo nel rilascio, '
      + 'col gruppo e il messaggio esatto: release <biglietto> --role <il tuo ruolo> --guasto "<gruppo>: <il messaggio esatto>". Non ho consegnato niente.';
  }
  if (data.reason === 'locale' || (data.domanda && typeof data.domanda === 'object')) return '';
  return `Una fermata${data.reason ? ` («${String(data.reason).slice(0, 40)}»)` : ''} senza la tua domanda non parte: il server non compone domande (#1790). `
    + 'Scrivi la domanda in JSON (titolo fino a 10 parole, contesto, problema, almeno due opzioni con pro, contro e l\'azione, consiglio, e i passi se un\'opzione chiede qualcosa di persona all\'owner) '
    + 'e rilancia con --domanda <file.json>. Per il codice del server: --reason locale. Non ho consegnato niente.';
}

/**
 * «Già risolto su main» (SPEC-RIDISEGNO-LAVORO.md §3, regola 5): `--fusione` è una fusione sulla linea principale di
 * origin/main. Il server controlla da sé che citi il feedback e sia venuta dopo; qui si ferma prima chi sbaglia sha.
 * → { ok, sha } | { ok: false, errore }
 */
export function controllaFusione(root, sha, { ref = 'origin/main' } = {}) {
  const corto = String(sha || '').trim().toLowerCase();
  if (!/^[0-9a-f]{7,40}$/.test(corto)) return { ok: false, errore: `--fusione vuole lo sha della fusione su main che lo risolve, non "${corto.slice(0, 40)}".` };
  const g = (args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trim();
  let intero = '';
  try { intero = g(['rev-parse', '--verify', '--quiet', `${corto}^{commit}`]); } catch (_) { /* sotto */ }
  if (!intero) return { ok: false, errore: `La fusione ${corto} qui non c'è: fai git fetch origin main e controlla lo sha.` };
  let linea = [];
  try { linea = g(['rev-list', '--first-parent', ref]).split('\n'); } catch (e) {
    return { ok: false, errore: `Non riesco a leggere ${ref} (${String(e.stderr || e.message).trim().split('\n')[0]}).` };
  }
  if (!linea.includes(intero)) return { ok: false, errore: `${corto} non è una fusione sulla linea principale di ${ref}: un commit dentro un ramo non dice che il lavoro è arrivato.` };
  return { ok: true, sha: intero };
}
