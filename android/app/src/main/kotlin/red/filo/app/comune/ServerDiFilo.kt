package red.filo.app.comune

import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl

/** Dove il server di Filo tiene i documenti: lo stesso posto a cui parla il Filo per computer. */
internal val DOCUMENTI_DEL_SERVER: HttpUrl = "https://firestore.googleapis.com/v1/projects/filo-8b9cb/databases/(default)/documents/".toHttpUrl()

/** Pubblica: dice solo di quale progetto si parla. La stessa di `src/main/auth/config.js`. */
internal const val CHIAVE_PUBBLICA_DEL_SERVER = "AIzaSyDN_fpshLW_K78QLV0MMiX1gd-OfO7x-CY"
