package prevue.inbound.http.controller.agent

import prevue.json.string

internal const val AGENT = "agent"

internal fun Map<String, Any?>.requester(): String = string("by") ?: AGENT
