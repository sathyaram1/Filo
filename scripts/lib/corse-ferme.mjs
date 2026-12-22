// GitHub nel quadro del manutentore: le corse di Actions in coda senza lavori (#2417), il loro annullamento automatico
// (#3023, #3081) e le richieste che restano, come le manda il server. Solo testo: niente chiamate. Prove in tests/unit/manutentore.test.mjs.

const unaRiga = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const MOTIVO_MAX = 400;

/** Le corse in coda senza lavori oltre la soglia, come le legge il server. PURA. */
export function righeCorseFerme(cf) {
  if (!cf || typeof cf !== 'object') return ['Corse in coda senza lavori: il server non le elenca ancora.'];
  const corse = Array.isArray(cf.corse) ? cf.corse : [];
  const errori = Array.isArray(cf.errori) ? cf.errori : [];
  return [
    `Corse in coda senza lavori da più di ${Number(cf.sogliaMin) || '?'} minuti (${corse.length}):`,
    ...corse.map((c) => `- ${unaRiga(c.repo)} ${unaRiga(c.workflow)} ${unaRiga(c.sha).slice(0, 12)} corsa ${Number(c.id) || '?'}, in coda da ${Number(c.minuti) || 0} min, `
      + `${c.feedback ? `la aspetta #${unaRiga(c.feedback)}` : c.pc ? 'la aspetta il finish sul PC dell\'owner' : 'nessun feedback la aspetta'}${c.url ? ` ${unaRiga(c.url)}` : ''}`
      + (c.feedback || c.pc ? '' : pezzoAnnullo(c.annullo))),
    ...errori.map((e) => `- non lette: ${unaRiga(e).slice(0, 200)}`),
  ];
}

/** Quante richieste a GitHub restano al server nell'ora, e quando ripartono (#3536). Un server di prima: nessuna riga. PURA. */
export function rigaRichiesteGithub(g) {
  if (!g || typeof g !== 'object') return [];
  const alle = Date.parse(String(g.riparteAlle || ''));
  if (g.nonLette || !Number.isFinite(Number(g.restano)) || !Number.isFinite(alle)) return ['Richieste a GitHub del server: non lette.'];
  return [`Richieste a GitHub del server: ne restano ${Number(g.restano)} su ${Number(g.su) || '?'}, il conto riparte alle ${new Date(alle).toISOString().slice(11, 16)} UTC.`];
}

/** Dove sta l'annullamento automatico di una corsa che nessuno aspetta (#3023): mai elencata in silenzio. PURA. */
export function pezzoAnnullo(a) {
  // Un server di prima di #3023 non lo manda.
  if (!a || typeof a !== 'object') return '';
  if (a.nonDaQui) return `; non si annulla da sé: ${unaRiga(a.nonDaQui).slice(0, 200)}`;
  if (a.illeggibile) return `; annullamento: ${unaRiga(a.illeggibile).slice(0, 200)}`;
  const alle = (ms) => `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  const u = a.ultimo && typeof a.ultimo === 'object' ? a.ultimo : null;
  const ultimo = u ? `, l'ultimo ${u.esito === 'success' ? 'riuscito' : u.esito === 'failure' ? 'fallito' : unaRiga(u.esito || '?')}${Number(u.ms) > 0 ? ` il ${alle(Number(u.ms))}` : ''}${u.url ? ` ${unaRiga(u.url)}` : ''}${motivoDelTentativo(u)}` : '';
  const n = Number(a.tentativi) || 0;
  const tetto = Number(a.tetto) || 0;
  const tentato = n ? `annullamento tentato ${n} ${n === 1 ? 'volta' : 'volte'} nelle ultime 24 ore${ultimo}` : `annullamento non ancora tentato nelle ultime 24 ore${ultimo}`;
  if (a.inCorso) return `; ${tentato}; l'azione ci sta riprovando adesso`;
  if (tetto && n >= tetto) return `; ${tentato}; al tetto di ${tetto}, si riprova${Number(a.riprovaMs) > 0 ? ` dopo il ${alle(Number(a.riprovaMs))}` : ' più avanti'}`;
  return `; ${tentato}; il server lo chiede al prossimo giro`;
}

/**
 * Il perché di un tentativo fallito come l'ha scritto l'azione, coi messaggi di GitHub (#3081), o perché il server non
 * l'ha letto. Viene dalla nostra azione: una riga, accorciata ma detta. PURA.
 */
function motivoDelTentativo(u) {
  if (u.messaggio) {
    const m = unaRiga(u.messaggio);
    return `: «${m.length > MOTIVO_MAX ? `${m.slice(0, MOTIVO_MAX)}…` : m}»`;
  }
  return u.senzaMessaggio ? ` (motivo non letto: ${unaRiga(u.senzaMessaggio).slice(0, 120)})` : '';
}
