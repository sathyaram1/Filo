plugins {
    alias(libs.plugins.android.application) apply false
    // Non si applica: il Kotlin lo compila il plugin Android, e questa riga gli dà la versione del catalogo.
    alias(libs.plugins.kotlin.android) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.ksp) apply false
    alias(libs.plugins.room) apply false
    alias(libs.plugins.immagini) apply false
}
