import com.android.compose.screenshot.tasks.PreviewScreenshotUpdateTask
import org.jetbrains.kotlin.gradle.tasks.KotlinCompile

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.ksp)
    alias(libs.plugins.room)
    alias(libs.plugins.immagini)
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
        testInstrumentationRunner = "red.filo.app.Corridore"
        // Ha un riavvio in mezzo: la lancia scripts/lib/android-riavvio.mjs.
        testInstrumentationRunnerArguments["notClass"] = "red.filo.app.PercorsoSulTelefonoTest"
        // Una prova ferma sul telefono terrebbe ferma l'uscita dell'app senza dire quale: oltre, è rossa e si vede dove aspetta.
        testInstrumentationRunnerArguments["timeout_msec"] = "180000"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures.compose = true
    testOptions.unitTests.isIncludeAndroidResources = true
    // Il controllo di Google sulle costruzioni definitive vuole librerie sue, fuori da quelle con l'impronta.
    lint.checkReleaseBuilds = false
    experimentalProperties["android.experimental.enableScreenshotTest"] = true
}

// Due edizioni: «file», quella di partenza, e «play», senza ciò che Google non ammette nel Play Store. Le aree vietate stanno
// in src/mani e src/soloFile e in «play» non entrano nel pacchetto, permessi compresi. Non sono varianti di AGP: ogni
// compito cambierebbe nome (patterns/android-aree-e-contratti.md). Una cartella a testa, o si pesterebbero i piedi.
val edizione = providers.gradleProperty("filoEdizione").getOrElse("file")
require(edizione in listOf("file", "play")) { "filoEdizione è «file» o «play», non «$edizione»" }
val perIlPlayStore = edizione == "play"
if (perIlPlayStore) layout.buildDirectory = layout.projectDirectory.dir("build/play")
android.sourceSets.named("main") {
    if (perIlPlayStore) {
        kotlin.directories += "src/soloPlay/kotlin"
    } else {
        kotlin.directories += listOf("src/mani/kotlin", "src/soloFile/kotlin")
        res.directories += "src/mani/res"
        assets.directories += "src/mani/assets"
    }
}
if (perIlPlayStore) {
    // Le prove di un'area che qui non c'è non si possono compilare.
    tasks.withType<KotlinCompile>().configureEach { listOf("mani", "usaleapp", "aggiornamenti", "file").forEach { exclude("red/filo/app/aree/$it/**") } }
} else {
    androidComponents.onVariants { v -> listOf("mani", "soloFile").forEach { v.sources.manifests.addStaticManifestFile("src/$it/AndroidManifest.xml") } }
}

// Le prove sul telefono finto usano un'app finta: deve esserci già.
tasks.matching { it.name == "connectedDebugAndroidTest" }.configureEach { dependsOn(":prova:installDebug") }

// Ogni versione dell'archivio lascia qui il suo schema, che va nel repo: la prova dell'aggiornamento parte da quei file.
val schemiArchivio = layout.projectDirectory.dir("schemi")
room { schemaDirectory(schemiArchivio.asFile.path) }

// Le immagini non stanno nel repo: si rifanno a ogni prova e si guardano. Prima di afterEvaluate il plugin rimetterebbe la
// sua cartella, che sta fra i sorgenti.
afterEvaluate {
    tasks.withType<PreviewScreenshotUpdateTask>().configureEach {
        testEngineInput.referenceImageDir.set(layout.buildDirectory.dir("immagini"))
        // Le viste restano in memoria fino all'ultima, e coi 512 MB di partenza le ultime non si disegnano più.
        maxHeapSize = "1536m"
    }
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
    // Di suo Gradle dà 512 MB, e il plugin delle immagini si tiene circa 2 MB per ognuna che disegna: a 324 non bastavano più.
    maxHeapSize = "4g"
    systemProperty("robolectric.offline", "true")
    systemProperty("robolectric.dependency.dir", layout.buildDirectory.dir("robolectric").get().asFile.path)
    systemProperty("robolectric.enabledSdks", libs.versions.sdk.get())
    // Lo SQLite nativo di Robolectric qui non c'è (vedi sotto), e a preparlo si rompe se la cartella ha uno spazio nel nome.
    systemProperty("robolectric.sqliteMode", "LEGACY")
    systemProperty("filo.schemi", schemiArchivio.asFile.path)
    testLogging.exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
}

