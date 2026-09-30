plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

android {
    namespace = "br.com.updown.noc_cliente"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        // flutter_local_notifications usa java.time; o desugaring leva isso ao Android antigo.
        isCoreLibraryDesugaringEnabled = true
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // TODO: Specify your own unique Application ID (https://developer.android.com/studio/build/application-id.html).
        applicationId = "br.com.updown.noc_cliente"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName

        firebaseDoGoogleServices()?.forEach { (nome, valor) -> resValue("string", nome, valor) }
    }

    // Os recursos do Firebase acima são `resValue`, que o AGP desliga por padrão.
    buildFeatures {
        resValues = true
    }

    buildTypes {
        release {
            // TODO: Add your own signing config for the release build.
            // Signing with the debug keys for now, so `flutter run --release` works.
            signingConfig = signingConfigs.getByName("debug")
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}

dependencies {
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.4")
}

/**
 * Notificação com o app fechado (Firebase Cloud Messaging).
 *
 * Lê `android/app/google-services.json` — o arquivo que o console do Firebase entrega
 * em "Adicionar app Android" — e gera os mesmos recursos que o plugin
 * `com.google.gms.google-services` geraria. Sem o plugin de propósito: ele exige o
 * arquivo em todo build, e o APK sem Firebase precisa continuar compilando (o app avisa
 * pelo socket enquanto estiver aberto). O arquivo fica fora do git (.gitignore).
 */
fun firebaseDoGoogleServices(): Map<String, String>? {
    val arquivo = file("google-services.json")
    if (!arquivo.exists()) {
        logger.warn("google-services.json ausente: APK sem notificação com o app fechado")
        return null
    }
    val pacote = "br.com.updown.noc_cliente"
    val json = groovy.json.JsonSlurper().parse(arquivo) as Map<*, *>
    val projeto = json["project_info"] as Map<*, *>
    val cliente = (json["client"] as List<*>).map { it as Map<*, *> }.firstOrNull {
        val info = it["client_info"] as Map<*, *>
        (info["android_client_info"] as Map<*, *>)["package_name"] == pacote
    } ?: throw GradleException("google-services.json não tem o app $pacote — baixe o do app Android certo")
    val appId = (cliente["client_info"] as Map<*, *>)["mobilesdk_app_id"] as String
    val chave = ((cliente["api_key"] as List<*>).first() as Map<*, *>)["current_key"] as String
    return mapOf(
        "google_app_id" to appId,
        "gcm_defaultSenderId" to projeto["project_number"].toString(),
        "google_api_key" to chave,
        "google_crash_reporting_api_key" to chave,
        "project_id" to projeto["project_id"].toString(),
        "google_storage_bucket" to (projeto["storage_bucket"]?.toString() ?: ""),
    )
}
