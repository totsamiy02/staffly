package ru.staffly.app

import android.content.Intent
import android.net.Uri
import android.graphics.Color
import androidx.core.view.WindowCompat
import android.util.Base64
import java.security.SecureRandom
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.Executors

@CapacitorPlugin(name = "Staffly")
class StafflyPlugin : Plugin() {
    // All operations share this queue. Two requests cannot race a token rotation or logout.
    private val queue = Executors.newSingleThreadExecutor()
    private val vault by lazy { SessionVault(context) }
    private val api = StafflyApi()
    private var access: String? = null

    private var browserLogin: Pair<PluginCall, String>? = null
    private var pending: String? = null

    // Older WebViews leave the system insets outside the HTML background.
    @PluginMethod
    fun setBars(call: PluginCall) {
        val theme = call.getString("theme")
        val light = theme == "light"
        activity.runOnUiThread {
            val window = activity.window
            val background = when (theme) {
                "light" -> "#f6f5f8"
                "dark" -> "#151518"
                else -> "#030305"
            }
            window.decorView.setBackgroundColor(Color.parseColor(background))
            val controller = WindowCompat.getInsetsController(window, window.decorView)
            controller.isAppearanceLightStatusBars = light
            controller.isAppearanceLightNavigationBars = light
            call.resolve()
        }
    }

    private fun authenticate(path: String, data: JSONObject) =
        accept(api.request("auth/mobile/$path", data))

    private fun accept(session: JSONObject): JSONObject {
        pending = null
        vault.save(session)
        access = session.getString("accessToken")
        return JSONObject().put("user", session.getJSONObject("user"))
    }

    private fun refresh(): JSONObject {
        val grant = vault.read() ?: throw ApiFailure(401, "Войдите в аккаунт.")
        return try {
            authenticate("refresh", grant)
        } catch (error: ApiFailure) {
            if (error.status == 401) {
                access = null
                vault.clear()
            }
            throw error
        }
    }

    private fun authorized(path: String, data: JSONObject? = null, method: String = "GET", output: (() -> java.io.OutputStream)? = null): JSONObject {
        val token = access
        if (token != null) {
            try {
                return api.request(path, data, access = token, method = method, output = output)
            } catch (error: ApiFailure) {
                if (error.status != 401) throw error
            }
        }
        refresh()
        return api.request(path, data, access = access, method = method, output = output)
    }

    private fun logout(): JSONObject {
        val grant = vault.read()
        access = null
        vault.clear()
        if (grant != null) api.request("auth/mobile/logout", grant)
        return JSONObject()
    }

