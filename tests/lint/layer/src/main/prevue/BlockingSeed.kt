package prevue

import kotlinx.coroutines.Dispatchers // 잡는다 DirectDispatchers
import kotlinx.coroutines.runBlocking as block

object Local {
    fun <T> runBlocking(body: () -> T): T = body()
}

fun blockingSeed(): List<Any> {
    val plain = kotlinx.coroutines.runBlocking { 1 } // 잡는다 ForbiddenMethodCall/blocking
    val aliased = block { 2 } // 잡는다 ForbiddenMethodCall/blocking
    val withContext = kotlinx.coroutines.runBlocking(Dispatchers.IO) { 3 } // 잡는다 ForbiddenMethodCall/blocking DirectDispatchers
    val local = Local.runBlocking { 4 }
    return listOf(plain, aliased, withContext, local)
}
