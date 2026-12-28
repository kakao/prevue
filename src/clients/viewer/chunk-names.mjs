export function servedDuringPreparation(name) {
  return /^js\/preparation[^/]*\.js$/.test(name) || ['js/access.js', 'js/pictures.js', 'js/strings.js', 'js/messages.js', 'js/react.js', 'js/motion.js'].includes(name);
}

export function checkChunkNames(files, runtime) {
  const standalone = new Set(['js/viewer.js', ...runtime.map(name => `js/${name}.js`)]);
  for (const name of files) {
    if (name.startsWith('js/') && name.endsWith('.js') && !standalone.has(name) && !servedDuringPreparation(name)) {
      throw Error(`준비 서버가 내주지 않는 뷰어 청크 이름: ${name}`);
    }
  }
}
