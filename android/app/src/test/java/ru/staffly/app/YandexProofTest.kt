package ru.staffly.app

import java.util.Base64
import org.junit.Assert.assertEquals
import org.junit.Test

class YandexProofTest {
    @Test
    fun challengeMatchesRfc7636AppendixB() {
        val proof = yandexProof("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")
        assertEquals("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
            Base64.getUrlEncoder().withoutPadding().encodeToString(proof))
    }
}
