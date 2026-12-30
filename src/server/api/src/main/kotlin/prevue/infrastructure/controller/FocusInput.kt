package prevue.infrastructure.controller

import prevue.domain.model.ScreenSize
import prevue.domain.model.SystemUi
import prevue.infrastructure.controller.agent.command.Focus
import prevue.infrastructure.controller.agent.command.given

internal fun Body.toSystemUi(): SystemUi? = SystemUi.parse(given(Focus.systemUi))

internal fun Body.toScreenSize(): ScreenSize? =
    ScreenSize.parse(given(Focus.size), given(Focus.device), given(Focus.folded) == true, given(Focus.orientation))
