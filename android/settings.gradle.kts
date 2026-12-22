// Due depositi soli, per i plugin e per le librerie: un indirizzo in più è un posto in più da cui può arrivare codice.
pluginManagement {
    repositories {
        google()
        mavenCentral()
    }
}

dependencyResolutionManagement {
    repositoriesMode = RepositoriesMode.FAIL_ON_PROJECT_REPOS
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "filo-android"
include(":app")
