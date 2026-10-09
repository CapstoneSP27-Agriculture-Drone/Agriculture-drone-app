const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '../src/constants/layout.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const context = { exports: {} };
vm.runInNewContext(compiled, context);
const { getResponsiveLayout } = context.exports;

for (const [width, height] of [[320, 568], [360, 640], [375, 667], [390, 844], [412, 915], [430, 932], [480, 960], [600, 960], [800, 1200]]) {
  for (const fontScale of [1, 1.3, 1.5, 2]) {
    test(`${width}x${height}, text scale ${fontScale}: cards fit the available width`, () => {
      const layout = getResponsiveLayout({ width, height, fontScale, insets: { top: 44, bottom: 34, left: 0, right: 0 } });
      const gridWidth = layout.cardWidth * layout.columns + layout.gridGap * (layout.columns - 1);
      assert.ok(Math.abs(gridWidth + layout.gutter * 2 - layout.contentWidth) < 0.01);
      assert.ok(layout.contentWidth <= width);
      assert.ok(layout.homeMapHeight >= 144 && layout.homeMapHeight <= 240);
      assert.ok(layout.mapHeight >= 176 && layout.mapHeight <= 340);
      assert.ok(layout.radarHeight >= 240 && layout.radarHeight <= 380);
      if (fontScale >= 1.5) assert.equal(layout.columns, 1);
    });
  }
}

test('large phones use their full width; wider windows have a readable content limit', () => {
  assert.equal(getResponsiveLayout({ width: 480, height: 960 }).contentWidth, 480);
  assert.equal(getResponsiveLayout({ width: 1024, height: 1366 }).contentWidth, 800);
});

test('safe areas are excluded from sizing and short screens use compact spacing', () => {
  const layout = getResponsiveLayout({ width: 390, height: 740, insets: { top: 44, bottom: 34, left: 20, right: 20 } });
  assert.equal(layout.contentWidth, 350);
  assert.equal(layout.isShort, true);
  assert.equal(layout.sectionGap, 12);
});
