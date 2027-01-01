package prevue.server.fake

import java.io.File
import prevue.domain.model.ObservedSource
import prevue.domain.model.RenderArtifact
import prevue.domain.model.SourceFile
import prevue.domain.model.SourceId

fun File.observedSource(): ObservedSource = ObservedSource(SourceId(canonicalPath), path, name)

fun File.asSourceFile(module: String = ":app"): SourceFile =
    SourceFile(observedSource().id, name, nameWithoutExtension, module, hosted = true, kotlin = extension == "kt")

fun RenderArtifact.testFile(): File = File(absolutePath)
