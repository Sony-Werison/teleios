plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "app.teleios.android"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.teleios.android"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
        // GitHub Pages: abre sem login da Vercel e já está liberado no Supabase para o login do Google.
        buildConfigField("String", "BASE_URL", "\"https://sony-werison.github.io/teleios/\"")
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    buildTypes {
        // Os testes usam a página do próprio repositório, servida por android/test-server.cjs.
        debug {
            applicationIdSuffix = ".debug"
            buildConfigField("String", "BASE_URL", "\"http://localhost:3000/\"")
        }
        // Sai sem assinatura: a chave não fica no repositório (veja android/README.md).
        release { isMinifyEnabled = false }
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.browser:browser:1.8.0")
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("androidx.input:input-motionprediction:1.0.0")
    implementation("androidx.webkit:webkit:1.14.0")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test:core-ktx:1.6.1")
    androidTestImplementation("androidx.test.ext:junit-ktx:1.2.1")
}
