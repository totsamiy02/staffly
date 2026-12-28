package ru.staffly.app

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

internal class ApiFailure(val status: Int, message: String, val reason: String? = null) : Exception(message)

internal class StafflyApi {
    private val http = OkHttpClient.Builder()
        .callTimeout(20, TimeUnit.SECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .retryOnConnectionFailure(false)
        .build()

    fun request(path: String, data: JSONObject? = null, access: String? = null, pending: String? = null, method: String = if (data == null) "GET" else "POST"): JSONObject {
        if (BuildConfig.API_ORIGIN.isEmpty()) throw ApiFailure(503, "Адрес сервера не настроен.")
        val builder = Request.Builder().url(BuildConfig.API_ORIGIN + "/api/" + path)
            .header("User-Agent", "StafflyAndroid/" + BuildConfig.VERSION_NAME + " Android")
            .header("Accept", "application/json")
        if (pending != null) builder.header("X-Staffly-Pending", pending)
        if (access != null) builder.header("Authorization", "Bearer $access")
        when (method) {
            "DELETE" -> builder.delete()
            "PUT" -> {
                val image = data!!.getString("image")
                if (image.length > 5000000) throw ApiFailure(413, "Уменьшите изображение.")
                builder.put(android.util.Base64.decode(image, 0).toRequestBody("image/jpeg".toMediaType()))
            }
            "POST", "PUT", "PATCH" -> builder.method(method, data.toString().toRequestBody("application/json".toMediaType()))
        }
        http.newCall(builder.build()).execute().use { response ->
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
                throw ApiFailure(if (invalidPassword) 422 else response.code, message ?: "Сервер отклонил запрос.", runCatching { JSONObject(text).getString("code") }.getOrNull())
            }
            return JSONObject(text)
        }
    }
}
