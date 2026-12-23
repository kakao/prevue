(function (global) {
  function modifiedUtf8(text) {
    const out = [];
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (c !== 0 && c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return Uint8Array.from(out);
  }
  function fromModifiedUtf8(bytes) {
    let text = '';
    for (let i = 0; i < bytes.length;) {
      const b = bytes[i];
      if (b < 0x80) { text += String.fromCharCode(b); i += 1; }
      else if ((b & 0xe0) === 0xc0) { text += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f)); i += 2; }
      else { text += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f)); i += 3; }
    }
    return text;
  }
  const LETTERS = {0: 'V', 1: 'D', 2: 'I', 3: 'W', 4: 'E', 5: 'F', 6: 'F'};
  global.installJni = function (native, options = {}) {
    let allocated = 0, freed = 0;
    const liveByOwner = new Map();
    const registry = new FinalizationRegistry(token => release(token));
    function release(token) {
      if (!token.alive) return;
      token.alive = false;
      registry.unregister(token);
      const frame = jni.callbacks.enter?.();
      try {
        if (BigInt(token.fn) < 0n) jni.callbacks.freeDelegate(token.fn, token.ptr);
        else freeNative(token.fn, token.ptr);
      } finally {
        if (frame !== undefined) jni.callbacks.leave(frame);
      }
      freed++;
      liveByOwner.set(token.ownerName, liveByOwner.get(token.ownerName) - 1);
    }
    function freeNative(fn, ptr) {
      const target = native.wasmTable ? native.wasmTable.get(Number(fn)) : null;
      if (!target) return native._gate_free(fn, ptr);
      try { target(BigInt(ptr)); }
      catch (error) {
        if (!(error instanceof TypeError)) throw error;
        target(Number(ptr));
      }
    }
    const jni = {
      native,
      freeNative,
      buildProp: options.buildProp ?? null,
      logs: [],
      modifiedUtf8,
      fromModifiedUtf8,
      bytesOut(kind, ref) {
        return kind === 'class' ? new TextEncoder().encode(jni.callbacks.className(ref)) : modifiedUtf8(jni.callbacks.stringValue(ref));
      },
      log(priority, tag, message) {
        jni.logs.push({priority, tag, message});
        if (options.quiet) return;
        const line = (LETTERS[priority] || String(priority)) + '/' + (tag ?? '') + ': ' + message;
        if (priority >= 4) console.error(line);
        else if (priority === 3) console.warn(line);
        else if (priority === 2) console.info(line);
        else console.log(line);
      },
      registerAllocation(owner, fn, ptr) {
        const token = { fn, ptr, alive: true, ownerName: owner?.constructor?.name };
        registry.register(owner, token, token);
        allocated++;
        liveByOwner.set(token.ownerName, (liveByOwner.get(token.ownerName) || 0) + 1);
        return token;
      },
      releaseAllocation: release,
      allocations() { return { allocated, freed, liveByOwner: Object.fromEntries([...liveByOwner].filter(([, n]) => n).sort()) }; },
      attach(callbacks) {
        jni.callbacks = callbacks;
        const frame = callbacks.enter?.();
        try { jni.registeredMethods = native._gate_init(); }
        finally { if (frame !== undefined) callbacks.leave(frame); }
        for (const line of (options.registry ?? '').split('\n')) {
          const parts = line.split('\t');
          if (parts[0] !== 'registrar') continue;
          const registrar = native.stringToNewUTF8(parts[1]), owner = native.stringToNewUTF8(parts[2]);
          native._gate_map_owner(registrar, owner);
          native._free(registrar);
          native._free(owner);
        }
        return jni;
      },
    };
    global.jni = jni;
    return jni;
  };
})(globalThis);
