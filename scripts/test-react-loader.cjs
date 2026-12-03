const ts = require('typescript');
module.exports = function transpileReactFixture(source) {
  return ts.transpileModule(source, { compilerOptions: {
    target: ts.ScriptTarget.ES2021, module: ts.ModuleKind.ESNext,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  }, fileName: this.resourcePath }).outputText;
};
