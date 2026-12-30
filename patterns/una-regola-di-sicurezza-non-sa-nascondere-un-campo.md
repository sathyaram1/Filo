# Una regola di sicurezza non sa nascondere un campo

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Se una parte di un documento è pubblica, vive in una vista a sé con solo quei campi
(`src/shared/feedbackPublicView.js`), scritta da chi può decidere: l'owner o il server. Nel dubbio la vista non nasce. Una
raccolta letta a fette ha la chiave della fetta nel percorso, non in un filtro. Le letture dell'owner le fa il main: il
token non scende in pagina.

**Perché.** Le regole di Firestore decidono se un documento si legge, non quali campi tornano, e un filtro del client lo
può togliere chiunque.

**Quando.** Si mostra al pubblico qualcosa che viene da un documento riservato. Prima di chiudere una lettura si cerca chi
altro la usava.
