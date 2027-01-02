// Cosa aggiornare fra le librerie di altri, e il package.json e il lock che ne escono (#4394). npm rifà solo il lock: in
// questa parte non gira nessun codice delle librerie. Regole: src/shared/librerie.js; prove: tests/unit/librerie.test.mjs.

import { execFile } from './lanci-nascosti.cjs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { chiedi } from './commitGithub.mjs';

const require = createRequire(import.meta.url);
require('../../src/shared/librerie.js');
export const L = globalThis.SN_LIBRERIE;

const CAMPI = ['dependencies', 'devDependencies'];
const json = (o) => `${JSON.stringify(o, null, 2)}\n`;
const copia = (o) => structuredClone(o);

/** Il semver di npm stesso: qui node_modules non c'è, perché niente di altri si installa accanto ai segreti. */
export function semverDiNpm() {
  const npm = process.env.npm_execpath || join(dirname(realpathSync(process.execPath)), '..', 'lib', 'node_modules', 'npm', 'package.json');
  try { return createRequire(npm)('semver'); } catch { return require('semver'); }
}

/** JSON dai registri pubblici: con `corpo` è una POST. Il token va solo a GitHub. */
export async function leggi(url, corpo) {
  const gh = url.startsWith('https://api.github.com/') && process.env.GH_TOKEN;
  const r = await chiedi(url, {
    method: corpo ? 'POST' : 'GET', body: corpo ? JSON.stringify(corpo) : undefined,
    headers: { ...(corpo ? { 'content-type': 'application/json' } : {}), ...(gh ? { authorization: `Bearer ${gh}` } : {}) },
  });
  if (!r.ok) throw new Error(`${new URL(url).host} ha risposto ${r.status}`);
  return r.json();
}

/** L'impronta, nella forma del lock, dei byte che stanno all'indirizzo del nostro 7-Zip. */
export async function improntaSetteZip({ resolved }) {
  const r = await chiedi(resolved);
  return r.ok ? `sha512-${createHash('sha512').update(Buffer.from(await r.arrayBuffer())).digest('base64')}` : '';
}

