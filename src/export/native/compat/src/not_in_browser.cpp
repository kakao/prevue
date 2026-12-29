#include <jni.h>
#include <stddef.h>
#include <sys/random.h>
#include <unistd.h>

namespace android {
int register_android_database_CursorWindow(JNIEnv*) { return 0; }
int register_android_database_SQLiteConnection(JNIEnv*) { return 0; }
int register_android_database_SQLiteGlobal(JNIEnv*) { return 0; }
int register_android_database_SQLiteDebug(JNIEnv*) { return 0; }
int register_android_database_SQLiteRawStatement(JNIEnv*) { return 0; }
int register_android_view_MotionPredictor(JNIEnv*) { return 0; }
}

extern "C" ssize_t getrandom(void* buf, size_t len, unsigned) {
    auto* p = static_cast<unsigned char*>(buf);
    for (size_t off = 0; off < len; off += 256) {
        size_t n = len - off < 256 ? len - off : 256;
        if (getentropy(p + off, n) != 0) return -1;
    }
    return static_cast<ssize_t>(len);
}
