plugins {
    id("com.android.application")
}

val chatterboxUrl = providers.gradleProperty("chatterboxUrl")
    .orElse("http://127.0.0.1:3000/app")
    .get()

android {
    namespace = "com.chatterbox.secure"
    compileSdk = 37

    buildFeatures {
        resValues = true
    }

    defaultConfig {
        applicationId = "com.chatterbox.secure"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
        resValue("string", "chatterbox_url", chatterboxUrl)
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
