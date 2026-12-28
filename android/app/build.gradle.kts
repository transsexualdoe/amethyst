import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val page = file("src/main/assets/www/index.html")

/** Where the key is that signs the app. It stays outside the project, and without it only debug builds work. */
val signing = Properties().apply {
    val file = System.getenv("AMETHYST_SIGNING")?.let(::File) ?: File(System.getProperty("user.home"), ".amethyst-signing/signing.properties")
    if (file.exists()) file.inputStream().use(::load)
}

android {
    namespace = "app.amethyst.player"
    compileSdk = 36
    buildToolsVersion = "36.0.0"

    defaultConfig {
        applicationId = "app.amethyst.player"
        minSdk = 26
        targetSdk = 36
        // Goes up with every release, or phones refuse the update.
        versionCode = 1
        versionName = "1.0.0"
    }

    signingConfigs {
        if (signing.isNotEmpty()) {
            create("release") {
                storeFile = File(signing.getProperty("storeFile"))
                storePassword = signing.getProperty("storePassword")
                keyAlias = signing.getProperty("keyAlias")
                keyPassword = signing.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        debug {
            // Lies beside an installed copy, and does not touch its data.
            applicationIdSuffix = ".debug"
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("release")
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
        allWarningsAsErrors = true
    }
}

val checkPage = tasks.register("checkPage") {
    val index = page
    doLast {
        check(index.exists()) { "The page is missing. Run “npm run build:android” in the main folder first." }
    }
}
tasks.named("preBuild") { dependsOn(checkPage) }

dependencies {
    implementation("androidx.activity:activity-ktx:1.11.0")
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.webkit:webkit:1.15.0")
    implementation("androidx.media3:media3-exoplayer:1.9.5")
    implementation("androidx.media3:media3-session:1.9.5")
}
