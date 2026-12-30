package prevue.inbound.http.controller

import com.sun.net.httpserver.HttpExchange as Exchange // 잡는다 HttpTransport
import com.sun.net.httpserver.* // 잡는다 HttpTransport

fun direct(request: com.sun.net.httpserver.HttpExchange) = request.requestURI // 잡는다 HttpTransport
fun listen() = com.sun.net.httpserver.HttpServer.create() // 잡는다 HttpTransport
