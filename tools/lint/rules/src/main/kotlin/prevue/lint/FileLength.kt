package prevue.lint

import dev.detekt.api.Config
import dev.detekt.api.Entity
import dev.detekt.api.Finding
import dev.detekt.api.Rule
import org.jetbrains.kotlin.psi.KtFile

class FileLength(config: Config) : Rule(config, "파일을 하는 일마다 나눈다") {
    override fun visitKtFile(file: KtFile) {
        super.visitKtFile(file)
        val lines = file.text.count { it == '\n' } + if (file.text.endsWith('\n')) 0 else 1
        if (lines > MAX_LINES) {
            report(Finding(Entity.from(file), "파일이 ${lines}줄이다(상한 $MAX_LINES). $description"))
        }
    }

    private companion object {
        const val MAX_LINES = 400
    }
}
