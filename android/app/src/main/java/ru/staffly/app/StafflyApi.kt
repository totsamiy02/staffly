package ru.staffly.app

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

internal class ApiFailure(val status: Int, message: String, val reason: String? = null, val details: JSONObject? = null) : Exception(message)

internal const val XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

internal class StafflyApi {
    private val http = OkHttpClient.Builder()
        // Retire idle sockets before the API closes them after five seconds.
        .connectionPool(okhttp3.ConnectionPool(5, 4, TimeUnit.SECONDS))
        .callTimeout(20, TimeUnit.SECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .retryOnConnectionFailure(false)
        .build()

    // The file picker can outlive an idle connection. Only retry read-only downloads.
    private val downloads = http.newBuilder().retryOnConnectionFailure(true).build()

    fun request(path: String, data: JSONObject? = null, access: String? = null, pending: String? = null, method: String = if (data == null) "GET" else "POST", output: (() -> java.io.OutputStream)? = null): JSONObject {
        if (BuildConfig.API_ORIGIN.isEmpty()) throw ApiFailure(503, "Адрес сервера не настроен.")
        val builder = Request.Builder().url(BuildConfig.API_ORIGIN + "/api/" + path)
            .header("User-Agent", "StafflyAndroid/" + BuildConfig.VERSION_NAME + " Android")
            .header("Accept", if (output == null) "application/json" else "$XLSX_TYPE, application/json")
        if (pending != null) builder.header("X-Staffly-Pending", pending)
        if (access != null) builder.header("Authorization", "Bearer $access")
        when (method) {
            "DELETE" -> builder.delete()
            "PUT" -> if (path == "profile/avatar/stage" || path == "organization-logos/stage") {
                val image = data!!.getString("image")
                if (image.length > 5000000) throw ApiFailure(413, "Уменьшите изображение.")
                builder.put(android.util.Base64.decode(image, 0).toRequestBody("image/jpeg".toMediaType()))
            } else builder.put(data.toString().toRequestBody("application/json".toMediaType()))
            "POST", "PATCH" -> builder.method(method, data.toString().toRequestBody("application/json".toMediaType()))
        }
        val client = if (output != null && method == "GET") downloads else http
        client.newCall(builder.build()).execute().use { response ->
            if (output != null && response.isSuccessful) {
                if (response.header("Content-Type")?.substringBefore(";") != XLSX_TYPE) throw ApiFailure(415, "Ожидается отчёт Excel.")
                output().use { file -> response.body!!.byteStream().copyTo(file) }
                return JSONObject()
            }
            if (response.code == 204) return JSONObject()
            if (response.isSuccessful && path.startsWith("media/v2/")) {
                val mime = response.header("Content-Type")?.substringBefore(";")
                if (mime !in listOf("image/jpeg","image/png","image/webp")) throw ApiFailure(415, "Недоступное изображение")
                val bytes = response.body!!.source().apply { if (request(5000001L)) throw ApiFailure(413, "Слишком большой файл") }.readByteArray()
                return JSONObject().put("src", "data:$mime;base64," + android.util.Base64.encodeToString(bytes, 2))
            }
            val text = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                val message = runCatching { JSONObject(text).getString("message") }.getOrNull()
                val invalidPassword = response.code == 401 && (message == "Текущий пароль указан неверно." ||
                    runCatching { JSONObject(text).optString("code") }.getOrNull() == "INVALID_PASSWORD")
                throw ApiFailure(if (invalidPassword) 422 else response.code, message ?: "Сервер отклонил запрос.", runCatching { JSONObject(text).getString("code") }.getOrNull(), runCatching { JSONObject(text) }.getOrNull())
            }
            return JSONObject(text)
        }
    }
}
