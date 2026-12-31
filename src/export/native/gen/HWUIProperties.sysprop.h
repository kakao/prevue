#pragma once
// 생성: tools/headers/sysprop_stub.mts
#include <cstdint>
#include <optional>
#include <string>
namespace android::uirenderer {
inline std::optional<bool> use_vulkan() { return std::nullopt; }
inline std::optional<std::int32_t> render_ahead() { return std::nullopt; }
}
