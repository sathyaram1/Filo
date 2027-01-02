#!/usr/bin/env node
// Prova alla cieca delle icone (#3131): un modello di Anthropic, servito da Anthropic, vede solo il disegno di ogni icona
// e dice cosa farebbe il tasto; un secondo giro gli mostra le icone di un menu e chiede quali due si scambierebbero.
// Strumento di revisione, non blocca niente. Regole pure: scripts/lib/iconeAllaCieca.mjs; regole del disegno: ICONS.md.

import { spawn, spawnSync } from './lib/lanci-nascosti.cjs';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import vm from 'node:vm';
import {
  USO, leggiArgomenti, concettiDalRegistro, nomiAttesi, attesa, menuDaProvare, tavolaIcona, tavolaMenu, tavolaPrimaDopo,
  SISTEMA_CIECO, SISTEMA_MENU, SISTEMA_GIUDICE, leggiCieca, messaggioGiudice, leggiGiudizio, leggiCoppie, idOpenRouter,
  prezziDa, stimaCosto, elenco, leggiProposte,
} from './lib/iconeAllaCieca.mjs';
import { argomentiModello, servitoDa } from './lib/modelloFiglio.mjs';
import { trovaClaude, envFiglio } from './orchestratore-locale.mjs';
import { preparaLancioElectron } from './lib/schermo-virtuale.mjs';
import { datiWorker } from './lib/dati-worker.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OPENROUTER_MODELLI = 'https://openrouter.ai/api/v1/models';
const TETTO_CHIAMATA_MS = 120_000;
const GIUDICE_PER_VOLTA = 40;

// La libreria del ramo; `proposte` (chiave → interno dello svg) sostituisce o aggiunge disegni solo per questa corsa.
function caricaDalRamo(proposte = new Map()) {
  globalThis.self = globalThis;
  for (const m of ['i18n', 'icons', 'disposizioneIcone']) require(join(ROOT, 'src', 'shared', `${m}.js`));
  const { wrap } = globalThis.SN_ICONS_UTIL;
  const ICONS = { ...globalThis.SN_ICONS };
  for (const [k, interno] of proposte) ICONS[k] = (size) => wrap(interno, { size });
  return { ICONS, D: globalThis.SN_DISPOSIZIONE_ICONE, I18n: globalThis.SN_I18N };
}

const proposteDi = (o) => (o.proposte ? leggiProposte(readFileSync(resolve(o.proposte), 'utf8')) : new Map());

