package ru.staffly.app

import org.junit.Assert.assertThrows
import org.junit.Test

class TeamOperationTest {
    private val id = "ded103ba-f7fa-414e-8eb9-2bb390916612"
    private val base = "organizations/$id/members/$id"

    @Test
    fun acceptsOnlySupportedOperations() {
        validateTeamRoute("GET", "$base/profile?locationId=$id&month=2026-12")
        validateTeamRoute("PUT", "$base/positions")
        validateTeamRoute("PATCH", "$base/personnel?locationId=$id")
        validateTeamRoute("POST", "$base/departure")
        assertThrows(ApiFailure::class.java) { validateTeamRoute("DELETE", "$base/positions") }
        assertThrows(ApiFailure::class.java) { validateTeamRoute("GET", "auth/sessions") }
        assertThrows(ApiFailure::class.java) { validateTeamRoute("POST", "$base/../access") }
    }
}
