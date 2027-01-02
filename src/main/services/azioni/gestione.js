// LEGGI_GESTIONE e IMPOSTA_GESTIONE (#2249): le impostazioni di Gestione dalla chat, solo per l'owner.
// La conferma c'è sempre (il perimetro in actionLevelsImpostazioni.js); lettura, scrittura e annullo in ../gestioneDaChat.js.

const Gestione = require('../gestioneDaChat');
const G = () => globalThis.SN_IMPOSTAZIONI_GESTIONE;

const no = (error, altro = {}) => ({ executed: false, kept: false, output: { error, rifiuto: true, ...altro } });
const chiaveDi = (a) => String(a.chiave ?? a.key ?? a.nome ?? a.name ?? a.impostazione ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
const cercaDi = (a) => String(a.cerca ?? a.query ?? a.chiave ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);

// Un testo lungo si legge intero cercando la sua voce: nell'elenco di tutte occuperebbe da solo più del resto.
const ROMPE_ELENCO = 200;
function riga({ voce, risposta, valore, perche }, sola) {
  const detto = valore === undefined ? `non letto (${perche})` : G().dillo(voce, valore).replace(/\s*\n\s*/g, ' / ');
  const corto = !sola && detto.length > ROMPE_ELENCO ? `${detto.slice(0, ROMPE_ELENCO)}… (${detto.length} caratteri: per leggerlo tutto cerca «${voce.nome}»)` : detto;
  return `[${voce.chiave}] ${voce.nome}: ${corto}. Ammessi: ${G().ammessi(voce, risposta)}.${sola ? ` ${voce.aiuto || ''}${voce.nota ? ` ${voce.nota}` : ''}` : ''}`.trim();
}

async function azioneLeggiGestione(action) {
  if (!Gestione.porte.owner()) return no(Gestione.SOLO_OWNER);
  const cerca = cercaDi(action);
  const { voci, trovate } = await Gestione.leggi(cerca);
  const poche = voci.length <= 12;
  const righe = [];
  let sezione = '';
  const nomi = new Map();
  for (const v of voci) {
    const s = v.voce.soprannomi && v.valore !== undefined ? v.voce.soprannomi(v.risposta) : null;
    if (s && s.nomi.length) nomi.set(s.dove, s.nomi);
    if (v.voce.sezione !== sezione) { sezione = v.voce.sezione; righe.push(`Scheda «${G().SEZIONI[sezione]}» (${G().indirizzo(v.voce)}):`); }
    righe.push([riga(v, poche), poche ? await Gestione.numeri(v) : ''].filter(Boolean).join(' '));
  }
  for (const [dove, x] of nomi) righe.push(`${dove}: ${x.join(', ')}.`);
  righe.push(G().FUORI);
  return { executed: true, kept: false, output: { cerca, trovate, righe } };
}

// Legge il valore di adesso e controlla quello nuovo prima della conferma: il riquadro mostra «adesso» e «dopo», e un
// valore che la pagina rifiuterebbe non arriva a farsi confermare.
async function prepara(action, { perEsecuzione }) {
  delete action._gestione;
  if (!Gestione.porte.owner()) return no(Gestione.SOLO_OWNER);
  const chiesta = chiaveDi(action);
  const { voce, candidate } = G().trova(chiesta);
  if (!voce) {
    const quali = candidate.slice(0, 12).map((v) => `«${v.nome}» [${v.chiave}]`).join(', ');
    return no(candidate.length ? 'più di un\'impostazione di Gestione ha quel nome' : 'in Gestione non trovo quell\'impostazione', {
      perModello: `${candidate.length ? `Potrebbe essere: ${quali}. Richiama con la chiave giusta, o chiedi all'utente quale.` : 'Leggi le voci con impostazioni(gestione_leggi) e usa la chiave fra parentesi quadre.'} ${G().FUORI}`,
    });
  }
  const ora = await Gestione.leggiUna(voce);
  if (ora.errore) return no(`non riesco a leggere com'è adesso «${voce.nome}»: ${ora.errore}`, { perModello: 'Non è cambiato niente. Dillo all\'utente e proponigli di riprovare fra poco.' });
  const nuovo = G().normalizza(voce, action.valore ?? action.value ?? action.val, { attuale: ora.valore, risposta: ora.risposta });
  if (!nuovo.ok) return no(nuovo.testo, { perModello: `Valori ammessi: ${G().ammessi(voce, ora.risposta)}. Se hai capito quale vuole l'utente richiama con quello, se no chiedilo.` });
  if (G().uguali(nuovo.valore, ora.valore)) {
    return { executed: false, kept: false, output: { error: `«${voce.nome}» è già ${G().dillo(voce, ora.valore)}`, invariato: true } };
  }
  const conto = await Gestione.stima(voce, ora.valore, nuovo.valore, ora.risposta);
  perEsecuzione.gestione = { voce, prima: ora.valore, dopo: nuovo.valore };
  action._gestione = {
    nome: voce.nome,
    prima: G().dillo(voce, ora.valore),
    dopo: G().dillo(voce, nuovo.valore),
    // Un testo libero sta nel suo riquadro sotto, intero: si conferma quello.
    libero: G().libera(voce),
    aiuto: voce.aiuto || '',
    nota: [G().differenza(voce, ora.valore, nuovo.valore), conto, voce.nota].filter(Boolean).join('\n\n'),
    allenta: G().allenta(voce, nuovo.valore, ora.valore),
  };
  return null;
}

async function azioneImpostaGestione(action, { gestione }) {
  if (!gestione || !Gestione.porte.owner()) return no(Gestione.SOLO_OWNER);
  const { voce, prima, dopo } = gestione;
  const r = await Gestione.scrivi(voce, prima, dopo);
  if (!r.ok) return no(`«${voce.nome}» non è cambiato: ${r.errore}`, { perModello: 'Dillo all\'utente e proponigli di riprovare fra poco.' });
  return {
    executed: true,
    kept: true,
    output: { nome: voce.nome, prima: G().dillo(voce, prima), dopo: G().dillo(voce, r.valore), ...(r.avviso ? { avviso: r.avviso } : {}), ...(voce.nota ? { nota: voce.nota } : {}) },
  };
}

// ── APP_GESTIONE (#4302): le app della griglia di Gestione a parole, con le stesse mosse della pagina ──
const GRIGLIA = 'gestione';
const PAGINA = 'filo://manage/manage.html';
const DI_GRIGLIA = ['sposta', 'ingrandisci', 'riduci'];
const SOLO_OWNER_APP = 'le app di Gestione le usa solo chi gestisce Filo, dopo aver fatto l\'accesso col suo account';
// L'ultima mossa della chat può stare nel motore delle app o nella griglia: «annulla» torna su quella.
let ultimaInGriglia = false;

const pulito = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const piano = (v) => pulito(v, 200).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

async function appDiGestione(motore) {
  const P = globalThis.SN_PANNELLI_APP;
  const r = await motore.fai('elenco');
  const scritte = (r.app || []).map((a) => ({ id: a.id, nome: a.nome, cosa: a.capito, scritta: true, eliminata: !!a.eliminata }));
  return [...P.catalogo(GRIGLIA).elementi.map((e) => ({ id: e.id, nome: e.nome, cosa: e.cosa || '', parole: e.parole })), ...scritte];
}
function trovaApp(tutte, detto) {
  const d = piano(detto);
  if (!d) return [];
  const esatte = tutte.filter((a) => a.id === String(detto).trim() || piano(a.nome) === d);
  if (esatte.length) return esatte;
  const id = globalThis.SN_PANNELLI_APP.risolvi(GRIGLIA, detto);
  const contiene = tutte.filter((a) => a.id === id || piano(a.nome).includes(d) || d.includes(piano(a.nome)));
  return contiene;
}

function apriApp(sender, id) {
  const { winOf } = require('../handlersComuni');
  const tm = winOf(sender)?._filoTabs;
  if (!tm) return false;
  const gia = (tm.tabs || []).find((t) => String(t.url || '').startsWith('filo://manage/'));
  if (!gia) return !!tm.openTab(`${PAGINA}#app=${id}`, { activate: true, origine: { tipo: 'filo', gesto: true } });
  tm.activate(gia.id);
  Gestione.porte.annuncia({ type: globalThis.SN_MSG.MSG.GESTIONE_APP_APRI, id });
  return true;
}

async function azioneAppGestione(action, { sender } = {}) {
  if (!Gestione.porte.owner()) return no(SOLO_OWNER_APP);
  const motore = require('../appGestione').attuale();
  const op = pulito(action.operazione ?? action.op, 40).toLowerCase();
  const si = (output) => ({ executed: true, kept: false, output: { operazione: op, ...output } });
  const esito = (r, altro = {}) => (r.ok === false ? no(r.error) : si({ id: r.id, nome: r.nome, ...altro }));
  const richiesta = String(action.richiesta ?? '').trim();

  if (op === 'nuova') {
    const r = await motore.fai('nuova', { frase: richiesta, nuova: action.anche_se_simile === true });
    if (r.ok && r.gia) return si({ gia: r.gia, nome: r.nome });
    if (r.ok) ultimaInGriglia = false;
    return esito(r);
  }
  if (op === 'annulla') {
    const Pannelli = require('../pannelliApp');
    const inGriglia = async () => { const e = await Pannelli.modifica(GRIGLIA, { op: 'annulla' }); return !!(e && e.cambiato); };
    const nelMotore = async () => { const r = await motore.fai('annulla'); return r.ok && !r.niente ? r : null; };
    if (ultimaInGriglia) { ultimaInGriglia = false; if (await inGriglia()) return si({}); }
    const r = await nelMotore();
    if (r) return esito(r);
    return (await inGriglia()) ? si({}) : no('non c\'è niente da annullare fra le app di Gestione');
  }
  const tutte = await appDiGestione(motore);
  if (op === 'elenco') return si({ app: tutte.map(({ id, nome, cosa, scritta, eliminata }) => ({ id, nome, cosa, ...(scritta ? { scritta } : {}), ...(eliminata ? { eliminata } : {}) })) });

  const fra = op === 'rimetti' ? tutte.filter((a) => a.eliminata || !a.scritta) : tutte.filter((a) => !a.eliminata);
  const trovate = trovaApp(fra, action.app);
  if (trovate.length !== 1) {
    const quali = (trovate.length ? trovate : fra).map((a) => `«${a.nome}» [${a.id}]`).join(', ');
    return no(trovate.length ? 'più di un\'app di Gestione ha quel nome' : 'in Gestione non trovo quell\'app', { perModello: `Ci sono: ${quali}. Richiama con l'id giusto, o chiedi all'utente quale.` });
  }
  const a = trovate[0];
  if (op === 'apri') return apriApp(sender, a.id) ? si({ nome: a.nome }) : no('da qui non riesco ad aprire la pagina Gestione');
  if (op === 'cambia' || op === 'rinomina') {
    if (!a.scritta) return no(`«${a.nome}» è un'app di Filo: a parole si cambiano solo quelle che ha scritto lui`, { perModello: 'Proponi all\'utente di farne una nuova con operazione nuova e anche_se_simile.' });
    const r = await motore.fai(op, op === 'cambia' ? { id: a.id, frase: richiesta } : { id: a.id, nome: richiesta });
    if (r.ok) ultimaInGriglia = false;
    return esito(r, { ...(r.proposta ? { proposta: r.proposta } : {}), prima: a.nome });
  }
  if ((op === 'togli' || op === 'rimetti') && a.scritta) {
    const r = await motore.fai(op === 'togli' ? 'elimina' : 'rimetti', { id: a.id });
    if (r.ok) ultimaInGriglia = false;
    return esito(r);
  }
  const Pannelli = require('../pannelliApp');
  if (['togli', 'rimetti', ...DI_GRIGLIA].includes(op)) {
    const accanto = action.accanto ? trovaApp(fra, action.accanto)[0] : null;
    const m = globalThis.SN_PANNELLI_APP.aParole(GRIGLIA, await Pannelli.leggi(GRIGLIA), { operazione: op === 'rimetti' ? 'aggiungi' : op, elemento: a.id, dove: action.dove, accanto: accanto && accanto.id });
    if (m.errore) return no(m.errore);
    const e = await Pannelli.modifica(GRIGLIA, m.op);
    if (!e || !e.cambiato) return { executed: false, kept: false, output: { error: `«${a.nome}» è già così`, invariato: true } };
    ultimaInGriglia = true;
    return si({ nome: a.nome });
  }
  return no('operazione sconosciuta', { perModello: 'Operazioni: elenco, nuova, cambia, rinomina, togli, rimetti, sposta, ingrandisci, riduci, apri, annulla.' });
}

// I nomi li ha scritti un modello: tornano nel recinto dei testi salvati.
function perModello(o) {
  const E = globalThis.SN_ESTERNO;
  const nome = o.nome ? `«${E.neutralizza(o.nome, { unaRiga: true })}»` : '';
  if (o.operazione === 'elenco') {
    const righe = o.app.map((a) => E.neutralizza(`[${a.id}] ${a.nome}: ${a.cosa}${a.scritta ? ' (scritta da Filo)' : ''}${a.eliminata ? ' (eliminata, si rimette)' : ''}`, { unaRiga: true }));
    return `Le app di Gestione:\n${E.imbusta({ tipo: 'TESTO_SALVATO', testo: righe.join('\n') })}`;
  }
  if (o.gia) return `Non è stata scritta nessuna app: c'è già ${nome} [${o.gia}], che risponde alla stessa domanda. Dillo all'utente; se ne vuole un'altra, richiama con anche_se_simile.`;
  if (o.proposta) {
    const usd = o.proposta.usd == null ? 'costo non noto' : `circa ${String(o.proposta.usd.toFixed(2)).replace('.', ',')} $`;
    return `${nome} è stata riscritta, ma cambia le categorie: rifare il giudizio su ${o.proposta.n} feedback costa ${usd}. Aspetta il sì dell'utente nell'app aperta in Gestione; fino ad allora restano i numeri di prima. Diglielo.`;
  }
  if (o.operazione === 'nuova') return `Scritta l'app ${nome} [${o.id}], sta nella griglia di Gestione e si aggiorna da sola. Dillo in una riga; si apre con operazione apri.`;
  return `Fatto${nome ? ` su ${nome}` : ''}. Si annulla con operazione annulla.`;
}

module.exports = {
  LEGGI_GESTIONE: azioneLeggiGestione,
  IMPOSTA_GESTIONE: azioneImpostaGestione,
  APP_GESTIONE: azioneAppGestione,
  prepara: { IMPOSTA_GESTIONE: prepara },
};
Object.defineProperty(module.exports, 'perModello', { value: perModello, enumerable: false });