    private fun document(name: String): JSONObject {
        val path = when (name) {
            "account" -> "/app/settings?section=security"
            "contacts" -> "/contacts"
            "guide" -> "/guide"
            "privacy" -> "/privacy-policy"
            "consent" -> "/personal-data-consent"
            "terms" -> "/terms"
            else -> throw ApiFailure(400, "Неизвестный документ.")
        }
        val url = Uri.parse(BuildConfig.SITE_ORIGIN + path)
        context.startActivity(Intent(Intent.ACTION_VIEW, url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        return JSONObject()
    }

    private fun encoded(bytes: ByteArray) =
        Base64.encodeToString(bytes, Base64.NO_PADDING or Base64.URL_SAFE or Base64.NO_WRAP)

    private fun startBrowser(call: PluginCall) {
        if (!api.request("auth/yandex/status").getBoolean("enabled")) {
            throw ApiFailure(503, "Вход через Яндекс не настроен.")
        }
        val verifier = encoded(ByteArray(32).also { SecureRandom().nextBytes(it) })
        val challenge = encoded(yandexProof(verifier))
        // The provider callback and this start URL must share the same browser cookie origin.
        val start = BuildConfig.SITE_ORIGIN.replace("127.0.0.1", "localhost") +
            "/api/auth/yandex/android/start?challenge=" + challenge
        browserLogin?.first?.reject("Вход отменён.", "CANCELLED")
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(start)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        browserLogin = Pair(call, verifier)
    }

    override fun handleOnNewIntent(intent: Intent) {
        val link = intent.data ?: return
        if (link.scheme != "ru.staffly.app" || link.host != "oauth" || link.path != "/finish") return
        queue.execute {
            val (call, verifier) = browserLogin ?: return@execute
            browserLogin = null
            respond(call) {
                val code = link.getQueryParameter("code") ?: throw ApiFailure(400, "Вход отменён.")
                val proof = JSONObject().put("code", code).put("verifier", verifier)
                val result = api.request("auth/yandex/android/exchange", proof)
                if (result.has("pending")) {
                    pending = result.getString("pending")
                    JSONObject().put("email", result.getString("email")).put("mode", result.getString("mode"))
                } else accept(result)
            }
        }
    }

    @PluginMethod
    fun perform(call: PluginCall) {
        val action = call.getString("action")
        val payload = call.getObject("payload") ?: JSObject()
        if (action == "saveWorkbook" || action == "saveAttachment") {
            val name = payload.optString("name")
            val attachment = action == "saveAttachment"
            val type = if (attachment) attachmentTypes[name.substringAfterLast('.').lowercase()] else XLSX_TYPE
            if (attachment && (type == null || name.length !in 1..240 || name.any { it == '/' || it == '\\' || it.isISOControl() })) {
                call.reject("Недопустимое имя файла.")
                return
            }
            if (!attachment && !name.matches(Regex("Staffly[-_a-zA-Z0-9]{1,90}[.]xlsx"))) {
                call.reject("Недопустимое имя файла.")
                return
            }
            val picker = Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(type).putExtra(Intent.EXTRA_TITLE, name)
            startActivityForResult(call, picker, "saveWorkbookResult")
            return
        }
        queue.execute {
            respond(call) {
                when (action) {
                    "yandex" -> { startBrowser(call); null }
                    "cancelYandex" -> {
                        browserLogin?.first?.reject("Вход отменён.", "CANCELLED")
                        browserLogin = null
                        pending = null
                        JSONObject()
                    }
                    "completeYandex" -> {
                        val secret = pending ?: throw ApiFailure(400, "Начните вход заново.")
                        accept(api.request("auth/yandex/android/complete", payload, pending = secret))
                    }
                    "restore" -> if (vault.read() == null) JSONObject() else refresh()
                    "versions" -> api.request("public/registration-documents")
                    "register", "resend-verification", "forgot-password", "reset-password" ->
                        api.request("auth/$action", payload)
                    "verify-email", "login" -> authenticate(action, payload)
                    "team" -> TeamOperation(payload).let { authorized(it.path, it.body, it.verb) }
                    "organizations" -> authorized("organizations")
                    "notifications" -> authorized("notifications")
                    "sessions" -> authorized("auth/sessions")
                    "logout" -> logout()
                    "document" -> document(payload.optString("name"))
                    "accountSite" -> document("account")
                    "systemAlerts" -> {
                        context.startActivity(Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                            .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, context.packageName)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                        JSONObject()
                    }
                    else -> {
                        val route = workspaceRoute(action.orEmpty(), payload)
                        val result = authorized(route.path, if (route.method in listOf("GET","DELETE")) null else payload.optJSONObject("body") ?: JSONObject(), route.method)
                        if (action in listOf("deleteConfirm","emailConfirm","logoutAll")) {
                            access = null
                            vault.clear()
                        }
                        result
                    }
                }
            }
        }
    }

    @com.getcapacitor.annotation.ActivityCallback
    private fun saveWorkbookResult(call: PluginCall?, result: androidx.activity.result.ActivityResult) {
        if (call == null) return
        val uri = result.data?.data
        if (result.resultCode != android.app.Activity.RESULT_OK || uri == null || uri.scheme != "content") {
            call.reject("Сохранение отменено.", "CANCELLED")
            return
        }
        queue.execute {
            respond(call) {
                val path = call.getObject("payload")?.getString("resource") ?: throw ApiFailure(400, "Не выбран отчёт.")
                validateTeamRoute(if (call.getString("action") == "saveAttachment") "PREVIEW" else "XLSX", path)
                authorized(path, output = { context.contentResolver.openOutputStream(uri, "wt") ?: throw IOException() })
            }
        }
    }

    private fun respond(call: PluginCall, operation: () -> JSONObject?) {
        try {
            val result = operation() ?: return
            call.resolve(JSObject.fromJSONObject(result))
        } catch (error: ApiFailure) {
            val code = if (call.getString("action") == "team" && error.status != 401) error.reason ?: error.status.toString() else error.status.toString()
            val info = JSObject()
            info.put("status", error.status)
            if (call.getString("action") == "team") {
                info.put("errors", error.details?.opt("errors"))
                info.put("errorId", error.details?.opt("errorId"))
            }
            call.reject(error.message ?: "Ошибка запроса", code, info)
        } catch (_: IOException) {
            call.reject("Нет соединения с сервером Staffly. Повторите попытку.", "NETWORK")
        } catch (_: Exception) {
            call.reject("Не удалось выполнить операцию. Попробуйте ещё раз.", "CLIENT")
        }
    }

    override fun handleOnDestroy() {
        queue.shutdown()
        super.handleOnDestroy()
    }
}
