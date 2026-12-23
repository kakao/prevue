const fs = require('node:fs');
const path = require('node:path');
const out = path.resolve(process.argv[2]);
require('./jni-runtime.js');
(async () => {
  const native = await require(path.join(out, 'native.js'))({print() {}, printErr: console.error});
  const jni = installJni(native, {quiet: true});
  const stub = new Proxy({}, {get: (_, name) => () => { if (name === 'fieldNumber') return 0; throw new Error('unexpected JNI callback during registration: ' + String(name)); }});
  jni.callbacks = stub;
  jni.registeredMethods = native._gate_register_all();
  const before = native.UTF8ToString(native._gate_registry());
  const classInits = before.split('\n').filter(r => /^method\t.*\.(\w*[Cc]lass_?[Ii]nit\w*|\w*[Ii]nit_?[Cc]lass\w*)\(\)V$/.test(r)).map(r => r.slice(7));
  for (const key of classInits) { const p = native.stringToNewUTF8(key); native._gate_call_class_init(p); native._free(p); }
  const text = native.UTF8ToString(native._gate_registry());
  const rows = [...new Set(text.trim().split('\n'))];
  const params = d => { let n = 0, i = d.indexOf('(') + 1; while (d[i] !== ')') { while (d[i] === '[') i++; if (d[i] === 'L') i = d.indexOf(';', i); i++; n++; } return n; };
  for (const row of rows.filter(r => r.startsWith('method\t'))) {
    const key = row.slice(7), pointer = native.stringToNewUTF8(key);
    const fn = native.wasmTable.get(Number(native._gate_method_pointer(pointer)));
    native._free(pointer);
    const n = params(key);
    if (fn.length === n) rows.push('bare\t' + key);
    else if (fn.length !== n + 2) rows.push('arity\t' + key + '\t' + fn.length);
  }
  rows.sort();
  fs.writeFileSync(path.join(out, 'jni-registry.tsv'), rows.join('\n') + '\n');
  const count = kind => rows.filter(row => row.startsWith(kind + '\t')).length;
  console.log(JSON.stringify({registeredMethods: jni.registeredMethods, classInits: classInits.length, classes: count('class'), fields: count('field'), methods: count('method'), bare: count('bare')}));
})().catch(error => { console.error(error); process.exitCode = 1; });
