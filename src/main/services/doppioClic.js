// Chi apre ogni tipo di file col doppio clic, e come farne Filo (#4487): lo stato per Preferenze, la scelta, la proposta
// che compare una volta sola, e l'apertura di un file fuori da Filo quando il suo programma è Filo. Su Windows sceglie
// solo l'utente, nella pagina del sistema; su Mac e Linux un programma può chiederlo. I tipi: src/shared/tipiDiFile.js.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Codice = require('../associazioniCodice');
const Windows = require('./programmiWindows');

const CHIAVE = 'sn_doppio_clic'; // { proposta: true, precedenti: { famiglia: { mime o uti: programma } }, nomi: { famiglia: nome } (Windows) }
// Chi non ha ancora letto la proposta la ritrova in Preferenze: non serve che resti sopra la pagina.
const PROPOSTA_SEC = 30;
// Quanto si aspetta che l'utente torni dalla pagina di Windows.
const ATTESA_SCELTA_MS = 15 * 60_000;
// xdg-mime è uno script: lanciarne decine insieme rallenta tutto il computer.
const INSIEME = 8;

const T = () => globalThis.SN_TIPI_DI_FILE;
const electron = () => require('electron');
const storage = () => require('../shim/storage');

// Le prove non leggono e non cambiano il sistema di chi le lancia: dicono loro chi apre cosa, e cosa si sarebbe fatto
// finisce in `fatti`.
const prova = { programmi: null, piattaforma: null, fatti: [] };
const inProva = () => process.env.NODE_ENV === 'test';
const piattaforma = () => (inProva() && prova.piattaforma) || process.platform;

let coda = Promise.resolve();
function inFila(lavoro) {
  const giro = coda.then(lavoro);
  coda = giro.catch(() => {});
  return giro;
}
const leggiSalvato = async () => ((await storage().get([CHIAVE]))[CHIAVE]) || {};
const salva = async (parte) => storage().set({ [CHIAVE]: { ...(await leggiSalvato()), ...parte } });

// ── Chi apre cosa: { ext: { chi, nome, chiave } | null }, o null se il sistema non risponde ──────────────────────────

function eFilo(chi, p = piattaforma()) {
  const c = String(chi || '');
  if (p === 'win32') return /^Filo\./.test(c) || /^Applications\\Filo\.exe$/i.test(c);
  if (p === 'darwin') return c.toLowerCase() === Codice.BUNDLE;
  return /^(appimagekit_[^-]*-)?filo([-.].*)?\.desktop$/i.test(c);
}

const cartelleVoci = () => [Codice.datiLinux(),...(process.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':')]
  .filter((d) => d && path.isAbsolute(d)).map((d) => path.join(d, 'applications'));
const voceLinux = (id) => (/^[^/]+\.desktop$/.test(id) ? cartelleVoci().map((d) => path.join(d, id)).find((p) => fs.existsSync(p)) || null : null);
function nomeLinux(id) {
  try { return /^Name=(.+)$/m.exec(fs.readFileSync(voceLinux(id), 'utf8'))[1].trim(); } catch (_) { return id.replace(/\.desktop$/, ''); }
}
async function aGruppi(voci, fa) {
  const out = [];
  for (let i = 0; i < voci.length; i += INSIEME) out.push(...await Promise.all(voci.slice(i, i + INSIEME).map(fa)));
  return out;
}
// Prima `gio`, che risponde come i gestori dei file; dove non c'è, xdg-mime.
async function predefinitiLinux(mime) {
  for (const [cmd, args, leggi] of [
    ['gio', ['mime'], (s) => (/([^\s:/]+\.desktop)\s*$/.exec(s.split('\n')[0]) || [])[1]],
    ['xdg-mime', ['query', 'default'], (s) => s.trim()],
  ]) {
    const out = {};
    let risponde = false;
    await aGruppi(mime, async (m) => {
      const r = await Codice.esegui(cmd, [...args, m]);
      if (r.ok) risponde = true;
      out[m] = (r.ok && leggi(r.stdout)) || '';
    });
    if (risponde) return out;
  }
  return null;
}
// Gli altri programmi che il sistema offre per un tipo, nel suo ordine: { mime: [voci] }. `gio` scrive il predefinito, poi
// due elenchi rientrati: i registrati, e i consigliati, che vengono prima.
async function altriLinux(mime) {
  const out = {};
  await aGruppi(mime, async (m) => {
    const r = await Codice.esegui('gio', ['mime', m]);
    const elenchi = [];
    for (const riga of r.ok ? r.stdout.split('\n') : []) {
      if (/^\S/.test(riga)) elenchi.push([]);
      else if (elenchi.length && riga.trim()) elenchi[elenchi.length - 1].push(riga.trim());
    }
    out[m] = [...new Set(elenchi.reverse().flat())].filter((x) => x.endsWith('.desktop') && !eFilo(x, 'linux'));
  });
  return out;
}
async function programmiLinux(ext) {
  const di = await predefinitiLinux([...new Set(ext.map((e) => T().mimeDi(e)))]);
  return di && Object.fromEntries(ext.map((e) => {
    const chiave = T().mimeDi(e);
    return [e, di[chiave] ? { chi: di[chiave], nome: eFilo(di[chiave], 'linux') ? 'Filo' : nomeLinux(di[chiave]), chiave } : null];
  }));
}

