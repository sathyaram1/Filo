// «Immagini create in chat» (#2272.2): il modello scelto deve restituire immagini, uno di solo testo si rifiuta col suo
// motivo. E le tendine dell'utente e dell'owner leggono lo stesso catalogo della stima, coi modelli che fanno solo
// immagini (#2272.1).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
for (const m of ['constants', 'i18n', 'modelCaps']) require(join(ROOT, 'src', 'shared', `${m}.js`));
const Caps = globalThis.SN_MODEL_CAPS;
const C = globalThis.SN_CONST;
const A = C.ACTIONS;
const leggi = (...p) => readFileSync(join(ROOT, ...p), 'utf8');

const REGISTRO = {
  soloImmagini: { provider: 'openrouter', model: 'prova/solo-immagini', inputs: ['text'], outputs: ['image'] },
  immaginiETesto: { provider: 'openrouter', model: 'prova/immagini-e-testo', inputs: ['text'], outputs: ['image', 'text'] },
  soloTesto: { provider: 'openrouter', model: 'prova/testo', inputs: ['text'], outputs: ['text'] },
};
const verdetto = (nick, azione = A.IMAGE_GEN) => Caps.verdettoRiferimento(nick, azione, REGISTRO, C.entryModalities);

test('per le immagini create va bene un modello che restituisce immagini, anche solo immagini', () => {
  assert.deepEqual(verdetto('soloImmagini'), { ok: true });
  assert.deepEqual(verdetto('immaginiETesto'), { ok: true });
});

test('un modello di solo testo per le immagini create si rifiuta, col motivo', () => {
  const v = verdetto('soloTesto');
  assert.equal(v.ok, false);
  assert.equal(v.reason, globalThis.SN_I18N.t('caps_block_output_image'));
  // E uno che fa solo immagini non va dove serve testo.
  assert.equal(verdetto('soloImmagini', A.FILO_CHAT).ok, false);
});

test('le tendine dei modelli leggono le liste della regola dei crediti, una volta per modello', async () => {
  const chieste = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url) => {
    chieste.push(String(url));
    const q = String(url).split('?')[1] || '';
    const data = q === 'output_modalities=image'
      ? [{ id: 'prova/solo-immagini', architecture: { output_modalities: ['image'] } }, { id: 'prova/immagini-e-testo' }]
      : q ? [] : [{ id: 'prova/testo' }, { id: 'prova/immagini-e-testo' }];
    return { ok: true, status: 200, json: async () => ({ data }) };
  };
  try {
    const lista = await Caps.catalogoDelRouter({});
    assert.deepEqual(chieste.map((u) => u.split('?')[1] || ''), C.CATALOGHI_DEI_CREDITI
      ? C.CATALOGHI_DEI_CREDITI.map((q) => q.replace(/^\?/, ''))
      : globalThis.SN_POLITICA_MODELLI.CATALOGHI_DEI_CREDITI.map((q) => q.replace(/^\?/, '')));
    assert.ok(chieste.some((u) => /output_modalities=image\b/.test(u)));
    assert.deepEqual(lista.map((it) => it.id).sort(), ['prova/immagini-e-testo', 'prova/solo-immagini', 'prova/testo']);
  } finally { globalThis.fetch = orig; }
});

test('nessuna tendina ha più una sua lista di cataloghi', () => {
  for (const f of [['src', 'pages', 'options', 'options.js'], ['src', 'main', 'services', 'handlers', 'ai.js']]) {
    const s = leggi(...f);
    assert.doesNotMatch(s, /output_modalities=/, f.join('/'));
    assert.match(s, /catalogoDelRouter\(/, f.join('/'));
  }
});
