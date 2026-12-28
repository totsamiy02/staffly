package ru.staffly.app

import org.json.JSONObject

internal data class WorkspaceRoute(val method: String, val path: String)

internal fun workspaceRoute(action: String, payload: JSONObject): WorkspaceRoute {
    fun uuid(key: String): String {
        val value = payload.optString(key)
        if (!Regex("[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}").matches(value))
            throw ApiFailure(400, "Некорректный идентификатор.")
        return value
    }
    val id by lazy { uuid("id") }
    val point by lazy { if (payload.has("point")) "?locationId=" + uuid("point") else "" }
    val scope by lazy { if (payload.has("id")) "?organizationId=$id" else "" }
    val page = payload.optInt("page", 1).coerceAtLeast(1)
    return when (action) {
        "inbox" -> {
            val cursor = payload.optString("cursor")
            if (cursor.length > 512) throw ApiFailure(400, "Некорректная страница.")
            WorkspaceRoute("GET", "notifications" + if (cursor.isEmpty()) "" else "?cursor=" + android.net.Uri.encode(cursor))
        }
        "mark" -> {
            val key = payload.optString("id")
            if (!Regex("(event|invite):[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}").matches(key))
                throw ApiFailure(400, "Некорректное уведомление.")
            WorkspaceRoute("POST", "notifications/$key/read")
        }
        "readAll" -> WorkspaceRoute("POST", "notifications/read-all")
        "profile" -> WorkspaceRoute("GET", "profile")
        "saveProfile" -> WorkspaceRoute("PATCH", "profile")
        "avatar" -> WorkspaceRoute("PUT", "profile/avatar/stage")
        "logo" -> WorkspaceRoute("PUT", "organization-logos/stage")
        "media" -> WorkspaceRoute("GET", "media/v2/$id")
        "locations" -> WorkspaceRoute("GET", "organizations/$id/locations")
        "workspace" -> WorkspaceRoute("GET", "organizations/$id$point")
        "createOrg" -> WorkspaceRoute("POST", "organizations")
        "invites" -> WorkspaceRoute("GET", "invitations")
        "accept" -> WorkspaceRoute("POST", "invitations/$id/accept")
        "reject" -> WorkspaceRoute("POST", "invitations/$id/reject")
        "preview" -> WorkspaceRoute("POST", "invitations/code/preview")
        "join" -> WorkspaceRoute("POST", "invitations/code/accept")
        "leaveInfo" -> WorkspaceRoute("GET", "organizations/$id/leave")
        "leave" -> WorkspaceRoute("POST", "organizations/$id/leave")
        "mail" -> WorkspaceRoute("GET", "profile/email-preferences$scope")
        "saveMail" -> WorkspaceRoute("PATCH", "profile/email-preferences")
        "history" -> WorkspaceRoute("GET", "profile/security-history?page=$page")
        "privacy" -> WorkspaceRoute("GET", "profile/privacy-requests?page=$page")
        "submit" -> WorkspaceRoute("POST", "profile/privacy-requests")
        "lifecycle" -> WorkspaceRoute("GET", "profile/data-lifecycle")
        "deleteStart" -> WorkspaceRoute("POST", "profile/delete/request")
        "deleteConfirm" -> WorkspaceRoute("POST", "profile/delete/confirm")
        "methods" -> WorkspaceRoute("GET", "auth/yandex/methods")
        "unlink" -> WorkspaceRoute("POST", "auth/yandex/unlink")
        "password" -> WorkspaceRoute("POST", "auth/change-password")
        "emailStart" -> WorkspaceRoute("POST", "auth/email-change/start")
        "emailConfirm" -> WorkspaceRoute("POST", "auth/email-change/confirm")
        "emailCancel" -> WorkspaceRoute("POST", "auth/email-change/cancel")
        "logoutAll" -> WorkspaceRoute("POST", "auth/logout-all")
        "revoke" -> WorkspaceRoute("DELETE", "auth/sessions/$id")
        "others" -> WorkspaceRoute("POST", "auth/sessions/revoke-others")
        else -> throw ApiFailure(400, "Неизвестная команда.")
    }
}