// Nelle prove SQLite è lo stesso del telefono, compilato per il computer: le due forme hanno le stesse classi, e deve
// restarne una. Quello di Robolectric sta nell'archivio nativo che non si scarica (vedi sotto).
configurations.matching { it.name.endsWith("UnitTestRuntimeClasspath") }.configureEach {
    exclude(group = "androidx.sqlite", module = "sqlite-bundled-android")
}

// Per android:prepara: vuole tutto ciò che serve agli altri comandi, senza eseguire le prove. Gli archivi di Robolectric
// vanno detti: fra gli ingressi della prova non ci sono. Il doLast serve: di un task senza azioni Gradle non guarda gli
// ingressi, e un file che manca non lo direbbe.
val scaldaCache = tasks.register("scaldaCache") {
    dependsOn("assembleDebug", "assembleDebugAndroidTest", ":prova:assembleDebug", preparaRobolectric)
    inputs.files(provider {
        listOf("testDebugUnitTest", "connectedDebugAndroidTest", "updateDebugScreenshotTest").map { tasks.getByName(it).inputs.files }
    })
    doLast { inputs.files.files }
}

// Due programmi compilati, uno per sistema: chi riscrive la verifica ci mette le impronte di tutti, o su Windows e su Mac
// la costruzione si fermerebbe. La proprietà è `<gruppo>:<nome>:<versione>`, separate da virgole.
providers.gradleProperty("perOgniSistema").orNull?.split(",")?.let { librerie ->
    val sistemi = mapOf("aapt2" to listOf("linux", "windows", "osx"), "layoutlib-runtime" to listOf("linux", "win", "mac", "mac-arm"))
    val tutti = configurations.create("perOgniSistema") { isCanBeConsumed = false }
    scaldaCache.configure { inputs.files(tutti) }
    dependencies {
        librerie.forEach { l -> sistemi.getValue(l.split(":")[1]).forEach { add("perOgniSistema", "$l:$it@jar") } }
    }
}

dependencies {
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.foundation)
    implementation(libs.activity.compose)
    implementation(libs.coroutine.android)
    implementation(libs.room.runtime)
    ksp(libs.room.compiler)
    implementation(libs.sqlite.bundled)
    implementation(libs.work.runtime)
    implementation(libs.okhttp)
    implementation(libs.okhttp.sse)
    implementation(libs.camera.camera2)
    implementation(libs.camera.lifecycle)
    implementation(libs.zxing)
    implementation(libs.webkit)

    testImplementation(platform(libs.compose.bom))
    testImplementation(libs.compose.ui.test)
    testImplementation(libs.junit)
    // Senza la grafica nativa: 165 MB che le prove non usano. Le immagini le disegna src/screenshotTest, e il
    // database ha il suo SQLite (patterns/android-si-costruisce-senza-rete.md).
    testImplementation(libs.robolectric) { exclude(group = "org.robolectric", module = "nativeruntime-dist-compat") }
    testImplementation(libs.test.junit)
    testImplementation(libs.coroutine.test)
    testImplementation(libs.work.testing)
    testImplementation(libs.okhttp.server)
    testRuntimeOnly(libs.sqlite.bundled.jvm)
    kspTest(libs.room.compiler)
    archiviRobolectric(libs.robolectric.android)

    screenshotTestImplementation(platform(libs.compose.bom))
    screenshotTestImplementation(libs.compose.tooling)
    screenshotTestImplementation(libs.compose.tooling.preview)
    screenshotTestImplementation(libs.immagini.api)

    androidTestImplementation(platform(libs.compose.bom))
    androidTestImplementation(libs.compose.ui.test)
    androidTestImplementation(libs.test.core)
    androidTestImplementation(libs.test.runner)
    androidTestImplementation(libs.test.junit)
}
