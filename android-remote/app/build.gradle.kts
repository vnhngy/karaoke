plugins {
    id("com.android.application")
}

android {
    namespace = "io.github.vnhngy.karapro.remote"
    compileSdk = 36

    defaultConfig {
        minSdk = 26
        targetSdk = 36
        versionCode = 2
        versionName = "1.1"
    }

    // Zwei Apps aus derselben Hülle: Fernbedienung (Remote) und die normale KaraPro-App (Bühne)
    flavorDimensions += "app"
    productFlavors {
        create("remote") {
            dimension = "app"
            applicationId = "io.github.vnhngy.karapro.remote"
        }
        create("tv") {
            dimension = "app"
            applicationId = "io.github.vnhngy.karapro.tv"
            versionCode = 1
            versionName = "1.0"
        }
        // Handy-App zum Mitsingen: Code eingeben oder QR-Code scannen
        create("handy") {
            dimension = "app"
            applicationId = "io.github.vnhngy.karapro.handy"
            versionCode = 1
            versionName = "1.0"
        }
        create("buehne") {
            dimension = "app"
            applicationId = "io.github.vnhngy.karapro"
            versionCode = 1
            versionName = "1.0"
        }
    }

    // Feste Signatur (aus GitHub-Secret), damit spätere Updates über die alte App installiert werden können
    val ksFile = System.getenv("KS_FILE")
    signingConfigs {
        if (ksFile != null) {
            create("release") {
                storeFile = file(ksFile)
                storePassword = System.getenv("KS_PASS")
                keyAlias = "karapro"
                keyPassword = System.getenv("KS_PASS")
            }
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = if (ksFile != null) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
