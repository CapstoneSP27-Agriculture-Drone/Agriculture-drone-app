const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

// Biên dịch domain/kyc-upload.ts và thay api/uploads bằng bản giả (api thật kéo theo expo-secure-store, không chạy được trong node).
function loadKycUpload(fakeUpload) {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src/domain/kyc-upload.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
  const module = { exports: {} };
  const fakeRequire = (id) => (id === '../api/uploads' ? { uploadKycDocument: fakeUpload } : require(id));
  new Function('module', 'exports', 'require', outputText)(module, module.exports, fakeRequire);
  return module.exports;
}

const picked = {
  front: { uri: 'file://front.jpg' },
  back: { uri: 'file://back.jpg' },
  selfie: { uri: 'file://selfie.jpg' },
};

test('tải đủ ba ảnh theo thứ tự và trả về documents đúng loại', async () => {
  const calls = [];
  const { uploadKycSet } = loadKycUpload(async (asset) => { calls.push(asset.uri); return 'kyc/key-' + calls.length; });
  const progress = [];
  const docs = await uploadKycSet(picked, {}, (n) => progress.push(n));
  assert.deepEqual(calls, ['file://front.jpg', 'file://back.jpg', 'file://selfie.jpg']);
  assert.deepEqual(docs, [
    { documentType: 'ID_FRONT', storageKey: 'kyc/key-1' },
    { documentType: 'ID_BACK', storageKey: 'kyc/key-2' },
    { documentType: 'SELFIE', storageKey: 'kyc/key-3' },
  ]);
  assert.deepEqual(progress, [0, 1, 2, 3]);
});

test('lỗi mạng ở ảnh thứ hai: báo đúng ảnh hỏng, thử lại không tải lại ảnh đã lên', async () => {
  let failBack = true;
  const calls = [];
  const { uploadKycSet, DocUploadError } = loadKycUpload(async (asset) => {
    calls.push(asset.uri);
    if (asset.uri.includes('back') && failBack) throw new Error('network');
    return 'kyc/' + asset.uri.split('//')[1];
  });
  const cache = {};
  await assert.rejects(() => uploadKycSet(picked, cache), (e) => e instanceof DocUploadError && e.doc === 'back' && /mặt sau CCCD/.test(e.message));
  assert.deepEqual(calls, ['file://front.jpg', 'file://back.jpg']);

  failBack = false;
  calls.length = 0;
  const docs = await uploadKycSet(picked, cache);
  assert.deepEqual(calls, ['file://back.jpg', 'file://selfie.jpg'], 'ảnh mặt trước đã lên, không tải lại');
  assert.equal(docs.length, 3);
});

test('đổi ảnh thì tải lại đúng ảnh đó', async () => {
  const calls = [];
  const { uploadKycSet } = loadKycUpload(async (asset) => { calls.push(asset.uri); return 'kyc/' + calls.length; });
  const cache = {};
  await uploadKycSet(picked, cache);
  calls.length = 0;
  await uploadKycSet({ ...picked, selfie: { uri: 'file://selfie-new.jpg' } }, cache);
  assert.deepEqual(calls, ['file://selfie-new.jpg']);
});
