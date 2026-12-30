// Due depositi soli, per i plugin e per le librerie: un indirizzo in più è un posto in più da cui può arrivare codice.
// I comandi di npm passano filoDeposito, la cartella che android:prepara ha riempito, e la rete non si usa; chi apre il
// progetto con Android Studio non lo passa. I due blocchi sono uguali: il primo gira prima di tutto e non vede l'altro.
pluginManagement {
    val deposito = providers.gradleProperty("filoDeposito").orNull
    repositories {
        if (deposito != null) {
            maven { url = File(deposito).toURI() }
        } else {
            google()
            mavenCentral()
        }
    }
}

dependencyResolutionManagement {
    val deposito = providers.gradleProperty("filoDeposito").orNull
    repositoriesMode = RepositoriesMode.FAIL_ON_PROJECT_REPOS
    repositories {
        if (deposito != null) {
            maven { url = File(deposito).toURI() }
        } else {
            google()
            mavenCentral()
        }
    }
}

rootProject.name = "filo-android"
include(":app")
include(":prova")
