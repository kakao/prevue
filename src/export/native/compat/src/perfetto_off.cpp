#include <perfetto/public/abi/atomic.h>
#include <perfetto/public/te_category_macros.h>
#include <trace_categories.h>

extern "C" PERFETTO_ATOMIC(bool) perfetto_atomic_false = false;

namespace tracing_perfetto::track_event_categories {
PERFETTO_TE_CATEGORIES_DEFINE(TRACK_EVENT_CATEGORIES);
}
