plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "red.filo.app"
    compileSdk {
        version = release(libs.versions.sdk.get().toInt()) { minorApiLevel = libs.versions.sdkMinore.get().toInt() }
    }
    buildToolsVersion = libs.versions.strumentiSdk.get()

    defaultConfig {
        applicationId = "red.filo.app"
        minSdk = libs.versions.sdkMinimo.get().toInt()
        targetSdk = libs.versions.sdk.get().toInt()
        versionCode = 1
        versionName = "0.0.1"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures.compose = true
    testOptions.unitTests.isIncludeAndroidResources = true
}

// Gli archivi android-all Robolectric li cercherebbe da sé su repo1.maven.org, che risponde 429 a ogni richiesta (#3121):
// dichiarati qui stanno fra le impronte, android:prepara li porta nel deposito, e Robolectric resta senza rete.
val archiviRobolectric = configurations.create("archiviRobolectric") {
    isCanBeConsumed = false
    isTransitive = false
}
val preparaRobolectric = tasks.register<Sync>("preparaRobolectric") {
    from(archiviRobolectric)
    into(layout.buildDirectory.dir("robolectric"))
}
tasks.withType<Test>().configureEach {
    dependsOn(preparaRobolectric)
    systemProperty("robolectric.offline", "true")
    systemProperty("robolectric.dependency.dir", layout.buildDirectory.dir("robolectric").get().asFile.path)
    systemProperty("robolectric.enabledSdks", libs.versions.sdk.get())
    testLogging.exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
}

// Per android:prepara: vuole tutto ciò che serve agli altri comandi, senza eseguire le prove. Gli archivi di Robolectric
// vanno detti: fra gli ingressi della prova non ci sono. Il doLast serve: di un task senza azioni Gradle non guarda gli
// ingressi, e un file che manca non lo direbbe.
val scaldaCache = tasks.register("scaldaCache") {
    dependsOn("assembleDebug", "assembleDebugAndroidTest", preparaRobolectric)
    inputs.files(provider { listOf("testDebugUnitTest", "connectedDebugAndroidTest").map { tasks.getByName(it).inputs.files } })
    doLast { inputs.files.files }
}

// aapt2 è un binario per sistema: chi riscrive la verifica ci mette le impronte di tutti e tre, o su Windows e su Mac la
// costruzione si fermerebbe.
providers.gradleProperty("aapt2PerOgniSistema").orNull?.let { versione ->
    val aapt2 = configurations.create("aapt2PerOgniSistema") { isCanBeConsumed = false }
    scaldaCache.configure { inputs.files(aapt2) }
    dependencies { listOf("linux", "windows", "osx").forEach { add("aapt2PerOgniSistema", "com.android.tools.build:aapt2:$versione:$it@jar") } }
}

dependencies {
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.foundation)
    implementation(libs.activity.compose)

    testImplementation(platform(libs.compose.bom))
    testImplementation(libs.compose.ui.test)
    testImplementation(libs.junit)
    // Senza la grafica nativa: 165 MB che Maven Central rifiuta per ore. Serve a chi prova un database o un'immagine
    // disegnata, e allora torna (patterns/android-si-costruisce-senza-rete.md).
    testImplementation(libs.robolectric) { exclude(group = "org.robolectric", module = "nativeruntime-dist-compat") }
    testImplementation(libs.test.junit)
    archiviRobolectric(libs.robolectric.android)

    androidTestImplementation(platform(libs.compose.bom))
    androidTestImplementation(libs.compose.ui.test)
    androidTestImplementation(libs.test.core)
    androidTestImplementation(libs.test.runner)
    androidTestImplementation(libs.test.junit)
}
