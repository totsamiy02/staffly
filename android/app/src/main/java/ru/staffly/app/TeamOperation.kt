package ru.staffly.app

import org.json.JSONObject

// Only these employee operations may use the native session.
internal class TeamOperation(input: JSONObject) {
    val path = input.getString("resource")
    val verb = input.getString("verb")
    val body = if (verb == "GET") null else input.optJSONObject("body") ?: JSONObject()

    init {
        validateTeamRoute(verb, path)
    }
}

internal fun validateTeamRoute(verb: String, path: String) {
    val id = "[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}"
    val org = "organizations/$id"
    val member = "members/$id"
    val correction = "schedule/shifts/$id/time-correction"
    val suffix = when (verb) {
        "GET" -> "(?:/(?:availability-members|availability/$id(?:/history)?|availability-shifts/$id/candidates|requests/$id(?:/reviewer-candidates|/task-assignee)?|members|locations|access/roles|schedule/planning|invitations|shifts/$id|$correction|$member/(?:access|profile|personnel|departure(?:/candidates)?)))?"
        "POST" -> "/(?:availability/$id(?:/preview)?|availability-shifts/$id|requests/$id/(?:approve|reject|respond|cancel|transfer-review|task-assignee|return|amend|submit)|locations/$id/members|invitations/(?:code|email|$id/resend)|$member/departure|$correction)"
        "PUT" -> "/$member/(?:access|positions)"
        "PATCH" -> "/$member/personnel"
        "DELETE" -> "/invitations/$id"
        else -> throw ApiFailure(400, "Неизвестная операция.")
    }
    if (!Regex("$org$suffix(?:[?][a-zA-Z0-9%&=+_.~*-]*)?").matches(path)) {
        throw ApiFailure(400, "Недоступная операция с сотрудниками.")
    }
}
