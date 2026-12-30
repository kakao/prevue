package prevue.application.service

import java.awt.Color // 잡는다 ForbiddenImport/core
import java.io.File // 잡는다 ForbiddenImport/core
import java.io.FileInputStream // 잡는다 ForbiddenImport/core
import java.nio.file.Path // 잡는다 ForbiddenImport/core
import javax.imageio.ImageIO // 잡는다 ForbiddenImport/core
import kotlin.io.path.exists // 잡는다 ForbiddenImport/core
import prevue.application.port.Seed
import prevue.domain.model.Seed
import prevue.domain.policy.Seed
import prevue.common.Seed
import prevue.inbound.http.bindings.EntryPoints // 잡는다 ForbiddenImport/service
import prevue.inbound.watcher.FileWatcher // 잡는다 ForbiddenImport/service
import prevue.outbound.render.Seed // 잡는다 ForbiddenImport/service
