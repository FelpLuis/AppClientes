package br.com.updown.noc_cliente

import android.content.Context
import android.telephony.TelephonyManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        // Operadora dos dados móveis para o diagnóstico do chamado
        // (lib/dados/diagnostico_do_aparelho.dart). Canal próprio porque os plugins de
        // operadora estão parados há anos, e isto é uma linha do TelephonyManager.
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "br.com.updown/rede")
            .setMethodCallHandler { chamada, resposta ->
                if (chamada.method == "operadora") resposta.success(operadora()) else resposta.notImplemented()
            }
    }

    /**
     * Nome da rede em que o celular está registrado agora (no roaming, a do lugar, não a
     * do chip) — sem permissão de telefone. Cai para a do chip quando a rede não diz.
     */
    private fun operadora(): String? {
        val tm = getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager ?: return null
        return tm.networkOperatorName?.trim()?.takeIf { it.isNotEmpty() }
            ?: tm.simOperatorName?.trim()?.takeIf { it.isNotEmpty() }
    }
}
