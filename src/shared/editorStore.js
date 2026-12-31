// Storage dell'editor: una COLLEZIONE di file, ognuno serializzato con un `id` stabile,
// più `activeId` per riaprire sull'ultimo file aperto.
// LOGICA PURA, niente DOM: la persistenza e il parse legati al DOM restano in editor.js.

(function (global) {
  'use strict';

  const COLLECTION_VERSION = 2;
  const DEFAULT_TITLE = 'Documento senza titolo';

  function defaultIdFactory() {
    return 'file-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function normalizeFile(raw, idFactory) {
    const mkId = idFactory || defaultIdFactory;
    const f = raw && typeof raw === 'object' ? { ...raw } : {};
    if (!f.meta || typeof f.meta !== 'object') f.meta = {};
    else f.meta = { ...f.meta };
    if (!f.id) f.id = mkId();
    if (!f.meta.title) f.meta.title = DEFAULT_TITLE;
    return f;
  }

  // Migra a una collezione v2: una collezione valida, il documento singolo, o un file vuoto.
  // `idFactory` e `blankFactory` sono iniettati così il modulo resta puro.
  function migrateToCollection(opts) {
    const o = opts || {};
    const idFactory = o.idFactory || defaultIdFactory;
    const blankFactory = o.blankFactory || (() => ({}));

    const col = o.collection;
    if (col && Array.isArray(col.files) && col.files.length) {
      const files = col.files.map((f) => normalizeFile(f, idFactory));
      let activeId = col.activeId;
      if (!files.some((f) => f.id === activeId)) activeId = files[0].id;
      return { version: COLLECTION_VERSION, activeId, files };
    }

    if (o.legacyDoc && o.legacyDoc.meta) {
      const f = normalizeFile(o.legacyDoc, idFactory);
      return { version: COLLECTION_VERSION, activeId: f.id, files: [f] };
    }

    const blank = normalizeFile(blankFactory(), idFactory);
    return { version: COLLECTION_VERSION, activeId: blank.id, files: [blank] };
  }

  function findFile(collection, id) {
    if (!collection || !Array.isArray(collection.files)) return null;
    return collection.files.find((f) => f.id === id) || null;
  }

  function activeFile(collection) {
    if (!collection || !Array.isArray(collection.files) || !collection.files.length) return null;
    return findFile(collection, collection.activeId) || collection.files[0];
  }

  // Il file aggiunto diventa anche quello attivo.
  function addFile(collection, file, idFactory) {
    const f = normalizeFile(file, idFactory);
    collection.files.push(f);
    collection.activeId = f.id;
    return f;
  }

  // L'id sopravvive alla sostituzione.
  function replaceFile(collection, id, serialized) {
    const idx = collection.files.findIndex((f) => f.id === id);
    const next = { ...serialized, id };
    if (!next.meta) next.meta = {};
    if (!next.meta.title) next.meta.title = DEFAULT_TITLE;
    if (idx >= 0) collection.files[idx] = next;
    else collection.files.push(next);
    return next;
  }

  // Se era attivo, l'attivo passa al vicino (il precedente, o il primo).
  // Collezione vuota ⇒ `activeId` null: crearne uno nuovo sta al chiamante.
  function removeFile(collection, id) {
    const idx = collection.files.findIndex((f) => f.id === id);
    if (idx < 0) return { removed: false, emptied: false };
    collection.files.splice(idx, 1);
    if (!collection.files.length) {
      collection.activeId = null;
      return { removed: true, emptied: true };
    }
    if (collection.activeId === id) {
      const neighbor = collection.files[Math.max(0, idx - 1)];
      collection.activeId = neighbor.id;
    }
    return { removed: true, emptied: false };
  }

  function renameFile(collection, id, title) {
    const f = findFile(collection, id);
    if (!f) return null;
    if (!f.meta) f.meta = {};
    const t = (title == null ? '' : String(title)).trim();
    f.meta.title = t || DEFAULT_TITLE;
    return f;
  }

  // Un foglio su cui non è passato niente: righe vuote, nessun commento, il nome di partenza.
  function foglioIntatto(file) {
    if (!file) return false;
    const titolo = file.meta && file.meta.title;
    if (titolo && titolo !== DEFAULT_TITLE) return false;
    if (Array.isArray(file.comments) && file.comments.length) return false;
    if (Array.isArray(file.modules) && file.modules.length) return false;
    const vuoto = (n) => {
      if (!n || typeof n !== 'object') return true;
      if (n.type === 'text') return !String(n.text || '').trim();
      if (!['doc', 'paragraph', 'hardBreak', undefined].includes(n.type)) return false;
      return !Array.isArray(n.content) || n.content.every(vuoto);
    };
    return vuoto(file.content);
  }

  // La collezione da salvare: il foglio che l'editor apre da sé non è un documento finché è intatto (#3436). Il primo
  // segno lo rende un documento per sempre, e il suo id esce da `fogli`.
  function daSalvare(collection, fogli) {
    for (const id of [...fogli]) if (!foglioIntatto(findFile(collection, id))) fogli.delete(id);
    if (!fogli.size) return collection;
    const files = collection.files.filter((f) => !fogli.has(f.id));
    return { ...collection, activeId: findFile({ files }, collection.activeId) ? collection.activeId : null, files };
  }

  global.SN_EDITOR_STORE = {
    COLLECTION_VERSION,
    DEFAULT_TITLE,
    migrateToCollection,
    normalizeFile,
    findFile,
    activeFile,
    addFile,
    replaceFile,
    removeFile,
    renameFile,
    foglioIntatto,
    daSalvare,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
