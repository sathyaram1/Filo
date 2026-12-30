// Un'app finta su cui provare «Filo può usare le altre app»: non esce mai dal repo e dai telefoni finti. Senza librerie, così
// non ne servono di nuove, e senza prove sue: le ha :app, che la installa accanto a sé.
plugins {
    alias(libs.plugins.android.application)
}

android {
    namespace = "red.filo.prova"
    compileSdk {
        version = release(libs.versions.sdk.get().toInt()) { minorApiLevel = libs.versions.sdkMinore.get().toInt() }
    }
    buildToolsVersion = libs.versions.strumentiSdk.get()

    defaultConfig {
        applicationId = "red.filo.prova"
        // Prima di Android 14 Filo le altre app non le usa.
        minSdk = 34
        targetSdk = libs.versions.sdk.get().toInt()
        versionCode = 1
        versionName = "1"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

androidComponents.beforeVariants {
    it.enableAndroidTest = false
    it.hostTests.values.forEach { prova -> prova.enable = false }
}