// Gli stessi moduli com'erano a una revisione di git, in un contesto a parte.
function caricaDaRevisione(rev) {
  const ctx = { console };
  ctx.globalThis = ctx; ctx.self = ctx; ctx.window = ctx;
  vm.createContext(ctx);
  for (const m of ['icons', 'appDiFilo', 'disposizioneIcone']) {
    const r = spawnSync('git', ['show', `${rev}:src/shared/${m}.js`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
    // Alle revisioni di prima i nomi delle app stavano dentro disposizioneIcone.
    if (r.status !== 0 && m === 'appDiFilo') continue;
    if (r.status !== 0) throw new Error(`git show ${rev}:src/shared/${m}.js: ${String(r.stderr).trim()}`);
    vm.runInContext(r.stdout, ctx, { filename: `${rev}:${m}.js` });
  }
  return { ICONS: ctx.SN_ICONS, D: ctx.SN_DISPOSIZIONE_ICONE };
}

const chiaviDi = (ICONS) => Object.keys(ICONS).filter((k) => typeof ICONS[k] === 'function');
const svgDi = (ICONS, k, px = 48) => { try { return ICONS[k](px); } catch (_) { return ''; } };

// I PNG li fa un Electron a parte, fuori schermo (su Linux senza schermo con xvfb, come gli altri comandi).
function fotografa(voci, cartella) {
  const lavoro = join(cartella, 'lavoro-foto.json');
  writeFileSync(lavoro, JSON.stringify(voci));
  const electron = require('electron');
  const l = preparaLancioElectron(electron, [join(ROOT, 'scripts', 'lib', 'rendi-icone-electron.cjs'), lavoro], { worker: datiWorker({ root: ROOT }) });
  if (!l.ok) throw new Error(l.motivo);
  const r = spawnSync(l.cmd, l.args, { env: l.env || process.env, encoding: 'utf8', timeout: 5 * 60_000 });
  if (r.status !== 0) throw new Error(`le fotografie non sono riuscite (${r.status ?? r.signal}): ${String(r.stderr || r.error || '').trim().slice(-600)}`);
}

// Una domanda sola a un'istanza nuova di Claude Code (niente strumenti, niente memoria): ogni icona la vede da sola.
function chiedi(claude, modello, sistema, testo, immagine) {
  return new Promise((risolvi) => {
    const cwd = tmpdir();
    const [cmd, args] = /\.m?js$/.test(claude) ? [process.execPath, [claude, ...argomentiModello(modello, sistema)]] : [claude, argomentiModello(modello, sistema)];
    const figlio = spawn(cmd, args, { cwd, env: envFiglio(process.env, { cwd }), stdio: ['pipe', 'pipe', 'pipe'] });
    let fatto = false;
    let stderr = '';
    const fine = (v) => {
      if (fatto) return;
      fatto = true;
      clearTimeout(tetto);
      try { figlio.stdin.end(); } catch (_) {}
      setTimeout(() => { try { figlio.kill('SIGTERM'); } catch (_) {} }, 1500).unref();
      risolvi(v);
    };
    const tetto = setTimeout(() => fine({ errore: `nessuna risposta in ${TETTO_CHIAMATA_MS / 1000} s` }), TETTO_CHIAMATA_MS);
    createInterface({ input: figlio.stdout }).on('line', (riga) => {
      let j;
      try { j = JSON.parse(riga); } catch (_) { return; }
      if (j.type !== 'result') return;
      const servito = servitoDa(j.modelUsage);
      if (servito.violazione) fine({ errore: `modello fuori politica: ${servito.violazione}`, fuoriPolitica: true });
      else if (j.is_error) fine({ errore: String(j.result || j.subtype).slice(0, 300) });
      else fine({ testo: String(j.result || ''), costo: Number(j.total_cost_usd) || 0, uso: Object.values(j.modelUsage || {})[0] || null, servito });
    });
    figlio.stderr.on('data', (b) => { stderr = (stderr + b).slice(-1500); });
    figlio.on('error', (e) => fine({ errore: `il modello non parte: ${e.message}` }));
    figlio.on('exit', (c) => fine({ errore: `il modello è uscito (${c})${stderr.trim() ? `: ${stderr.trim()}` : ''}` }));
    const content = [{ type: 'text', text: testo }];
    if (immagine) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: readFileSync(immagine).toString('base64') } });
    figlio.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n`);
  });
}

async function aGruppi(voci, quanti, fai) {
  const out = new Array(voci.length);
  let prossimo = 0;
  await Promise.all(Array.from({ length: Math.min(quanti, voci.length) }, async () => {
    while (prossimo < voci.length) { const i = prossimo++; out[i] = await fai(voci[i], i); }
  }));
  return out;
}

async function prezziLetti(canonico) {
  try {
    const res = await fetch(OPENROUTER_MODELLI, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return { errore: `OpenRouter ha risposto ${res.status}` };
    const id = idOpenRouter(canonico);
    const prezzi = prezziDa(await res.json(), id);
    return prezzi ? { id, prezzi } : { errore: `${id} non è nella lista di OpenRouter` };
  } catch (e) { return { errore: `prezzi non letti: ${e.message}` }; }
}

function primaDopo(rev, out, proposte) {
  const nuovo = caricaDalRamo();
  const vecchio = caricaDaRevisione(rev);
  const nomiDi = (D, k) => Object.values(D.VERBI || {}).filter((v) => v.icona === k).map((v) => v.nome);
  const voci = [];
  for (const k of chiaviDi(nuovo.ICONS)) {
    const prima = vecchio.ICONS[k] ? svgDi(vecchio.ICONS, k) : '';
    const dopo = svgDi(nuovo.ICONS, k);
    if (prima !== dopo) voci.push({ titolo: [k, ...nomiDi(nuovo.D, k)].join(' · '), prima, dopo });
  }
  // Le azioni che hanno cambiato icona senza che cambiasse un disegno.
  for (const [id, v] of Object.entries(nuovo.D.VERBI)) {
    const w = vecchio.D.VERBI && vecchio.D.VERBI[id];
    if (w && w.icona !== v.icona) voci.push({ titolo: `${v.nome}: ${w.icona} → ${v.icona}`, prima: svgDi(vecchio.ICONS, w.icona), dopo: svgDi(nuovo.ICONS, v.icona) });
  }
  if (voci.length) voci.unshift({ intestazione: `Cambiate da ${rev}` });
  if (proposte.size) {
    const conProposte = caricaDalRamo(proposte);
    voci.push({ intestazione: 'Proposte', prima: 'Oggi', dopo: 'Proposta' });
    for (const k of proposte.keys()) voci.push({ titolo: [k, ...nomiDi(nuovo.D, k)].join(' · '), prima: nuovo.ICONS[k] ? svgDi(nuovo.ICONS, k) : '', dopo: svgDi(conProposte.ICONS, k) });
  }
  if (!voci.length) { console.log(`Nessuna icona cambiata rispetto a ${rev}.`); return 0; }
  const file = join(out, 'prima-dopo.png');
  fotografa([{ ...tavolaPrimaDopo(voci), file }], out);
  console.log(`Confronto: ${relative(process.cwd(), file) || file}`);
  for (const v of voci) console.log(v.intestazione ? `${v.intestazione}:` : `- ${v.titolo}`);
  return 0;
}

async function run() {
  const a = leggiArgomenti(process.argv.slice(2));
  if (!a.ok) { console.error(`${a.errore ? `${a.errore}\n\n` : ''}${USO}`); return a.errore ? 2 : 0; }
  const o = a.opzioni;
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const out = o.out ? resolve(o.out) : join(ROOT, 'tests', 'agent', '.out', `icone-alla-cieca-${ts}`);
  mkdirSync(join(out, 'tavole'), { recursive: true });
  let proposte;
  try { proposte = proposteDi(o); } catch (e) { console.error(e.message); return 2; }
  if (o.primaDopo) return primaDopo(o.primaDopo, out, proposte);

  const claude = trovaClaude();
  if (!claude) { console.error('Claude Code non si trova (PATH o FILO_CLAUDE_BIN): senza, il modello non parte.'); return 3; }
  const { ICONS, D, I18n } = caricaDalRamo(proposte);
  const tutte = chiaviDi(ICONS);
  const ignote = o.icone.filter((k) => !tutte.includes(k));
  if (ignote.length) { console.error(`Icone che non esistono: ${ignote.join(', ')}`); return 2; }
  const chiavi = o.icone.length ? o.icone : tutte;
  const concetti = concettiDalRegistro(readFileSync(join(ROOT, 'src', 'styles', 'ICONS.md'), 'utf8'));
  const etichetta = (k) => { try { return I18n && I18n.t ? I18n.t(k) : k; } catch (_) { return k; } };
  const attesi = nomiAttesi({ chiavi: tutte, verbi: D.VERBI, iconeBarra: D.ICONE, etichetta, concetti });
  const menu = o.giro === 'icone' ? [] : menuDaProvare({ contesti: D.CONTESTI, verbi: D.VERBI, iconeBarra: D.ICONE, predefinita: D.DEFAULT })
    .filter((m) => !o.icone.length || m.icone.some((k) => o.icone.includes(k)));
  const giroIcone = o.giro === 'menu' ? [] : chiavi;

  // Le tavole, tutte in un Electron solo.
  const foto = [
    ...giroIcone.map((k) => ({ ...tavolaIcona(svgDi(ICONS, k)), file: join(out, 'tavole', `icona-${k}.png`) })),
    ...menu.map((m) => ({ ...tavolaMenu(m.icone.map((k) => svgDi(ICONS, k))), file: join(out, 'tavole', `menu-${m.id.replace(/\W/g, '_')}.png`) })),
  ];
  fotografa(foto, out);
  console.log(`${foto.length} tavole in ${relative(process.cwd(), join(out, 'tavole'))}`);

  const chiamate = giroIcone.length + menu.length + Math.ceil(giroIcone.length / GIUDICE_PER_VOLTA);
  let costo = 0;
  let servito = null;
  let fermo = '';
  const conta = (r) => { costo += r.costo || 0; if (r.servito) servito = r.servito; if (r.fuoriPolitica) fermo = r.errore; return r; };

  // La prima chiamata dà il modello vero e il suo consumo: la stima della corsa coi prezzi letti adesso.
  const primaVoce = giroIcone.length ? { k: giroIcone[0], file: join(out, 'tavole', `icona-${giroIcone[0]}.png`), sistema: SISTEMA_CIECO, testo: 'Cosa fa questo tasto?' }
    : { k: menu[0].id, file: join(out, 'tavole', `menu-${menu[0].id.replace(/\W/g, '_')}.png`), sistema: SISTEMA_MENU, testo: `Le icone di ${menu[0].titolo}.` };
  const prima = conta(await chiedi(claude, o.modello, primaVoce.sistema, primaVoce.testo, primaVoce.file));
  if (prima.errore) { console.error(`Il modello non risponde: ${prima.errore}`); return 3; }
  const canonico = (prima.servito && prima.servito.modelli[0]) || o.modello;
  const letti = await prezziLetti(canonico);
  const stima = letti.prezzi ? stimaCosto({ uso: prima.uso, prezzi: letti.prezzi, chiamate }) : null;
  const rigaStima = stima
    ? `Modello ${canonico}, servito da ${prima.servito.fornitore}. Prezzi di adesso (${letti.id}, OpenRouter): ingresso ${letti.prezzi.ingresso.toFixed(2)} $, uscita ${letti.prezzi.uscita.toFixed(2)} $ per milione. Stima della corsa: ${chiamate} chiamate, circa ${stima.totale.toFixed(4)} $ (${stima.una.toFixed(5)} $ l'una).`
    : `Modello ${canonico}, servito da ${prima.servito.fornitore}. Stima non fatta: ${letti.errore}.`;
  console.log(rigaStima);
  if (o.soloStima) return 0;

  const esitiIcone = await aGruppi(giroIcone, o.paralleli, async (k, i) => {
    const r = i === 0 && primaVoce.sistema === SISTEMA_CIECO ? prima : (fermo ? { errore: fermo } : conta(await chiedi(claude, o.modello, SISTEMA_CIECO, 'Cosa fa questo tasto?', join(out, 'tavole', `icona-${k}.png`))));
    const letta = r.errore ? { ok: false, errore: r.errore } : leggiCieca(r.testo);
    const v = { id: k, atteso: attesa(attesi.get(k) || {}, k), ...(letta.ok ? letta : { errore: letta.errore }) };
    console.log(`[icona] ${k}: ${v.errore ? `errore, ${v.errore}` : v.azione}`);
    return v;
  });

  // Il giudice vede solo i testi: l'azione vera e quello che è stato capito.
  const daGiudicare = esitiIcone.filter((v) => !v.errore);
  for (let i = 0; i < daGiudicare.length && !fermo; i += GIUDICE_PER_VOLTA) {
    const gruppo = daGiudicare.slice(i, i + GIUDICE_PER_VOLTA);
    const r = conta(await chiedi(claude, o.modello, SISTEMA_GIUDICE, messaggioGiudice(gruppo), null));
    const giudizi = r.errore ? new Map() : leggiGiudizio(r.testo);
    for (const v of gruppo) Object.assign(v, giudizi.get(v.id) || {});
  }

  const esitiMenu = await aGruppi(menu, o.paralleli, async (m, i) => {
    const r = !giroIcone.length && i === 0 ? prima : (fermo ? { errore: fermo } : conta(await chiedi(claude, o.modello, SISTEMA_MENU, `Le icone di ${m.titolo}.`, join(out, 'tavole', `menu-${m.id.replace(/\W/g, '_')}.png`))));
    const letta = r.errore ? { ok: false, errore: r.errore } : leggiCoppie(r.testo, m.icone);
    return { id: m.id, titolo: m.titolo, icone: m.icone, ...(letta.ok ? { coppie: letta.coppie } : { errore: letta.errore }) };
  });

  const testo = elenco({ icone: esitiIcone, menu: esitiMenu });
  const testa = `# Prova alla cieca delle icone\n\n${rigaStima}\nCosto dichiarato da Claude Code: ${costo.toFixed(4)} $.${fermo ? `\n\n**Fermata**: ${fermo}` : ''}\n\n`;
  writeFileSync(join(out, 'esito.md'), `${testa}${testo}`);
  writeFileSync(join(out, 'esito.json'), `${JSON.stringify({ modello: canonico, servito, stima, costo, icone: esitiIcone, menu: esitiMenu }, null, 2)}\n`);
  console.log(`\n${testo}\nCosto dichiarato: ${costo.toFixed(4)} $. Elenco: ${relative(process.cwd(), join(out, 'esito.md'))}`);
  return fermo ? 3 : 0;
}

run().then((c) => process.exit(c), (e) => { console.error(e && e.stack ? e.stack : e); process.exit(3); });
