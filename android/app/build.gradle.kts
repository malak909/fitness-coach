plugins {
    id("com.android.application")
}

android {
    namespace = "com.tonymalak.fitnesscoach"
    compileSdk = 37

    defaultConfig {
        applicationId = "com.tonymalak.fitnesscoach"
        // 29 is the floor for writing to Downloads through MediaStore, which is
        // how the backup export saves its file.
        minSdk = 29
        targetSdk = 37
        versionCode = 1
        versionName = "1.0"
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // Signed with the debug key so there is an installable release APK
            // without setting up a keystore. Fine for sideloading; a Play Store
            // upload would need a real one.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        buildConfig = true
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.18.0")
    implementation("androidx.activity:activity:1.13.0")
    implementation("androidx.core:core:1.19.1")
}