const jxaLeggi = (ext) => `ObjC.import('CoreServices'); ObjC.import('AppKit');
const testo = (r) => (r ? ObjC.unwrap(ObjC.castRefToObject(r)) : null);
const out = {};
for (const e of ${JSON.stringify(ext)}) {
  const u = testo($.UTTypeCreatePreferredIdentifierForTag($('public.filename-extension'), $(e), $()));
  const chi = u ? testo($.LSCopyDefaultRoleHandlerForContentType($(u), ${Codice.RUOLI_TUTTI})) : null;
  let nome = chi;
  try { nome = ObjC.unwrap($.NSWorkspace.sharedWorkspace.URLForApplicationWithBundleIdentifier($(chi)).lastPathComponent).replace(/\\.app$/, ''); } catch (_) {}
  const altri = u ? $.LSCopyAllRoleHandlersForContentType($(u), ${Codice.RUOLI_TUTTI}) : null;
  out[e] = u ? { chi, nome, chiave: u, altri: altri ? ObjC.deepUnwrap(ObjC.castRefToObject(altri)) : [] } : null;
}
JSON.stringify(out);`;
async function programmiMac(ext) {
  const r = await Codice.esegui('osascript', ['-l', 'JavaScript', '-e', jxaLeggi(ext)]);
  try { return r.ok ? JSON.parse(r.stdout.trim()) : null; } catch (_) { return null; }
}

async function programmi(ext) {
  if (inProva()) return prova.programmi && Object.fromEntries(ext.map((e) => [e, prova.programmi[e] ? { chiave: T().mimeDi(e), ...prova.programmi[e] } : null]));
  const p = piattaforma();
  if (p === 'darwin') return programmiMac(ext);
  if (p === 'linux') return programmiLinux(ext);
  const di = p === 'win32' ? await Windows.programmi(ext) : null;
  return di && Object.fromEntries(ext.map((e) => [e, di[e] && { chi: di[e].progid, nome: eFilo(di[e].progid) ? 'Filo' : di[e].nome || di[e].progid }]));
}

// I programmi di una riga, il più usato per primo: [{ nome, filo, ext }]. I tipi che nessuno apre non contano.
function raccogli(ext, di) {
  const per = new Map();
  for (const e of ext) {
    const v = di[e];
    if (!v || !v.chi) continue;
    const filo = eFilo(v.chi);
    const k = filo ? 'Filo' : v.nome || v.chi;
    if (!per.has(k)) per.set(k, { nome: k, filo, ext: [] });
    per.get(k).ext.push(e);
  }
  return [...per.values()].sort((a, b) => b.ext.length - a.ext.length);
}

