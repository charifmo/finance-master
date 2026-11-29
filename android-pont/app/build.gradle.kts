plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "ma.financemaster.pont"
    compileSdk = 34

    defaultConfig {
        applicationId = "ma.financemaster.pont"
        minSdk = 28            // Health Connect : Android 9 et plus (intégré au système à partir d'Android 14)
        targetSdk = 34
        versionCode = 8
        versionName = "1.5"
    }

    //  Une clé de signature FIXE (dans le dépôt) : chaque nouvel APK s'installe PAR-DESSUS le précédent.
    //  Elle n'a aucune valeur secrète — elle ne protège rien, elle évite seulement « signature différente, désinstallez ».
    signingConfigs {
        create("pont") {
            storeFile = file("../pont-sante.keystore")
            storePassword = "pontsante"
            keyAlias = "pont"
            keyPassword = "pontsante"
        }
    }
    buildTypes {
        getByName("debug") { signingConfig = signingConfigs.getByName("pont") }
        getByName("release") {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("pont")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.health.connect:connect-client:1.1.0-alpha07")
    implementation("androidx.work:work-runtime-ktx:2.9.0")
    implementation("com.google.guava:listenablefuture:1.0")   // v1.5 — lire l'état de la tâche (WorkInfo)
    implementation("androidx.activity:activity-ktx:1.8.2")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.6.2")
    implementation("androidx.core:core-ktx:1.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.7.3")
}
