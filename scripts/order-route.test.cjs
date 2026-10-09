const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

// Biên dịch nhanh file TS thuần (không phụ thuộc React Native) để test bằng node.
function loadTs(relativePath) {
  const source = fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', outputText)(module, module.exports, require);
  return module.exports;
}

const { customerRouteFor } = loadTs('src/domain/order-route.ts');

test('đơn đang tìm thợ ở màn searching', () => {
  assert.equal(customerRouteFor('PENDING_CONFIRMATION'), '/(customer)/searching');
  assert.equal(customerRouteFor('REQUESTED'), '/(customer)/searching');
});

test('báo giá chờ duyệt (kể cả bổ sung) ở màn quote-review', () => {
  assert.equal(customerRouteFor('WAITING_FOR_APPROVAL'), '/(customer)/quote-review');
  assert.equal(customerRouteFor('ADDITIONAL_QUOTE'), '/(customer)/quote-review');
});

test('thợ đang tới / đang sửa ở màn tracking', () => {
  for (const status of ['ASSIGNED', 'ARRIVED', 'CHECKING', 'APPROVED', 'IN_PROGRESS', 'PAUSED']) {
    assert.equal(customerRouteFor(status), '/(customer)/tracking', status);
  }
});

test('hoàn tất sang màn completed; huỷ / hết hạn / không có thợ không có màn riêng', () => {
  assert.equal(customerRouteFor('COMPLETED'), '/(customer)/completed');
  for (const status of ['CANCELLED', 'NO_PARTNER_FOUND', 'EXPIRED']) {
    assert.equal(customerRouteFor(status), null, status);
  }
});