/** Le righe di Preferenze. `chi` null: il sistema non ha risposto. */
async function stato() {
  const di = await programmi(T().ESTENSIONI).catch(() => null);
  const dalSistema = piattaforma() === 'win32';
  const nomi = (dalSistema && (await leggiSalvato()).nomi) || {};
  return { ok: true, dalSistema, righe: T().RIGHE.map((r) => ({ id: r.id, chi: di ? raccogli(r.ext, di) : null, prima: nomi[r.id] || '' })) };
}

// ── La scelta ────────────────────────────────────────────────────────────────────────────────────────────────────────

const maiuscola = (s) => s[0].toUpperCase() + s.slice(1);
const cambiato = () => {
  try { require('./broadcast').broadcastToFiloPages({ type: globalThis.SN_MSG.MSG.DOPPIO_CLIC_CAMBIATO }); } catch (_) {}
};
function avviso(testo, { win = null, azioni, errore = '', durataSec = 8 } = {}) {
  try {
    return require('./avvisoFinestra').avvisoNellaFinestra(testo, { chiave: 'doppio-clic', durataSec, azioni, soloIn: win && !win.isDestroyed?.() ? win : null, ...(errore ? { errore } : { tipo: 'programma_predefinito' }) });
  } catch (_) { return false; }
}

// Su Mac e Linux: `lavoro` { chiave: programma }. I nomi vengono dal sistema o dall'elenco dei tipi, mai da una pagina.
async function assegna(lavoro) {
  const p = piattaforma();
  const voci = Object.entries(lavoro);
  if (!voci.length) return true;
  if (inProva()) { prova.fatti.push({ assegna: lavoro }); return true; }
  if (p === 'darwin') {
    const r = await Codice.esegui('osascript', ['-l', 'JavaScript', '-e', `ObjC.import('CoreServices');
let male = 0;
for (const [u, a] of ${JSON.stringify(voci)}) if ($.LSSetDefaultRoleHandlerForContentType($(u), ${Codice.RUOLI_TUTTI}, $(a)) !== 0) male += 1;
String(male);`]);
    return r.ok && r.stdout.trim() === '0';
  }
  const per = {};
  for (const [m, a] of voci) (per[a] = per[a] || []).push(m);
  for (const [a, mm] of Object.entries(per)) if (!(await Codice.esegui('xdg-mime', ['default', a, ...mm])).ok) return false;
  return true;
}
// Un tipo che prima non apriva nessuno: Filo se ne va, e non resta scritto niente.
async function liberaLinux(mime) {
  if (!mime.length) return;
  if (inProva()) { prova.fatti.push({ libera: mime }); return; }
  const f = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'mimeapps.list');
  const testo = await fs.promises.readFile(f, 'utf8').catch(() => null);
  const voci = [Codice.DESKTOP_APRI, Codice.voceIntegrata()].filter(Boolean);
  if (testo) await fs.promises.writeFile(f, voci.reduce((t, voce) => Codice.pulisciMimeapps(t, { voce, mime }), testo));
}

// Per «Annulla»: riga → com'era prima dell'ultimo clic, { adesso: { mime o uti: programma o '' }, scelta: { … } }.
const primaDelClic = new Map();

