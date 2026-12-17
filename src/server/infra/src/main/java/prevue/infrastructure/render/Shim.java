package prevue.infrastructure.render;

import com.android.ide.common.rendering.api.RenderSession;
import com.android.tools.configurations.Configuration;
import com.android.tools.preview.ConfigurablePreviewElement;
import com.android.tools.preview.PreviewConfigurationKt;
import com.android.tools.render.DefaultModuleClassLoader;
import com.android.tools.render.StandaloneModuleClassLoaderManager;
import com.android.tools.render.StandaloneModuleDependencies;
import com.android.tools.rendering.RenderSessionCleaner;
import com.android.tools.rendering.classloading.ModuleClassLoader;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import kotlin.jvm.functions.Function1;

/**
 * 렌더러 singlejar에 .kotlin_module이 없어 Kotlin이 최상위 함수(applyTo · RenderSessionCleaner.dispose)를 보지 못하고,
 * Kotlin internal 클래스(StandaloneModuleDependencies)는 K2가 억제 주석으로만 열어 주며 그 동작을 보장하지 않는다.
 * Java는 둘 다 바이트코드의 public 그대로 부르므로 여기로 우회한다 — 렌더러 판이 바뀌면 리플렉션과 달리 컴파일 오류로 드러난다.
 */
final class Shim {
    private Shim() {}

    /** applyTo의 deviceProvider 기본값은 합성 $default 안의 싱글턴이라 javac가 못 본다. 리플렉션으로 집는다. */
    private static final Function1<Configuration, ?> DEFAULT_DEVICE_PROVIDER = defaultDeviceProvider();

    @SuppressWarnings("unchecked")
    private static Function1<Configuration, ?> defaultDeviceProvider() {
        try {
            Class<?> c = Class.forName("com.android.tools.preview.PreviewConfigurationKt$applyTo$1");
            java.lang.reflect.Field f = c.getField("INSTANCE");
            f.setAccessible(true); // 담고 있는 클래스가 package-private이라 접근권을 열어야 한다
            return (Function1<Configuration, ?>) f.get(null);
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException("렌더러 내부 구조가 바뀌었다 — applyTo 기본 deviceProvider를 찾지 못했다", e);
        }
    }

    /**
     * 렌더러는 spec 의 dpi 를 가까운 밀도 단계(390→420, 450→440)로 맞춰 기기를 만들고 widthDp 도 그 단계로 px 로 바꾼다.
     * 화면 밀도를 요청한 값으로 되돌리고 px 크기도 같은 비율로 되돌려 dp 크기를 지킨다.
     */
    private static void keepDensity(Configuration configuration, String deviceParam) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("(?:^|[:,])dpi=\\s*(\\d+)").matcher(deviceParam == null ? "" : deviceParam);
        com.android.sdklib.devices.Device device = configuration.getDevice();
        // 렌더러가 호출마다 새로 만드는 spec 기기만 고친다 — 그 밖의 기기는 렌더 사이에 공유된다
        if (!m.find() || device == null || !"Custom".equals(device.getId())) return;
        com.android.sdklib.devices.Screen screen = device.getDefaultHardware().getScreen();
        int stepped = screen.getPixelDensity().getDpiValue();
        int dpi = Integer.parseInt(m.group(1));
        if (stepped == dpi) return;
        screen.setPixelDensity(com.android.resources.Density.create(dpi));
        configuration.updated(CFG_DEVICE);
    }

    private static final int CFG_DEVICE = 2;

    @SuppressWarnings({"rawtypes", "unchecked"})
    static void applyTo(ConfigurablePreviewElement element, Configuration configuration, String deviceParam) {
        PreviewConfigurationKt.applyTo(element, configuration, (Function1) DEFAULT_DEVICE_PROVIDER);
        keepDensity(configuration, deviceParam);
    }

    static CompletableFuture<Void> disposeSession(RenderSession session, ModuleClassLoader loader) {
        return RenderSessionCleaner.dispose(session, loader);
    }

    static ModuleClassLoader isolatedLoader(ClassLoader parent, List<String> classPath, List<String> projectClassPath) {
        return new DefaultModuleClassLoader(parent, classPath, projectClassPath);
    }

    static final class Libraries implements AutoCloseable {
        private final StandaloneModuleClassLoaderManager manager;
        private final List<String> classPath;
        private final List<String> projectClassPath;

        Libraries(List<String> classPath, List<String> projectClassPath) {
            this.classPath = classPath;
            this.projectClassPath = projectClassPath;
            manager = new StandaloneModuleClassLoaderManager(classPath, projectClassPath);
        }

        ModuleClassLoader create() {
            manager.refreshClassPath(classPath, projectClassPath);
            return manager.getPrivate(null).getClassLoader();
        }

        long hits() {
            return manager.getTransformedProjectClasses$unnamed().getHits();
        }

        @Override public void close() {
            manager.close();
        }
    }

    static Object noModuleDependencies() {
        return new StandaloneModuleDependencies(Collections.emptyList());
    }
}
