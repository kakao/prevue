package prevue.inbound.http.controller.http

import com.sun.net.httpserver.HttpExchange

fun accepted(exchange: HttpExchange) = exchange.requestURI