/** npm rifà il lock di { pkg, lock } in una cartella a parte, senza scaricare né lanciare niente, e senza i nostri token. */
async function conNpm({ pkg, lock }, argomenti, adesso) {
  const dir = mkdtempSync(join(tmpdir(), 'filo-librerie-'));
  try {
    writeFileSync(join(dir, 'package.json'), json(pkg));
    writeFileSync(join(dir, 'package-lock.json'), json(lock));
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/TOKEN|PASSPHRASE|SECRET|^npm_|^GITHUB_|^ACTIONS_/i.test(k)));
    const prima = new Date(adesso - L.GIORNI_ATTESA * 86400000).toISOString();
    await new Promise((ok, ko) => {
      execFile('npm', [...argomenti, '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund', `--before=${prima}`],
        { cwd: dir, env, timeout: 600_000, maxBuffer: 32 * 1024 * 1024, shell: process.platform === 'win32' },
        (e, _out, err) => {
          if (!e) { ok(); return; }
          const [, nome, chiesto] = /No matching version found for (@?[^@\s]+)@(.+?) with a date before/.exec(String(err)) || [];
          const no = new Error((/npm error code (\w+)/.exec(String(err)) || [])[1] || 'npm non ha rifatto il lock');
          ko(Object.assign(no, nome ? { giovane: { nome, chiesto } } : {}));
        });
    });
    return { pkg, lock: JSON.parse(readFileSync(join(dir, 'package-lock.json'), 'utf8')) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const diretta = (pkg, nome) => CAMPI.find((c) => pkg[c]?.[nome]);
const coppie = (lock) => [...new Set(L.copie(lock).filter((c) => c.nome !== L.SETTE_ZIP).map((c) => `${c.nome}@${c.versione}`))]
  .map((k) => [k.slice(0, k.lastIndexOf('@')), k.slice(k.lastIndexOf('@') + 1)]);

/**
 * Dove andare da `versione`, che un avviso tocca: la più piccola fra le `corrette` dichiarate dagli avvisi, o la più piccola
 * sana uscita da sette giorni. → { versione } | { attesa: testo } se c'è ma è troppo giovane | null se non esiste. PURA.
 */
export function versioneCorretta(versione, scheda, avvisi, { corrette, adesso, semver }) {
  const sane = Object.keys(scheda.versions || {})
    .filter((v) => semver.valid(v) && !semver.prerelease(v) && semver.gt(v, versione) && !avvisi.some((a) => semver.satisfies(v, a.vulnerable_versions)))
    .sort(semver.compare);
  const v = sane.find((x) => corrette.includes(x)) || sane.find((x) => L.matura(scheda.time?.[x], adesso));
  if (v) return { versione: v };
  const dal = sane.map((x) => L.entraDal(scheda.time?.[x])).filter(Boolean).sort()[0];
  return dal ? { attesa: `nessun avviso indica come corretta una delle versioni sane, e sono uscite da poco: possono entrare dal ${dal}` } : null;
}

/**
 * La stabile più alta sopra `ora` uscita da almeno sette giorni, non oltre `latest`, né ritirata, né toccata da uno degli
 * `avvisi`, sotto `sotto`. `tipo`: 'ordinario' resta nella stessa major, 'major' ne esce. null: in pari. PURA.
 */
export function ultimaMatura(scheda, { ora, tipo, adesso, semver, sotto = '', avvisi = [] }) {
  const latest = scheda['dist-tags']?.latest;
  return Object.keys(scheda.versions || {})
    .filter((v) => semver.valid(v) && !semver.prerelease(v) && !scheda.versions[v].deprecated && L.matura(scheda.time?.[v], adesso)
      && !avvisi.some((a) => semver.satisfies(v, a.vulnerable_versions))
      && semver.gt(v, ora) && (semver.major(v) === semver.major(ora)) === (tipo === 'ordinario')
      && (!latest || semver.lte(v, latest)) && (!sotto || semver.lt(v, sotto)))
    .sort(semver.rcompare)[0] || null;
}

const scheda = (nome) => leggi(L.REGISTRO + nome.replace('/', '%2f'));
const installata = (lock, nome) => lock.packages[`node_modules/${nome}`]?.version || '';

/** I no del giudizio che hanno un esito loro; ogni altro è un aggiornamento non riuscito. */
const ESITI = { niente: 'niente', troppo_giovane: 'attesa', libreria_nuova: 'libreria_nuova' };

/** npm non compone il lock: una libreria ancora nei sette giorni si aspetta, il resto lo guarda qualcuno. */
async function fermata(e, { adesso, semver }) {
  if (e.giovane) {
    const { nome, chiesto } = e.giovane;
    const { time = {}, versions = {} } = await scheda(nome);
    const uscite = Object.keys(versions).filter((v) => semver.satisfies(v, chiesto)).map((v) => time[v]);
    const dal = uscite.some((q) => L.matura(q, adesso)) ? '' : uscite.map(L.entraDal).filter(Boolean).sort()[0];
    if (dal) return { esito: 'attesa', dettaglio: `serve ${nome} ${chiesto}, uscita da poco: può entrare dal ${dal}` };
  }
  return { esito: 'non_riuscita', dettaglio: `npm non compone il lock (${e.message})` };
}

/**
 * I candidati di oggi, gli avvisi per primi: [{ nome, tipo: 'avviso'|'ordinario'|'major'|'indirette'|'android' }]. `setteZip`: la
 * versione di 7-Zip da costruire, '' se siamo in pari.
 */
export async function elenco({ pkg, lock, ferme, adesso, semver }) {
  const male = await L.avvisi(coppie(lock), leggi, Object.keys(ferme.avvisiAccettati));
  const rotte = [...new Set([...male.keys()].map((k) => k.slice(0, k.lastIndexOf('@'))))].sort();
  const voci = rotte.map((nome) => ({ nome, tipo: 'avviso' }));
  for (const nome of CAMPI.flatMap((c) => Object.keys(pkg[c] || {}))) {
    if (rotte.includes(nome) || nome === L.SETTE_ZIP) continue;
    const s = await scheda(nome);
    // La major a parte: se rompe le prove e resta in attesa, le correzioni della major di adesso continuano ad arrivare.
    for (const tipo of ['ordinario', 'major']) {
      if (ultimaMatura(s, { ora: installata(lock, nome), tipo, adesso, semver, sotto: ferme.ferme[nome]?.sotto })) voci.push({ nome, tipo });
    }
  }
  voci.push({ nome: 'indirette', tipo: 'indirette' }, { nome: 'android', tipo: 'android' });
  const sz = await setteZipNuovo(installata(lock, L.SETTE_ZIP), adesso, ferme);
  if (sz) voci.push({ nome: L.SETTE_ZIP, tipo: sz.tipo });
  return { voci, setteZip: sz?.versione || '' };
}

/**
 * La versione ufficiale di 7-Zip da prendere. null: in pari, o la sola sana è troppo giovane. Con una falla nota e nessuna
 * correzione, `versione` è ''.
 */
async function setteZipNuovo(ora, adesso, ferme) {
  const uscite = (await leggi('https://api.github.com/repos/ip7z/7zip/releases?per_page=50'))
    .filter((r) => !r.draft && !r.prerelease && /^\d\d\.\d\d$/.test(r.tag_name) && !(r.tag_name >= (ferme.ferme[L.SETTE_ZIP]?.sotto || '99.99')))
    .map((r) => ({ v: r.tag_name, quando: r.published_at })).sort((a, b) => a.v.localeCompare(b.v));
  const accettati = Object.keys(ferme.avvisiAccettati);
  const dopo = uscite.filter((u) => u.v > L.ufficiale(ora));
  const oggi = await L.fattiSetteZip(ora, leggi, accettati);
  if (oggi.vulnerabile) {
    const posto = (u) => (oggi.corrette.includes(u.v) ? 0 : (L.matura(u.quando, adesso) ? 1 : 2));
    for (const u of dopo.sort((a, b) => posto(a) - posto(b))) {
      if (!(await L.fattiSetteZip(u.v, leggi, accettati)).vulnerabile) return posto(u) < 2 ? { tipo: 'avviso', versione: u.v } : null;
    }
    return { tipo: 'avviso', versione: '' };
  }
  for (const u of dopo.filter((x) => L.matura(x.quando, adesso)).reverse()) {
    if (!(await L.fattiSetteZip(u.v, leggi, accettati)).vulnerabile) return { tipo: 'ordinario', versione: u.v };
  }
  return null;
}

/** La deroga di package.json che vale per chi chiede `nome` all'intervallo `chiesto`, o null. */
function deroga(pkg, nome, chiesto, semver) {
  return Object.keys(pkg.overrides || {}).find((k) => k.startsWith(`${nome}@`) && semver.validRange(chiesto)
    && semver.intersects(chiesto, k.slice(nome.length + 1))) || null;
}

/** package.json e lock con ogni copia vulnerabile di `nome` alla sua versione corretta, o `{ attesa }` o null come `versioneCorretta`. PURA. */
export function correggi({ pkg, lock }, nome, { rotte, schedaDi, avvisi, corrette, adesso, semver }) {
  const p = copia(pkg);
  const l = copia(lock);
  for (const c of L.copie(lock).filter((x) => x.nome === nome && rotte.includes(x.versione))) {
    const scelta = versioneCorretta(c.versione, schedaDi, avvisi, { corrette, adesso, semver });
    if (!scelta || scelta.attesa) return scelta;
    const F = scelta.versione;
    const m = schedaDi.versions[F];
    const { dev, optional, devOptional, peer } = lock.packages[c.percorso];
    l.packages[c.percorso] = JSON.parse(JSON.stringify({
      version: F, resolved: m.dist.tarball, integrity: m.dist.integrity, dev, optional, devOptional, peer, license: m.license,
      dependencies: m.dependencies, optionalDependencies: m.optionalDependencies, peerDependencies: m.peerDependencies,
      peerDependenciesMeta: m.peerDependenciesMeta, bin: m.bin, engines: m.engines, os: m.os, cpu: m.cpu,
      hasInstallScript: m.hasInstallScript || undefined,
    }));
    const campo = diretta(p, nome);
    if (campo && c.percorso === `node_modules/${nome}`) p[campo][nome] = (p[campo][nome].startsWith('^') ? '^' : '') + F;
    // Chi la chiede a un intervallo che la corretta non soddisfa la riceve con una deroga, come le altre di package.json.
    for (const v of Object.values(lock.packages)) {
      const chiesto = v === lock.packages[''] ? '' : (v.dependencies?.[nome] || v.optionalDependencies?.[nome]);
      if (!chiesto) continue;
      const k = deroga(p, nome, chiesto, semver);
      const vale = k ? p.overrides[k] : chiesto;
      if (semver.satisfies(c.versione, vale) && !semver.satisfies(F, vale)) p.overrides = { ...p.overrides, [k || `${nome}@${chiesto}`]: `^${F}` };
    }
  }
  for (const campo of CAMPI) if (p[campo]) l.packages[''][campo] = p[campo];
  return { pkg: p, lock: l };
}

/**
 * L'aggiornamento di un candidato, giudicato. → { esito, nome, prima, versione, avvisi, dettaglio, pkg?, lock? }, con esito
 * pronta | niente | attesa (entra da sola fra qualche giorno) | libreria_nuova | senza_correzione | non_riuscita. `fuori`: per
 * le indirette, chi è rimasto indietro con un motivo che qualcuno deve guardare. `voce.corrette`: le versioni corrette già
 * note a chi chiede, che altrimenti si domandano agli avvisi di GitHub.
 */
export async function prepara(voce, { pkg, lock, ferme, adesso, semver, urlSetteZip = '' }) {
  const { nome, tipo } = voce;
  const accettati = Object.keys(ferme.avvisiAccettati);
  const indicate = {};
  const giudizio = async (dopo) => {
    const { cambiate, problemi, nuove } = L.confronta(lock, dopo.lock);
    // Ciò che si ferma comunque non si va a chiedere ai registri.
    const fatti = problemi.length || nuove.length ? () => null : await L.raccogli(cambiate, leggi, { improntaSetteZip, accettati, indicate, adesso });
    return L.giudica({ primaPkg: pkg, dopoPkg: dopo.pkg, primaLock: lock, dopoLock: dopo.lock, fatti, adesso });
  };
  if (tipo === 'indirette') return indirette({ pkg, lock, ferme, adesso, semver, giudizio, accettati });

  const base = { nome, prima: [...new Set(L.copie(lock).filter((c) => c.nome === nome).map((c) => c.versione))], versione: '', avvisi: [], dettaglio: '' };
  const avvisiDi = async (s) => ((await leggi(`${L.REGISTRO}-/npm/v1/security/advisories/bulk`, { [nome]: Object.keys(s.versions).filter((v) => semver.valid(v)) }))[nome] || [])
    .filter((a) => !accettati.includes(L.idAvviso(a)));
  let chiesto = null;
  let comando = ['install'];
  if (nome === L.SETTE_ZIP) {
    if (tipo === 'avviso') base.avvisi = (await L.fattiSetteZip(installata(lock, nome), leggi, accettati)).avvisi;
    if (!urlSetteZip) return { ...base, esito: voce.costruita === false ? 'non_riuscita' : 'senza_correzione', dettaglio: voce.costruita === false ? 'la ricetta non costruisce la versione nuova, o il suo nome nel ramo `filo-7-zip` è già preso da un file diverso (lo dice il registro della corsa)' : '' };
    chiesto = { pkg: copia(pkg), lock };
    chiesto.pkg.dependencies[nome] = urlSetteZip;
  } else if (tipo === 'avviso') {
    const s = await scheda(nome);
    const note = await avvisiDi(s);
    const rotte = base.prima.filter((v) => note.some((a) => semver.satisfies(v, a.vulnerable_versions)));
    if (!rotte.length) return { ...base, esito: 'niente' };
    base.avvisi = note.filter((a) => rotte.some((v) => semver.satisfies(v, a.vulnerable_versions))).map(L.idAvviso);
    indicate[nome] = voce.corrette || await L.corrette(nome, base.avvisi, leggi, accettati);
    chiesto = correggi({ pkg, lock }, nome, { rotte, schedaDi: s, avvisi: note, corrette: indicate[nome], adesso, semver });
    if (!chiesto) return { ...base, esito: 'senza_correzione' };
    if (chiesto.attesa) return { ...base, esito: 'attesa', dettaglio: chiesto.attesa };
  } else if (!diretta(pkg, nome)) {
    // Un'indiretta rimasta fuori dal gruppo perché porta una libreria nuova: la chiede chi ne ripara il lavoro.
    chiesto = { pkg, lock };
    comando = ['update', nome];
  } else {
    const s = await scheda(nome);
    const fra = { ora: installata(lock, nome), tipo, adesso, semver, sotto: ferme.ferme[nome]?.sotto };
    const alta = ultimaMatura(s, fra);
    const v = alta && ultimaMatura(s, { ...fra, avvisi: await avvisiDi(s) });
    if (!v) return { ...base, ...(alta ? { esito: 'attesa', dettaglio: `${nome} ${alta} ha un difetto di sicurezza noto, e una versione nuova sana non c'è ancora` } : { esito: 'niente' }) };
    chiesto = { pkg: copia(pkg), lock };
    chiesto.pkg[diretta(pkg, nome)][nome] = v;
  }
  let dopo;
  try { dopo = await conNpm(chiesto, comando, adesso); } catch (e) { return { ...base, ...(await fermata(e, { adesso, semver })) }; }
  const campo = diretta(pkg, nome);
  // A npm si chiede la versione esatta: con l'intervallo prenderebbe la più alta, anche se un avviso la tocca.
  if (campo && pkg[campo][nome].startsWith('^') && semver.valid(dopo.pkg[campo][nome])) {
    dopo.pkg[campo][nome] = `^${dopo.pkg[campo][nome]}`;
    dopo.lock.packages[''][campo][nome] = dopo.pkg[campo][nome];
  }
  base.versione = [...new Set(L.copie(dopo.lock).filter((c) => c.nome === nome).map((c) => c.versione))].join(', ');
  const g = await giudizio(dopo);
  // Coi file lo stesso: col sì dell'owner, `--scrivi` la applica.
  if (g.motivo === 'libreria_nuova') return { ...base, ...dopo, esito: g.motivo, dettaglio: g.dettaglio };
  // Il difetto è della versione nuova, o di chi porta con sé: si resta su quella di oggi, che è sana, finché non è corretto.
  if (g.motivo === 'vulnerabile' && tipo !== 'avviso') return { ...base, esito: 'attesa', dettaglio: g.dettaglio };
  if (!g.ok) return { ...base, esito: ESITI[g.motivo] || 'non_riuscita', dettaglio: g.dettaglio };
  if (tipo === 'avviso' && nome !== L.SETTE_ZIP && (await L.avvisi(coppie(dopo.lock).filter(([n]) => n === nome), leggi, accettati)).size) {
    return { ...base, esito: 'non_riuscita', dettaglio: 'una copia resta alla versione col difetto' };
  }
  return { ...base, ...dopo, esito: 'pronta', cambiate: g.cambiate.length };
}

/** Chi non è una dipendenza diretta, tutto insieme: dentro gli intervalli già chiesti, e senza chi fermerebbe gli altri. */
async function indirette({ pkg, lock, ferme, adesso, semver, giudizio, accettati }) {
  const rotte = new Set([...(await L.avvisi(coppie(lock), leggi, accettati)).keys()].map((k) => k.slice(0, k.lastIndexOf('@'))));
  const esclusi = new Set([...rotte, ...Object.keys(ferme.ferme), ...CAMPI.flatMap((c) => Object.keys(pkg[c] || {}))]);
  const fuori = [];
  const base = { nome: 'indirette', prima: [], versione: '', avvisi: [], dettaglio: '', fuori };
  for (let giro = 0; giro < 30; giro += 1) {
    const nomi = [...new Set(L.copie(lock).map((c) => c.nome))].filter((n) => !esclusi.has(n));
    let dopo;
    try { dopo = await conNpm({ pkg, lock }, ['update', ...nomi], adesso); } catch (e) {
      // Chi vuole una versione presa per un avviso non ne accetta una di prima: quella resta com'è, le altre vanno avanti.
      if (e.giovane && !esclusi.has(e.giovane.nome)) { esclusi.add(e.giovane.nome); continue; }
      return { ...base, ...(await fermata(e, { adesso, semver })) };
    }
    const { cambiate, nuove } = L.confronta(lock, dopo.lock);
    // Una versione presa per un avviso prima dei sette giorni: npm la riporterebbe indietro.
    const indietro = cambiate.filter((c) => c.prima.length && c.prima.every((v) => semver.lt(c.versione, v))).map((c) => c.nome);
    const portano = nuove.flatMap((n) => cambiate.filter((c) => L.copie(dopo.lock).some((x) => x.nome === c.nome && x.versione === c.versione
      && [dopo.lock.packages[x.percorso].dependencies, dopo.lock.packages[x.percorso].optionalDependencies, dopo.lock.packages[x.percorso].peerDependencies].some((d) => d?.[n])) && !nuove.includes(c.nome))
      .map((c) => ({ nome: c.nome, versione: c.versione, prima: c.prima, esito: 'libreria_nuova', dettaglio: n, avvisi: [] })));
    if (indietro.length || portano.length) {
      for (const n of indietro) esclusi.add(n);
      for (const x of portano) { if (!esclusi.has(x.nome)) fuori.push(x); esclusi.add(x.nome); }
      continue;
    }
    const g = await giudizio(dopo);
    if (g.ok) return { ...base, ...dopo, esito: 'pronta', cambiate: g.cambiate.length, versione: g.cambiate.map((c) => `${c.nome} ${c.versione}`).join(', ') };
    if (g.motivo === 'niente') return { ...base, esito: 'niente' };
    if (!g.nome || esclusi.has(g.nome)) return { ...base, esito: ESITI[g.motivo] || 'non_riuscita', dettaglio: g.dettaglio };
    // Una versione troppo giovane o con un difetto si aspetta; il resto da sé non si sistema, e vuole un lavoro.
    const c = cambiate.find((x) => x.nome === g.nome);
    if (g.motivo === 'fuori_regola') fuori.push({ nome: g.nome, versione: c?.versione || '', prima: c?.prima || [], esito: 'non_riuscita', dettaglio: g.dettaglio, avvisi: [] });
    esclusi.add(g.nome);
  }
  return { ...base, esito: 'non_riuscita', dettaglio: 'troppe librerie da lasciare indietro' };
}
