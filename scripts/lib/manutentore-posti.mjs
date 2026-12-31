// Le righe del comando `posti` del manutentore (#3147 § 8): posti, lista, credito Anthropic e soglie della settimana.
// Numeri del server, mai chi; un numero che il server non sa si scrive col trattino, mai come zero. PURA.

const TRATTINO = '–';
const n = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? TRATTINO : String(Number(v)));
const soldi = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? TRATTINO : `${Number(v).toFixed(2)} $`);
const giorno = (s) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : TRATTINO);
const soglie = (s) => (s ? `50% ${n(s.p50)}, 90% ${n(s.p90)}, 100% ${n(s.p100)}` : TRATTINO);
// Una parola sola per tipo: anche un server sbagliato non fa arrivare qui il testo di un errore.
const tipi = (v) => (Array.isArray(v) ? v.filter((t) => /^[a-z]{1,20}$/.test(t)).join(', ') : '') || TRATTINO;

export function righePosti(r) {
  const x = r || {};
  const righe = [`Giro dei posti: ${x.giroAt ? String(x.giroAt) : `${TRATTINO} (non è ancora girato)`}${x.errori ? `, ${x.errori} errori nell'ultimo (${tipi(x.tipiErrore)})` : ''}.`];
  const p = x.posti || {};
  righe.push(`Posti: attivi ${n(p.attivi)}, totali ${n(p.totali)}, massimi ${n(p.massimi)}; mai usati ${n(x.maiUsati)}, di cui da telefono ${n(x.maiUsatiTelefono)}; in lista d'attesa ${n(x.inAttesa)}.`);
  const c = x.credito;
  if (!c) righe.push(`Credito Anthropic del mese: ${TRATTINO} (la stima non si è ancora letta).`);
  else {
    righe.push(`Credito Anthropic del mese (stima): rimasto ${soldi(c.rimastoUsd)} di ${soldi(c.totaleUsd)}${c.finito ? ', FINITO' : ''}.`);
    for (const [i, k] of (Array.isArray(c.chiavi) ? c.chiavi : []).entries()) {
      righe.push(`- chiave ${i + 1}: ${soldi(k.importoUsd)} dal ${giorno(k.rinnovo)}, speso ${soldi(k.spesoUsd)}, rimasto ${soldi(k.rimastoUsd)}, rinnovo ${giorno(k.prossimo)}`);
    }
  }
  righe.push(`Saldo prepagato OpenRouter: ${soldi(x.saldoPrepagatoUsd)}.`);
  const f = x.freno || {};
  righe.push(`Freno comune: ${f.acceso ? `acceso fino al ${giorno(f.fino)}` : 'spento'}; guardrail del credito finito: ${x.guardrail && x.guardrail.assegnato ? 'assegnato' : 'non assegnato'}.`);
  const s = x.soglie || {};
  righe.push(`Posti oltre il limite, settimana dal ${giorno(s.settimana)}: ${soglie(s.inCorso)}; la scorsa: ${soglie(s.scorsa)}.`);
  const g = Array.isArray(x.postiNuoviPerGiorno) ? x.postiNuoviPerGiorno : [];
  righe.push(`Posti nuovi per giorno: ${g.length ? g.map((d) => `${giorno(d.giorno)} ${n(d.posti)}`).join(', ') : 'nessuno negli ultimi 14 giorni'}.`);
  const l = x.limite || {};
  righe.push(`Limite settimanale ${soldi(l.settimanaleUsd)}; la formula (budget ${soldi(l.budgetSettimanaUsd)} × ${n(l.moltiplicatore)} ÷ posti massimi) dà ${soldi(l.proposto)}. Modalità leggera dal ${n(l.sogliaLeggeraPct)}%, freno comune sotto il ${n(l.sogliaFrenoComunePct)}%, ripiego a pagamento ${l.ripiegoPagamento === false ? 'spento' : 'acceso'}.`);
  return righe;
}
