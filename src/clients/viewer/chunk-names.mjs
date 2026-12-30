export const moduleStyles = 'modules';
export const moduleNames = { modules: { generateScopedName: '[hash:base64:5]' } };
const preparationStyles = ['tokens.css', 'preparation.css', `${moduleStyles}.css`];
export const globalStyles = ['tokens.css', 'style.css', 'resize.css', 'preparation.css'];
const viewerStyles = [...globalStyles, `${moduleStyles}.css`];

export function styleLinks(template) {
  const sheets = template === 'prepare.html' ? preparationStyles : viewerStyles;
  return sheets.map(name => `<link rel="stylesheet" href="${name}">`).join('\n');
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