// `soli`: solo queste estensioni della riga.
async function cambia(id, acceso, { soli = null } = {}) {
  const p = piattaforma();
  if (p === 'darwin' && !inProva() && !Codice.lanciatore().impacchettato) return { ok: false };
  const famiglie = T().FAMIGLIE.filter((f) => f.riga === id);
  const ext = soli || famiglie.flatMap((f) => Object.keys(f.ext));
  const di = await programmi(ext);
  if (!di) return { ok: false };
  const salvato = await leggiSalvato();
  const adesso = {};
  for (const e of ext) if (di[e]) adesso[di[e].chiave] = di[e].chi;
  // Su Linux uno stesso file può arrivare con un altro nome del suo tipo: si chiedono tutti.
  const chiavi = [...new Set(p === 'linux' ? (soli ? soli.map(T().mimeDi) : famiglie.flatMap(T().mimeDella)) : ext.map((e) => di[e] && di[e].chiave).filter(Boolean))];
  if (p === 'linux' && !inProva()) Object.assign(adesso, await predefinitiLinux(chiavi.filter((c) => !(c in adesso))));
  primaDelClic.set(id, { ...primaDelClic.get(id), adesso: Object.fromEntries(chiavi.map((c) => [c, adesso[c] || ''])) });
  if (acceso) {
    if (p === 'linux' && !inProva() && !(await require('../aperturaDalSistema').scriviVoceLinux())) return { ok: false };
    const mio = p === 'darwin' ? Codice.BUNDLE : (!inProva() && Codice.voceIntegrata()) || Codice.DESKTOP_APRI;
    const prima = { ...((salvato.precedenti || {})[id] || {}) };
    for (const [c, chi] of Object.entries(adesso)) if (chi && !eFilo(chi)) prima[c] = chi;
    await salva({ precedenti: { ...(salvato.precedenti || {}), [id]: prima } });
    return { ok: await assegna(Object.fromEntries(chiavi.map((c) => [c, mio]))) };
  }
  const miei = chiavi.filter((c) => eFilo(adesso[c]));
  // Filo può essere stato scelto dal gestore dei file, o il programma di prima non esserci più: allora un altro che il
  // sistema offre per quel tipo.
  const altri = p === 'linux' ? (inProva() ? {} : await altriLinux(miei))
    : Object.fromEntries(ext.filter((e) => di[e]).map((e) => [di[e].chiave, (di[e].altri || []).filter((x) => !eFilo(x))]));
  const prima = (salvato.precedenti || {})[id] || {};
  const ceAncora = (x) => x && (p !== 'linux' || inProva() || voceLinux(x));
  const rimessi = Object.fromEntries(miei.map((c) => [c, (ceAncora(prima[c]) && prima[c]) || (altri[c] || [])[0]]).filter(([, a]) => a));
  if (p === 'linux') await liberaLinux(miei.filter((c) => !rimessi[c]));
  return { ok: await assegna(rimessi), solo: miei.length > 0 && !Object.keys(rimessi).length };
}

// La scelta del codice è un'impostazione, coi suoi tipi: chi la cambia qui o in Preferenze fa la stessa cosa.
async function scriviTesti(parte) {
  const { editorCodice = {} } = await globalThis.SN_STORAGE.getSettings();
  await globalThis.SN_STORAGE.updateSettings({ editorCodice: parte });
  const r = await Codice.sincronizza(await globalThis.SN_STORAGE.getSettings());
  // Di un cambio non riuscito avvisa già chi cambia il sistema.
  return { ok: !!r.ok, detto: !r.ok && r.motivo !== 'sviluppo', prima: editorCodice };
}
async function cambiaTesti(acceso, tipi) {
  const parte = { ...(acceso || !tipi.length ? { predefinito: acceso } : {}), ...Object.fromEntries(tipi.map((t) => [t, acceso])) };
  const r = await scriviTesti(parte);
  primaDelClic.set('testi', { scelta: Object.fromEntries(Object.keys(parte).map((k) => [k, r.prima[k]])) });
  if (!r.ok || acceso || piattaforma() === 'win32') return r;
  // A Filo possono averli dati anche dal gestore dei file, che la scelta non conosce.
  const resto = await cambia('testi', false, { soli: tipi.length ? tipi : null });
  return r.prima.predefinito ? r : resto;
}

const SPIEGA_ERRORE = 'Non sono riuscito a cambiare il programma per questi file. Riprova.';

const nonRiuscito = (e) => { console.warn('[Filo] programma predefinito:', e?.message || e); return { ok: false }; };
// I tipi di «Testo e codice» con la loro casella: l'utente li chiama per nome.
const TIPI_TESTO = ['txt', 'log', 'csv', 'md', 'json'];

