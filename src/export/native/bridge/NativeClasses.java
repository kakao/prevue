public class NativeClasses {
    public static void main(String[] args) throws Exception {
        var loader = new java.net.URLClassLoader(new java.net.URL[] {new java.io.File(args[0]).toURI().toURL()}, null);
        Class<?> c = Class.forName("com.android.tools.layoutlib.create.NativeConfig", false, loader);
        for (String f : new String[] {"CORE_CLASS_NATIVES", "GRAPHICS_CLASS_NATIVES"})
            for (String name : (String[]) c.getField(f).get(null)) System.out.println(f + "\t" + name);
    }
}
