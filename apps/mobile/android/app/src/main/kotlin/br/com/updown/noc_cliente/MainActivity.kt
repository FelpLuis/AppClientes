package br.com.updown.noc_cliente

import android.content.Context
import android.net.wifi.WifiManager
import android.os.Build
import android.telephony.CellSignalStrength
import android.telephony.CellSignalStrengthCdma
import android.telephony.CellSignalStrengthGsm
import android.telephony.CellSignalStrengthLte
import android.telephony.CellSignalStrengthNr
import android.telephony.CellSignalStrengthTdscdma
import android.telephony.CellSignalStrengthWcdma
import android.telephony.TelephonyManager
import androidx.annotation.RequiresApi
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        // Operadora dos dados móveis para o diagnóstico do chamado
        // (lib/dados/diagnostico_do_aparelho.dart) e os detalhes da tela "Status da minha
        // conexão" (lib/dados/detalhes_da_rede.dart). Canal próprio porque os plugins de
        // operadora estão parados há anos, e isto é uma linha do TelephonyManager.
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "br.com.updown/rede")
            .setMethodCallHandler { chamada, resposta ->
                when (chamada.method) {
                    "operadora" -> resposta.success(operadora())
                    "detalhes" -> resposta.success(detalhes())
                    else -> resposta.notImplemented()
                }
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

    /**
     * O que o sistema conta sem permissão de telefone: sinal, faixa e velocidade do link
     * do Wi-Fi; operadora, geração (4G/5G) e sinal dos dados móveis. Cada pedaço falha
     * sozinho e só fica de fora do mapa.
     */
    private fun detalhes(): Map<String, Any?> {
        val d = mutableMapOf<String, Any?>()

        val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        try {
            @Suppress("DEPRECATION")
            val info = wm?.connectionInfo
            if (info != null) {
                info.rssi.takeIf { it in -110..-1 }?.let { d["sinalWifiDbm"] = it }
                info.linkSpeed.takeIf { it > 0 }?.let { d["velocidadeDoLinkMbps"] = it }
                info.frequency.takeIf { it > 0 }?.let { d["frequenciaMhz"] = it }
            }
        } catch (_: SecurityException) {
        }

        val tm = getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
        d["operadora"] = operadora()
        try {
            d["roaming"] = tm?.isNetworkRoaming
        } catch (_: SecurityException) {
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val celulas = tm?.signalStrength?.cellSignalStrengths.orEmpty()
                // No 5G "não autônomo" vêm as duas, LTE e NR: o que o cliente vê na
                // barra de status é 5G.
                val celula = celulas.firstOrNull { it is CellSignalStrengthNr } ?: celulas.firstOrNull()
                if (celula != null) {
                    d["geracao"] = geracao(celula)
                    d["nivelDoSinalMovel"] = celula.level
                    celula.dbm.takeIf { it in -150..-20 }?.let { d["sinalMovelDbm"] = it }
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                tm?.signalStrength?.level?.let { d["nivelDoSinalMovel"] = it }
            }
        } catch (_: SecurityException) {
        }
        return d
    }

    @RequiresApi(Build.VERSION_CODES.Q)
    private fun geracao(c: CellSignalStrength): String? = when (c) {
        is CellSignalStrengthNr -> "5G"
        is CellSignalStrengthLte -> "4G"
        is CellSignalStrengthWcdma, is CellSignalStrengthTdscdma -> "3G"
        is CellSignalStrengthGsm, is CellSignalStrengthCdma -> "2G"
        else -> null
    }
}
