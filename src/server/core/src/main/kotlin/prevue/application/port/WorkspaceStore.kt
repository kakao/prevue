package prevue.application.port

import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import prevue.domain.model.WorkspaceEvent
import prevue.domain.model.WorkspaceState

interface WorkspaceStore {
    val state: StateFlow<WorkspaceState>
    val events: SharedFlow<WorkspaceEvent>

    fun edit(f: (WorkspaceState) -> WorkspaceState): WorkspaceState

    fun emit(ev: WorkspaceEvent)
}
