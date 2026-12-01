import ts from 'typescript';

let input = '';
for await (const chunk of process.stdin) input += chunk;
const sources = JSON.parse(input);
const host = ts.createCompilerHost({});
host.getSourceFile = name => name in sources ? ts.createSourceFile(name, sources[name], ts.ScriptTarget.Latest, true, name.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS) : undefined;
const program = ts.createProgram(Object.keys(sources), { noLib: true, noResolve: true }, host);
const checker = program.getTypeChecker();
const output = {};

function unwrap(node) {
  while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isTypeAssertionExpression(node)) node = node.expression;
  return node;
}
function binding(node, seen) {
  node = unwrap(node);
  if (!ts.isIdentifier(node)) return node;
  const symbol = ts.isShorthandPropertyAssignment(node.parent)
    ? checker.getShorthandAssignmentValueSymbol(node.parent)
    : checker.getSymbolAtLocation(node);
  const declaration = symbol?.valueDeclaration;
  if (!declaration || !ts.isVariableDeclaration(declaration) || !declaration.initializer || seen.has(declaration)) return node;
  seen.add(declaration);
  return binding(declaration.initializer, seen);
}
function objectProperties(node, seen = new Set()) {
  node = binding(node, seen);
  if (ts.isConditionalExpression(node)) return [...objectProperties(node.whenTrue, new Set(seen)), ...objectProperties(node.whenFalse, new Set(seen))];
  if (ts.isBinaryExpression(node)) return [...objectProperties(node.left, new Set(seen)), ...objectProperties(node.right, new Set(seen))];
  if (!ts.isObjectLiteralExpression(node)) return [];
  return node.properties.flatMap(property => {
    if (ts.isSpreadAssignment(property)) return objectProperties(property.expression, new Set(seen));
    if (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property)) return [];
    const name = property.name;
    const key = ts.isComputedPropertyName(name) ? binding(name.expression, new Set(seen)) : name;
    if (!ts.isStringLiteralLike(key) && (ts.isComputedPropertyName(name) || !ts.isIdentifier(key))) return [];
    return [{ name: key.text, value: ts.isPropertyAssignment(property) ? property.initializer : property.name }];
  });
}

function values(node) {
  return objectProperties(node).flatMap(({ name, value: initializer }) => {
    const value = binding(initializer, new Set());
    if (!ts.isStringLiteralLike(value) && !ts.isNumericLiteral(value) && !ts.isPrefixUnaryExpression(value)) return [];
    let css = value.text ?? value.getText();
    const prop = name.startsWith('--') ? name : name.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase());
    if ((ts.isNumericLiteral(value) || ts.isPrefixUnaryExpression(value)) && Number(css) && /^(padding|margin|gap|row-gap|column-gap|border.*radius)/.test(prop)) css += 'px';
    const line = value.getSourceFile().getLineAndCharacterOfPosition(value.getStart()).line + 1;
    return [{ line, css: `${prop}: ${css};` }];
  });
}

function importedModule(node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier;
  if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) return node.arguments[0];
}

function literalText(node) {
  if (node && ts.isJsxExpression(node)) node = node.expression;
  if (!node) return;
  node = binding(node, new Set());
  if (ts.isStringLiteralLike(node)) return node.text;
}

function imageAttributes(attributes) {
  return attributes.properties.flatMap(attribute => {
    if (ts.isJsxAttribute(attribute)) {
      return [{ name: attribute.name.getText(), value: attribute.initializer, attribute }];
    }
    return objectProperties(attribute.expression).map(property => ({ ...property, attribute }));
  });
}

for (const file of program.getSourceFiles()) {
  const groups = [], findings = [];
  const component = /^viewer-src\/src\/(?:components\/|preparation\/.*\.tsx$|ViewerRoot\.tsx$)/.test(file.fileName);
  const board = file.fileName === 'viewer-src/src/components/PreviewBoard.tsx';
  const report = (node, rule, evidence) => findings.push({
    line: file.getLineAndCharacterOfPosition(node.getStart()).line + 1, rule, evidence,
  });
  function visit(node) {
    if (ts.isJsxAttribute(node) && node.name.getText() === 'style' && node.initializer && ts.isJsxExpression(node.initializer) && node.initializer.expression) groups.push(values(node.initializer.expression));
    if (component) {
      const specifier = importedModule(node);
      const spec = literalText(specifier);
      if (spec && /(?:^|\/)preparation\.css(?:[?#].*)?$/.test(spec)) report(specifier, 'viewer/preparation-css-import', spec);
      if (spec && /(?:^|\/)runtime\/strings(?:\.[cm]?[jt]s)?$/.test(spec)) report(specifier, 'viewer/strings-import', spec);
    }
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText() === 'img') {
      const attributes = imageAttributes(node.attributes);
      const id = attributes.some(attribute => attribute.name === 'id' && literalText(attribute.value) === 'shot');
      const src = attributes.find(attribute => attribute.name === 'src');
      if (src && (id || board)) report(src.attribute, 'viewer/image-src', id ? '#shot' : '보드 카드 img');
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  output[file.fileName] = { groups: groups.filter(group => group.length), findings };
}
process.stdout.write(JSON.stringify(output));
