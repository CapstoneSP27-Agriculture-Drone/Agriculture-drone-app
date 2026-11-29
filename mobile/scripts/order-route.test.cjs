const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const ROOT = path.join(__dirname, '..');
const cache = new Map();

// Biên dịch nhanh file TS thuần (không phụ thuộc React Native) để test bằng node.
function loadTsAbs(absPath) {
    if (cache.has(absPath)) return cache.get(absPath).exports;

    const source = fs.readFileSync(absPath, 'utf8');
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    });
    const module = { exports: {} };
    cache.set(absPath, module);

    const localRequire = (request) => {
        if (request.startsWith('.')) {
            const base = path.resolve(path.dirname(absPath), request);
            for (const candidate of [base + '.ts', base + '.tsx', path.join(base, 'index.ts')]) {
                if (fs.existsSync(candidate)) return loadTsAbs(candidate);
            }
            throw new Error(`Không tìm thấy module "${request}" từ ${absPath}`);
        }
        return require(request);
    };

    new Function('module', 'exports', 'require', outputText)(module, module.exports, localRequire);
    return module.exports;
}

const loadTs = (relativePath) => loadTsAbs(path.join(ROOT, relativePath));

const { customerRouteFor } = loadTs('src/domain/order-route.ts');