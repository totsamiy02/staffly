package ru.staffly.app

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** One encrypted grant per installation. The AndroidKeyStore key never enters WebView. */
internal class SessionVault(context: Context) {
    private val storage = context.getSharedPreferences("staffly-session", Context.MODE_PRIVATE)
    private val alias = "staffly.session.v1"
    private val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

    private fun key(): SecretKey {
        (store.getKey(alias, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(KeyGenParameterSpec.Builder(alias,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).build())
        return generator.generateKey()
    }

    private fun cipher(mode: Int, iv: ByteArray? = null): Cipher {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        if (iv == null) cipher.init(mode, key())
        else cipher.init(mode, key(), GCMParameterSpec(128, iv))
        cipher.updateAAD(BuildConfig.API_ORIGIN.toByteArray())
        return cipher
    }

    fun save(session: JSONObject) {
        val grant = JSONObject()
            .put("deviceToken", session.getString("deviceToken"))
            .put("refreshToken", session.getString("refreshToken"))
        val cipher = cipher(Cipher.ENCRYPT_MODE)
        val sealed = cipher.iv + cipher.doFinal(grant.toString().toByteArray())
        check(storage.edit().putString("grant", Base64.encodeToString(sealed, Base64.NO_WRAP)).commit())
    }

    fun read(): JSONObject? {
        val value = storage.getString("grant", null) ?: return null
        return try {
            val bytes = Base64.decode(value, Base64.NO_WRAP)
            val decoder = cipher(Cipher.DECRYPT_MODE, bytes.copyOfRange(0, 12))
            JSONObject(String(decoder.doFinal(bytes, 12, bytes.size - 12), Charsets.UTF_8))
        } catch (_: Exception) {
            clear()
            null
        }
    }

    fun clear() {
        storage.edit().clear().commit()
        store.deleteEntry(alias)
    }
}
