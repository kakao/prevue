package prevue.server.fake

import java.io.File
import prevue.application.domain.model.ObservedSource
import prevue.application.domain.model.RenderArtifact
import prevue.application.domain.model.SourceFile
import prevue.application.domain.model.SourceId

fun File.observedSource(): ObservedSource = ObservedSource(SourceId(canonicalPath), path, name)

fun File.asSourceFile(module: String = ":app"): SourceFile =
    SourceFile(observedSource().id, name, nameWithoutExtension, module, hosted = true, kotlin = extension == "kt")

fun RenderArtifact.testFile(): File = File(absolutePath)
