#pragma once
#ifdef __cplusplus
#define __BEGIN_DECLS extern "C" {
#define __END_DECLS }
#else
#define __BEGIN_DECLS
#define __END_DECLS
#endif
#ifndef __INTRODUCED_IN
#define __INTRODUCED_IN(api)
#endif
#define __REMOVED_IN(api, msg)
#define __DEPRECATED_IN(api, msg)
#define __INTRODUCED_IN_NO_GUARD_FOR_NDK(api)
#define __ANDROID_API__ 10000
#ifndef __printflike
#define __printflike(x, y) __attribute__((__format__(printf, x, y)))
#endif
#define __scanflike(x, y) __attribute__((__format__(scanf, x, y)))
#define __attribute_pure__ __attribute__((__pure__))
#define __wur __attribute__((__warn_unused_result__))
#define __unused __attribute__((__unused__))
#define __noreturn __attribute__((__noreturn__))
#define __mallocfunc __attribute__((__malloc__))
#define __predict_true(e) __builtin_expect(!!(e), 1)
#define __predict_false(e) __builtin_expect(!!(e), 0)
#define __BIONIC_AVAILABILITY_GUARD(api) 1
#define __BIONIC_COMPLICATED_NULLNESS
#define _Nonnull
#define _Nullable
#define _Null_unspecified
#ifndef __P
#define __P(protos) protos
#endif
