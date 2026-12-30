package prevue.infrastructure.controller.agent

import prevue.infrastructure.json.string

internal const val AGENT = "agent"

internal fun Map<String, Any?>.requester(): String = string("by") ?: AGENT
