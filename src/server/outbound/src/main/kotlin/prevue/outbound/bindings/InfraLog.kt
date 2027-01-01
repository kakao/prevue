package prevue.outbound.bindings

public fun interface InfraLog {
    public operator fun invoke(line: String)
}
