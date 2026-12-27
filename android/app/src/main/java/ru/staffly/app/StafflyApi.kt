package ru.staffly.app

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

internal class ApiFailure(val status: Int, message: String) : Exception(message)

internal class StafflyApi {
    private val http = OkHttpClient.Builder()
        .callTimeout(20, TimeUnit.SECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .retryOnConnectionFailure(false)
        .build()

    fun request(path: String, data: JSONObject? = null, access: String? = null, pending: String? = null): JSONObject {
        if (BuildConfig.API_ORIGIN.isEmpty()) throw ApiFailure(503, "Адрес сервера не настроен.")
        val builder = Request.Builder().url(BuildConfig.API_ORIGIN + "/api/" + path)
            .header("User-Agent", "StafflyAndroid/" + BuildConfig.VERSION_NAME + " Android")
            .header("Accept", "application/json")
        if (pending != null) builder.header("X-Staffly-Pending", pending)
        if (access != null) builder.header("Authorization", "Bearer $access")
        if (data != null) builder.post(data.toString().toRequestBody("application/json".toMediaType()))
        http.newCall(builder.build()).execute().use { response ->
            if (response.code == 204) return JSONObject()
            val text = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                val message = runCatching { JSONObject(text).getString("message") }.getOrNull()
                throw ApiFailure(response.code, message ?: "Сервер отклонил запрос.")
            }
            return JSONObject(text)
        }
    }
}
