export const moduleStyles = 'modules';
const preparationStyles = ['tokens.css', 'preparation.css', `${moduleStyles}.css`];
export const globalStyles = ['tokens.css', 'style.css', 'resize.css', 'preparation.css'];
const viewerStyles = [...globalStyles, `${moduleStyles}.css`];

export function checkPageStyles(template, html) {
  const allowed = template === 'prepare.html' ? preparationStyles : viewerStyles;
  const sheets = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]);
  if (sheets.length !== allowed.length || !allowed.every((name, index) => sheets[index] === name)) {
    throw Error(`${template} 스타일 경로가 예상과 다르다: ${sheets.join(', ')}`);
  }
}

export function servedDuringPreparation(name) {
  return /^js\/preparation[^/]*\.js$/.test(name) || ['js/access.js', 'js/pictures.js', 'js/strings.js', 'js/messages.js', 'js/react.js', 'js/motion.js'].includes(name);
}

export function checkChunkNames(files, runtime) {
  const standalone = new Set(['js/viewer.js', ...runtime.map(name => `js/${name}.js`)]);
  for (const name of files) {
    if (name.endsWith('.css') && !viewerStyles.includes(name)) throw Error(`예상하지 않은 뷰어 스타일: ${name}`);
    if (name.startsWith('js/') && name.endsWith('.js') && !standalone.has(name) && !servedDuringPreparation(name)) {
      throw Error(`준비 서버가 내주지 않는 뷰어 청크 이름: ${name}`);
    }
  }
}
