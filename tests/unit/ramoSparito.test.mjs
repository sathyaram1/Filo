// #2960: quando il ramo di lavoro non c'è più, dispatch ferma il lavoro con la domanda per l'owner (senza, il server
// rifiuta la fermata, #1790); registrata, il halt non è un guasto; rifiutata, il perché entra nel messaggio del guasto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fermataRamoSparito, haltDelRamoSparito, HALT_RAMO_PERSO, readRoleInstructions } from '../../scripts/dispatch.mjs';
import { leggiDomandaJson } from '../../scripts/domanda.mjs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
for (const m of ['feedbackTransitions', 'feedbackStatus', 'feedbackAttese', 'domande', 'manageReview']) require(join(ROOT, 'src', 'shared', `${m}.js`));

const BUCKET = { id: '7dWJRZPLbE9STwayOjYB', branch: 'worker/tvMZVn5JQplZAamwmHif-20261207T071138Z', role: 'fixer' };
const MESSAGGIO = `il branch ${BUCKET.branch} non esiste più (né in locale né su origin)`;

test('la fermata del ramo sparito porta la domanda che il server accetta, con «riprendi» e «archivia» su questo lavoro', () => {
  const f = fermataRamoSparito(BUCKET, MESSAGGIO);
  assert.equal(f.status, 'design');
  assert.equal(f.reason, 'branch', 'il motivo che il server slega, non «decisione»');
  const letta = leggiDomandaJson(JSON.stringify(f.domanda), { conOrigine: false });
  assert.equal(letta.errore, undefined, letta.errore);
  assert.deepEqual(letta.domanda.opzioni.map((o) => [o.azione.tipo, o.azione.feedbackId]), [['riprendi', BUCKET.id], ['archivia', BUCKET.id]]);
  const perOwner = [f.domanda.titolo, f.domanda.contesto, f.domanda.problema, ...f.domanda.opzioni.flatMap((o) => [o.testo, o.pro, o.contro]), f.domanda.consiglio.perche].join('\n');
  assert.doesNotMatch(perOwner, /worker\/|dispatch|ramo|[—–]/, 'niente rami, strumenti o lineette nei campi che legge l’owner');
  assert.match(f.domanda.notePerAgenti, new RegExp(BUCKET.branch.replace(/[/.]/g, '\\$&')), 'il ramo e il messaggio restano per chi riprende');
});

test('fermata registrata: halt «ramo_perso», che si rilascia senza guasto', () => {
  const h = haltDelRamoSparito({ outcome: 'ok' }, MESSAGGIO);
  assert.equal(h.kind, HALT_RAMO_PERSO);
  assert.equal(h.message, MESSAGGIO);
  const testo = readRoleInstructions('halt', { caso: HALT_RAMO_PERSO }).replace(/\s+/g, ' ');
  assert.match(testo, /release <biglietto> --role halt ```/, 'il rilascio senza --guasto');
  assert.doesNotMatch(testo, /--role halt --guasto/);
  assert.ok(testo.indexOf('domanda --biglietto <biglietto>') < testo.indexOf('release <biglietto> --role halt'), 'la domanda di fine sessione prima del rilascio');
  assert.notEqual(readRoleInstructions('halt', { caso: HALT_RAMO_PERSO }), readRoleInstructions('halt', { caso: 'permanent' }));
});

test('in Gestione la fermata del ramo sparito aspetta la sua domanda e dice cosa è successo', () => {
  const fb = { status: 'design', statusReason: 'branch', domandaId: 'D-41' };
  assert.equal(globalThis.SN_DOMANDE.domandaCheAspetta(fb), 'D-41', 'lo stesso conto del server (#2193.1)');
  assert.match(globalThis.SN_MANAGE_REVIEW.judgesNote(fb).text, /lavoro già fatto non si trova più/);
});

test('fermata rifiutata: resta un guasto, e il rifiuto del server sta nel messaggio che arriva al feedback', () => {
  const rifiuto = { outcome: 'refused', reason: 'fermata_senza_domanda', detail: 'una fermata («branch») senza la tua domanda non parte: "x" $y' };
  const h = haltDelRamoSparito(rifiuto, MESSAGGIO);
  assert.equal(h.kind, 'permanent');
  assert.match(h.message, /non esiste più.*→ design NON registrato \(.*fermata_senza_domanda/);
  assert.doesNotMatch(h.message, /["`$]/, 'il messaggio si copia dentro --guasto "…"');
  assert.match(haltDelRamoSparito(null, MESSAGGIO).message, /NON registrato \(nessuna risposta\)/);
});