// «, tranne .txt e .log»: i tipi che dopo il cambio non stanno dove dice la frase, letti dal sistema.
async function tranne(acceso, tipi) {
  const suWindows = piattaforma() === 'win32';
  // Altrove, dopo il ritorno, a Filo resta solo ciò che nessun altro apre.
  if (!acceso && !suWindows) return '';
  const ext = tipi.length && !acceso ? tipi : [...new Set([...TIPI_TESTO, ...T().riga('testi').ext])];
  const di = (await programmi(ext).catch(() => null)) || {};
  const fuori = ext.filter((e) => di[e] && di[e].chi && eFilo(di[e].chi) !== acceso);
  if (!fuori.length) return '';
  return `, tranne ${T().elenca(fuori, 5)}${suWindows ? '. Quelli su Windows li scegli tu: tasto destro su un file, «Apri con», un\'altra app, «Sempre»' : ''}`;
}

/**
 * Filo (o, con `acceso` falso, il programma di prima) per una riga di Preferenze. Su Windows porta alla pagina del
 * sistema. → { ok, frase, dalSistema? }. `avvisa`: la frase compare anche nella finestra, con «Annulla». `tipi`: quelli
 * di «Testo e codice» che l'utente ha nominato.
 */
async function scegli(id, acceso = true, { win = null, avvisa = true, tipi = [] } = {}) {
  const r = T().riga(id);
  if (!r) return { ok: false, frase: SPIEGA_ERRORE };
  if (piattaforma() === 'win32' && id !== 'testi') return sullaPaginaDiWindows([id], acceso, { avvisa });
  const esito = await inFila(() => (id === 'testi' ? cambiaTesti(acceso, tipi) : cambia(id, acceso))).catch(nonRiuscito);
  cambiato();
  const chi = tipi.length && !acceso ? `i file ${T().elenca(tipi)}` : r.plurale;
  const fuori = esito.ok && !esito.solo && id === 'testi' ? await tranne(acceso, tipi) : '';
  const frase = !esito.ok ? SPIEGA_ERRORE : acceso ? `${maiuscola(chi)} si aprono con Filo${fuori}.`
    : esito.solo ? `${maiuscola(chi)}: su questo computer non c'è un altro programma che ${r.genere === 'f' ? 'le' : 'li'} apra.`
      : `${maiuscola(chi)} tornano al programma di prima${fuori}.`;
  if (avvisa && !esito.detto) avviso(frase, { win, ...(esito.ok ? { azioni: [{ label: 'Annulla', verbo: 'undo', doppioClic: { famiglia: id, fai: 'annulla' } }] } : { errore: 'comando_sistema_non_riuscito' }) });
  return { ok: !!esito.ok, frase };
}

/** Com'era prima dell'ultimo clic su una riga. Riuscito non dice niente: la riga lo mostra già. */
async function annulla(id, { win = null } = {}) {
  const com = primaDelClic.get(id);
  if (!com) return { ok: false, frase: SPIEGA_ERRORE };
  const esito = await inFila(async () => {
    const voci = Object.entries(com.adesso || {});
    if (piattaforma() === 'linux') await liberaLinux(voci.filter(([, chi]) => !chi).map(([c]) => c));
    const ok = await assegna(Object.fromEntries(voci.filter(([, chi]) => chi)));
    return ok && com.scelta ? scriviTesti(com.scelta) : { ok };
  }).catch(nonRiuscito);
  cambiato();
  if (!esito.ok && !esito.detto) avviso(SPIEGA_ERRORE, { win, errore: 'comando_sistema_non_riuscito' });
  return { ok: !!esito.ok, frase: esito.ok ? '' : SPIEGA_ERRORE };
}

