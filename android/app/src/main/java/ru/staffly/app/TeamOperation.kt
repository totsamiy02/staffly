package ru.staffly.app

import org.json.JSONObject

// Only these employee, request and schedule operations may use the native session.
internal class TeamOperation(input: JSONObject) {
    val path = input.getString("resource")
    val verb = input.getString("verb")
    val body = if (verb == "GET" || verb == "PREVIEW") null else input.optJSONObject("body") ?: JSONObject()

    init {
        if (verb == "XLSX") throw ApiFailure(400, "Выберите файл для сохранения.")
        validateTeamRoute(verb, path)
        if (path.substringBefore('?').endsWith("/member-actions") && body?.optString("kind") != "POSITION") {
            throw ApiFailure(400, "Доступно только назначение должности.")
        }
    }
}

internal fun validateTeamRoute(verb: String, path: String) {
    val id = "[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}"
    val org = "organizations/$id"
    val eventRoot = "$org/events"
    if (path.length <= 6400 && Regex("$eventRoot(?:[/?].*)?").matches(path)) {
        // AuthContext appends the active location independently of the point filter.
        val params = path.substringAfter('?', "")
        val scoped = when {
            params.matches(Regex("locationId=$id")) -> path.substringBefore('?')
            params.contains('&') -> path.replace(Regex("&locationId=$id$"), "")
            else -> path
        }
        if (scoped.endsWith('?')) throw ApiFailure(400, "Некорректные параметры события.")
        val route = scoped.substringBefore('?')
        val query = scoped.substringAfter('?', "")
        val allowed = when (verb) {
            "GET" -> when {
                Regex("$eventRoot/$id").matches(scoped) -> true
                route.matches(Regex("$eventRoot/members")) -> Regex("shared=(?:true&locationIds=|false&locationIds=$id(?:%2C$id){0,49})").matches(query)
                route.matches(Regex(eventRoot)) -> validEventFilters(query, id)
                else -> false
            }
            "POST" -> Regex("$eventRoot(?:/$id/cancel)?").matches(scoped)
            "PATCH" -> Regex("$eventRoot/$id").matches(scoped)
            else -> false
        }
        if (allowed) return
        throw ApiFailure(400, "Недоступная операция с событием.")
    }
    val attachment = "requests/$id/attachments"
    val requestRoute = when (verb) {
        "GET" -> "requests/(?:mine|staffing|incoming|history)|request-types|vacation-balance|vacation-balances(?:/$id/history)?|vacation-settings|vacation-warnings|vacations"
        "POST" -> "requests|requests/$id/complete-task|request-types|vacation-balances/$id(?:/changes)?|vacation-campaigns(?:/$id/(?:answer|close))?"
        "PATCH" -> "(?:requests|request-types)/$id"
        "PUT" -> "vacation-settings|$attachment"
        "DELETE" -> "request-types/$id|$attachment/$id"
        "PREVIEW" -> "$attachment/$id"
        else -> null
    }
    if (requestRoute != null && Regex("$org/(?:$requestRoute)(?:[?][a-zA-Z0-9%&=+_.~*-]*)?").matches(path)) return
    val member = "members/$id"
    val correction = "schedule/shifts/$id/time-correction"
    if (verb == "GET" && Regex("$org/member-actions/candidates[?]kind=POSITION&targetId=$id&search=[a-zA-Z0-9%+_.~*-]*(?:&locationId=$id)?").matches(path)) return
    val month = "[0-9]{4}-(?:0[1-9]|1[0-2])"
    val exit = "self-exits/$id"
    val draft = "schedule/drafts/$id"
    val reports = "statistics/reports"
    val sheet = "schedule/timesheets/$month"
    val schedule = when (verb) {
        "GET" -> "$exit(?:/$id/candidates)?|schedule(?:/(?:history|mine/upcoming|team-settings|demand|coverage|offer-settings|offer-candidates/$id|offers(?:/$id)?|drafts|discussions))?|$draft(?:/validation)?|$sheet|absences|(?:me|$member)/work-time|statistics/work-time|$reports/(?:options|exports/(?:request/)?$id)"
        "POST" -> "$exit/shifts/$id|member-actions|shifts(?:/batch|/$id/(?:cancel|actual))?|absences/(?:sick|report|$id/cancel)|schedule/(?:positions|templates|shifts/$id/attendance|offers(?:/$id/action)?|partial-offers|demand/versions|drafts)|$draft/(?:proposals|action|response|comments(?:/$id)?)|$sheet/action|$reports/(?:members|preview|export|templates)"
        "PATCH" -> "(?:absences|shifts)/$id|schedule/(?:positions|templates)/$id|$draft"
        "PUT" -> "schedule/(?:offer-settings|team-settings|workload|demand/(?:dates|exception))|$reports/templates/$id"
        "DELETE" -> "$reports/templates/$id"
        "XLSX" -> "$reports/exports/$id/content|$sheet/versions/[1-9][0-9]*/content"
        else -> throw ApiFailure(400, "Неизвестная операция.")
    }
    val suffix = when (verb) {
        "GET" -> "(?:/(?:availability-members|availability/$id(?:/history)?|availability-shifts/$id/candidates|requests/$id(?:/reviewer-candidates|/task-assignee)?|members|locations|access/roles|schedule/planning|invitations|shifts/$id|$correction|$member/(?:access|profile|personnel|departure(?:/candidates)?)))?"
        "POST" -> "/(?:availability/$id(?:/preview)?|availability-shifts/$id|requests/$id/(?:approve|reject|respond|cancel|transfer-review|task-assignee|return|amend|submit)|locations/$id/members|invitations/(?:code|email|$id/resend)|$member/departure|$correction)"
        "PUT" -> "/$member/(?:access|positions)"
        "PATCH" -> "/$member/personnel"
        "DELETE" -> "/invitations/$id"
        "XLSX" -> "/(?:$schedule)"
        else -> throw ApiFailure(400, "Неизвестная операция.")
    }
    if (!Regex("$org(?:$suffix|/(?:$schedule))(?:[?][a-zA-Z0-9%&=+_.~*-]*)?").matches(path)) {
        throw ApiFailure(400, "Недоступная операция.")
    }
}

private fun validEventFilters(query: String, id: String): Boolean {
    if (query.isEmpty()) return true
    val keys = mutableSetOf<String>()
    return query.split('&').all { pair ->
        val key = pair.substringBefore('=')
        val value = pair.substringAfter('=', "")
        keys.add(key) && when (key) {
            "tab" -> value == "upcoming" || value == "past"
            "pointId" -> value == "all" || Regex(id).matches(value)
            "page", "pageSize" -> value.all { it in '0'..'9' } &&
                value.toIntOrNull()?.let { it in 1..(if (key == "page") 100000 else 50) } == true
            "search" -> value.length in 1..1920 && Regex("[a-zA-Z0-9%+_.~*-]+").matches(value) &&
                runCatching { java.net.URLDecoder.decode(value, "UTF-8").length <= 160 }.getOrDefault(false)
            "from", "to" -> Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}").matches(value)
            else -> false
        }
    }
}
