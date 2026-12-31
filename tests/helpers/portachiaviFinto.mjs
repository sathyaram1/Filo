// Un portachiavi di sistema finto per l'app sotto prova: il contenitore Linux senza schermo non ne ha uno, e senza
// portachiavi il registro dei segreti letti non passa un riavvio (#1550). Il «cifrato» lascia leggibile il testo dopo
// il prefisso, così una prova può ancora guardare cosa finisce sul disco.

export function portachiaviFinto(app) {
  return app.evaluate(({ safeStorage }) => {
    safeStorage.isEncryptionAvailable = () => true;
    safeStorage.getSelectedStorageBackend = () => 'gnome_libsecret';
    safeStorage.encryptString = (s) => Buffer.from(`v10${String(s)}`, 'utf8');
    safeStorage.decryptString = (b) => Buffer.from(b).toString('utf8').slice(3);
  });
}