// Cosa scegliere, detto prima che si apra la pagina: quella non dice né quali tipi né perché.
function accantoA(ids) {
  return T().elenca(ids.flatMap((id) => T().riga(id).ext.slice(0, ids.length > 1 ? 2 : 4)), 8);
}
let attesa = null;
async function sullaPaginaDiWindows(ids, acceso, { avvisa = true } = {}) {
  const ext = ids.flatMap((id) => T().riga(id).ext);
  const nomi = (await leggiSalvato()).nomi || {};
  const altro = [...new Set(ids.map((id) => nomi[id]).filter(Boolean))].join(' o ');
  const r = await require('../aperturaDalSistema').portaAllaScelta({ accanto: accantoA(ids), togli: !acceso, altro });
  if (!r.ok) { if (avvisa) avviso(r.frase, { errore: 'comando_sistema_non_riuscito' }); return { ...r, dalSistema: true }; }
  const mia = { ids, finisce: Date.now() + ATTESA_SCELTA_MS, prima: null };
  attesa = mia;
  ascoltaRitorno();
  programmi(ext).then(async (di) => {
    mia.prima = di;
    if (!di || !acceso) return;
    const primi = ids.map((id) => [id, (raccogli(T().riga(id).ext, di).find((c) => !c.filo) || {}).nome]).filter(([, n]) => n);
    if (primi.length) await salva({ nomi: { ...nomi, ...Object.fromEntries(primi) } });
  }).catch(() => {});
  return { ...r, dalSistema: true };
}

// Tornato dalla pagina di Windows, l'utente trova scritto com'è andata: cosa si apre con Filo, e cosa ancora no.
function esitoScelta(id, prima, dopo) {
  const r = T().riga(id);
  const conFilo = (di) => r.ext.filter((e) => di[e] && eFilo(di[e].chi));
  const ora = conFilo(dopo);
  if (!ora.length || ora.length <= conFilo(prima).length) return '';
  const mancano = r.ext.filter((e) => dopo[e] && dopo[e].chi && !eFilo(dopo[e].chi));
  return mancano.length ? `Con Filo si aprono ${T().elenca(ora)}, non ancora ${T().elenca(mancano)}.` : `${maiuscola(r.plurale)} si aprono con Filo.`;
}
let ascolta = false;
function ascoltaRitorno() {
  if (ascolta) return;
  ascolta = true;
  let legge = false;
  electron().app.on('browser-window-focus', async () => {
    const a = attesa;
    if (!a || legge || !a.prima) return;
    if (Date.now() > a.finisce) { attesa = null; return; }
    legge = true;
    try {
      const dopo = await programmi(a.ids.flatMap((id) => T().riga(id).ext));
      if (!dopo) return;
      const detti = a.ids.map((id) => esitoScelta(id, a.prima, dopo)).filter(Boolean);
      if (JSON.stringify(dopo) !== JSON.stringify(a.prima)) cambiato();
      a.prima = dopo;
      if (detti.length) avviso(detti.join(' '));
    } catch (_) {} finally { legge = false; }
  });
}

/** Più righe insieme, a parole (chat): `operazione` 'scegli' | 'rimetti' | 'stato'. → { ok, frase } */
async function daParole(ids, operazione = 'scegli', tipi = []) {
  const buone = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => T().riga(id)))];
  const nominati = TIPI_TESTO.filter((t) => (Array.isArray(tipi) ? tipi : []).includes(t));
  if (nominati.length && !buone.length) buone.push('testi');
  if (operazione === 'stato') {
    const s = await stato();
    const righe = s.righe.filter((r) => !buone.length || buone.includes(r.id)).map((r) => `${T().riga(r.id).nome}: ${T().inParole(r.chi) || 'non si sa'}`);
    return { ok: true, frase: `Chi apre i file col doppio clic adesso. ${righe.join('; ')}.` };
  }
  const acceso = operazione !== 'rimetti';
  if (!buone.length) return { ok: false, frase: 'Di quali file? Foto, PDF, video, audio, pagine web, documenti, fogli di calcolo, archivi, testo e codice.' };
  const diWindows = piattaforma() === 'win32' ? buone.filter((id) => id !== 'testi') : [];
  const esiti = [];
  for (const id of buone.filter((x) => !diWindows.includes(x))) esiti.push(await scegli(id, acceso, { avvisa: false, tipi: id === 'testi' ? nominati : [] }));
  if (diWindows.length) esiti.push(await sullaPaginaDiWindows(diWindows, acceso, { avvisa: false }));
  return { ok: esiti.every((e) => e.ok), dalSistema: !!diWindows.length, frase: esiti.map((e) => e.frase).join(' ') };
}

// ── La proposta, una volta sola in tutto ─────────────────────────────────────────────────────────────────────────────

