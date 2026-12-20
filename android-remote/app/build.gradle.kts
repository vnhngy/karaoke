plugins {
    id("com.android.application")
}

android {
    namespace = "io.github.vnhngy.karapro.remote"
    compileSdk = 36

    defaultConfig {
        applicationId = "io.github.vnhngy.karapro.remote"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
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
