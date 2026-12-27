package ru.staffly.app

import java.security.MessageDigest

internal fun yandexProof(verifier: String): ByteArray =
    MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII))