/** I file che l'utente ha appena dato a Filo. Non dopo «Apri con»: lì il sistema l'ha già chiesto. */
function proponi(percorsi, win) {
  if (!win || win.isDestroyed?.() || win._filoIncognito) return Promise.resolve(false);
  const p = (Array.isArray(percorsi) ? percorsi : []).find((x) => { const f = T().famigliaDi(x); return f && f.propone; });
  if (!p) return Promise.resolve(false);
  return inFila(async () => {
    if ((await leggiSalvato()).proposta) return false;
    const r = T().riga(T().famigliaDi(p).riga);
    const di = await programmi(r.ext);
    const suo = di && di[T().estensione(p)];
    if (!suo || !suo.chi || eFilo(suo.chi)) return false;
    const w = piattaforma() === 'win32';
    const testo = `Vuoi aprire sempre ${r.plurale} con Filo?${w ? ` Si apre una pagina di Windows: scegli Filo accanto a ${accantoA([r.id])}.` : ''}`;
    if (!avviso(testo, { win, durataSec: PROPOSTA_SEC, azioni: [{ label: w ? 'Apri la pagina' : 'Sì, sempre', doppioClic: { famiglia: r.id, fai: 'scegli' } }] })) return false;
    await salva({ proposta: true });
    return true;
  }).catch((e) => { console.warn('[Filo] proposta del programma predefinito:', e?.message || e); return false; });
}

// ── «Apri col suo programma» quando il suo programma è Filo ──────────────────────────────────────────────────────────

async function predefinitoDi(percorso) {
  const e = T().estensione(percorso);
  if (inProva() || piattaforma() !== 'win32') return ((await programmi([e])) || {})[e] || null;
  const scelto = (await Windows.scelte())[e];
  if (scelto) return { chi: scelto };
  const r = await Codice.esegui('reg', ['query', `HKCU\\Software\\Classes\\.${e}`, '/ve']);
  const m = r.ok && /REG_SZ\s+(.*)$/m.exec(r.stdout);
  return m ? { chi: m[1].trim() } : null;
}

async function conUnAltro(percorso, v) {
  const p = piattaforma();
  if (inProva()) { prova.fatti.push({ conUnAltro: percorso }); return true; }
  if (p === 'win32') return Windows.scegliCon(percorso);
  const f = T().famigliaDi(percorso);
  const codice = ((await storage().get([Codice.CHIAVE]))[Codice.CHIAVE] || {}).precedenti || {};
  const prima = (((await leggiSalvato()).precedenti || {})[f.riga] || {})[v.chiave] || codice[v.chiave];
  if (p === 'darwin') {
    const altro = prima || (v.altri || []).find((x) => !eFilo(x));
    return !!altro && (await Codice.esegui('open', ['-b', altro, percorso])).ok;
  }
  let altri = prima ? [prima] : [];
  if (!prima) {
    const r = await Codice.esegui('gio', ['mime', v.chiave]);
    altri = r.ok ? [...new Set(r.stdout.match(/[^\s:/]+\.desktop/g) || [])].filter((x) => !eFilo(x)) : [];
  }
  for (const id of altri) {
    const voce = voceLinux(id);
    if (voce && (await Codice.esegui('gio', ['launch', voce, percorso])).ok) return true;
  }
  return false;
}

/** Come shell.openPath (→ '' o l'errore), ma un file il cui programma è Filo va a un altro invece di tornare qui. */
async function apriFuori(percorso) {
  try {
    if (T().famigliaDi(percorso) && (!inProva() || prova.programmi)) {
      const v = await predefinitoDi(percorso);
      if (v && eFilo(v.chi)) return (await conUnAltro(percorso, v)) ? '' : 'nessun altro programma';
    }
  } catch (e) { console.warn('[Filo] apertura fuori da Filo:', e?.message || e); }
  return electron().shell.openPath(percorso);
}

module.exports = { CHIAVE, stato, scegli, daParole, proponi, apriFuori, cambiato, eFilo, raccogli, esitoScelta, predefinitiLinux, prova };
