package ru.staffly.app

import org.junit.Assert.assertThrows
import org.junit.Test

class TeamOperationTest {
    private val id = "ded103ba-f7fa-414e-8eb9-2bb390916612"
    private val base = "organizations/$id/members/$id"

    @Test
    fun eventRoutesRequireScopedResourcesAndKnownFilters() {
        val root = "organizations/$id/events"
        validateTeamRoute("GET", "$root?tab=upcoming&pointId=all&page=1&pageSize=10&locationId=$id")
        validateTeamRoute("GET", "$root/members?shared=false&locationIds=$id&locationId=$id")
        validateTeamRoute("POST", "$root/$id/cancel?locationId=$id")
        assertThrows(ApiFailure::class.java) { validateTeamRoute("GET", "$root?locationId=$id&locationId=$id") }
        validateTeamRoute("GET", "$root?tab=past&pointId=all&page=1&search=%D0%90")
        validateTeamRoute("GET", "$root/members?shared=false&locationIds=$id%2C$id")
        validateTeamRoute("GET", "$root/members?shared=true&locationIds=")
        validateTeamRoute("GET", "$root/$id")
        assertThrows(ApiFailure::class.java) { validateTeamRoute("PATCH", "$root/$id&locationId=$id") }
        assertThrows(ApiFailure::class.java) { validateTeamRoute("GET", "$root?&locationId=$id") }
        validateTeamRoute("POST", root)
        validateTeamRoute("PATCH", "$root/$id")
        validateTeamRoute("POST", "$root/$id/cancel")
        for (path in listOf("$root?role=OWNER", "$root?page=0", "$root?pointId=all&pointId=$id",
            "$root/$id/cancel", "$root/members?shared=true&locationIds=$id", "$root/../members")) {
            assertThrows(ApiFailure::class.java) { validateTeamRoute("GET", path) }
        }
        assertThrows(ApiFailure::class.java) { validateTeamRoute("DELETE", "$root/$id") }
        assertThrows(ApiFailure::class.java) { validateTeamRoute("PATCH", root) }
    }

    @Test
    fun requestFilesAndWorkflowsAreScopedByResourceAndVerb() {
        val root = "organizations/$id"
        val files = "$root/requests/$id/attachments"
        validateTeamRoute("GET", "$root/requests/mine?page=1&locationId=$id")
        validateTeamRoute("POST", "$root/requests")
        validateTeamRoute("PUT", files)
        validateTeamRoute("PREVIEW", "$files/$id?locationId=$id")
        validateTeamRoute("DELETE", "$files/$id")
        validateTeamRoute("POST", "$root/vacation-campaigns/$id/answer")
        validateTeamRoute("PUT", "$root/vacation-settings")
        assertThrows(ApiFailure::class.java) { validateTeamRoute("PREVIEW", "$root/members/$id") }
        assertThrows(ApiFailure::class.java) { validateTeamRoute("PUT", "$files/$id") }
        assertThrows(ApiFailure::class.java) { validateTeamRoute("DELETE", "$root/requests/$id") }
        assertThrows(ApiFailure::class.java) { validateTeamRoute("PREVIEW", "$files/../$id") }
    }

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

    @Test
    fun scheduleRoutesCheckVerbResourceAndDownloadBoundary() {
        val root = "organizations/$id"
        validateTeamRoute("GET", "$root/schedule?from=2026-12-01&locationId=$id")
        val exit = "$root/self-exits/$id"
        validateTeamRoute("GET", exit)
        validateTeamRoute("GET", "$exit/$id/candidates?kind=shift&search=&page=1")
        validateTeamRoute("POST", "$exit/shifts/$id")
        assertThrows(ApiFailure::class.java) { validateTeamRoute("POST", "$exit/tasks/$id") }
        assertThrows(ApiFailure::class.java) { validateTeamRoute("DELETE", "$exit/shifts/$id") }
        validateTeamRoute("POST", "$root/shifts/batch")
        validateTeamRoute("GET", "$root/member-actions/candidates?kind=POSITION&targetId=$id&search=&locationId=$id")
        assertThrows(ApiFailure::class.java) {
            validateTeamRoute("GET", "$root/member-actions/candidates?kind=DOCUMENT&targetId=$id&search=")
        }
        validateTeamRoute("PUT", "$root/schedule/team-settings")
        validateTeamRoute("POST", "$root/schedule/drafts/$id/proposals")
        validateTeamRoute("XLSX", "$root/statistics/reports/exports/$id/content")
        validateTeamRoute("XLSX", "$root/schedule/timesheets/2026-12/versions/1/content")
        assertThrows(ApiFailure::class.java) { validateTeamRoute("DELETE", "$root/shifts/$id") }
        assertThrows(ApiFailure::class.java) { validateTeamRoute("GET", "$root/schedule/%2e%2e/members") }
        assertThrows(ApiFailure::class.java) { validateTeamRoute("XLSX", "$root/members") }
        assertThrows(ApiFailure::class.java) { validateTeamRoute("GET", "$root/statistics/reports/exports/$id/content") }
    }
}
