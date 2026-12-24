// #3436 — una collezione dell'Editor salvata senza file resta senza file: il main non ci mette un foglio bianco.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const m of ['editorStore', 'editorVersions', 'editorNotes', 'editorSummary']) require(join(ROOT, 'src', 'shared', `${m}.js`));
const EF = require(join(ROOT, 'src', 'main', 'services', 'editorFiles.js'));

const COLLEZIONE = 'filo.editor.collection';
let archivio;

beforeEach(() => {
  archivio = { [COLLEZIONE]: { version: 2, activeId: null, files: [] } };
  globalThis.chrome = {
    storage: {
      local: {
        async get(k) { return { [k]: structuredClone(archivio[k]) }; },
        async set(o) { Object.assign(archivio, structuredClone(o)); },
      },
    },
  };
});

const titoli = () => archivio[COLLEZIONE].files.map((f) => f.meta.title);

test('collezione vuota: la home e il contesto di Filo non elencano nessun documento', async () => {
  assert.deepEqual(await EF.recenti(), { ok: true, totale: 0, file: [] });
  assert.deepEqual(await EF.listFileSummaries(), []);
  assert.deepEqual(archivio[COLLEZIONE].files, []);
});

test('collezione vuota: un appunto di Filo crea il suo file e nessun altro', async () => {
  const r = await EF.writeNote({ text: 'comprare il pane' });
  assert.equal(r.wrote, true);
  assert.deepEqual(titoli(), [r.title]);
  assert.equal(archivio[COLLEZIONE].activeId, r.fileId);
});

test('collezione vuota: gli appunti di prima dell\'Editor migrano in un file solo', async () => {
  archivio.filo_notes = [{ id: 'n1', ts: '2026-01-01T10:00:00.000Z', text: 'chiamare il dentista', context: 'salute' }];
  const r = await EF.migrateNotesToEditor();
  assert.equal(r.migrated, true);
  assert.deepEqual(archivio[COLLEZIONE].files.map((f) => f.id), [r.fileId]);
});

test('una collezione coi file resta com\'è, e un attivo che non c\'è più passa al primo', async () => {
  const file = (id) => ({ id, meta: { title: id }, content: { type: 'doc', content: [] } });
  archivio[COLLEZIONE] = { version: 2, activeId: 'sparito', files: [file('a'), file('b')] };
  assert.equal((await EF.recenti()).totale, 2);
  await EF.writeNote({ text: 'terzo', forceNew: true });
  assert.equal(titoli().length, 3);
});
