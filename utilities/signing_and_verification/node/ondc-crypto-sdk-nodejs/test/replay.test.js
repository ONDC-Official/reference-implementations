// Regression test for CERT-In Ref: CERTIn-18304926
// Authentication Bypass by Capture-replay: isHeaderValid must reject a
// validly-signed header whose (created)/(expires) window has passed.

const _sodium = require('libsodium-wrappers');
const { createAuthorizationHeader, isHeaderValid } = require('../lib/index.js');

const assert = (cond, msg) => {
  if (!cond) {
    console.error('FAIL: ' + msg);
    process.exit(1);
  }
  console.log('PASS: ' + msg);
};

(async () => {
  await _sodium.ready;
  const sodium = _sodium;

  // 1. Fresh ed25519 key pair
  const kp = sodium.crypto_sign_keypair();
  const privateKey = sodium.to_base64(kp.privateKey, sodium.base64_variants.ORIGINAL);
  const publicKey = sodium.to_base64(kp.publicKey, sodium.base64_variants.ORIGINAL);

  const body = JSON.stringify({ context: { action: 'search' }, message: { intent: {} } });
  const now = Math.floor(Date.now() / 1000);

  // 2. Expired header: created/expires ~400 days in the past (CERT repro)
  const expiredHeader = await createAuthorizationHeader({
    body,
    privateKey,
    subscriberId: 'example-buyer.com',
    subscriberUniqueKeyId: '207',
    created: (now - 400 * 24 * 60 * 60).toString(),
    expires: (now - 400 * 24 * 60 * 60 + 3600).toString(),
  });
  const expiredResult = await isHeaderValid({ header: expiredHeader, body, publicKey });
  assert(expiredResult === false, 'expired (replayed) header is rejected');

  // 3. Fresh header within a valid window still verifies
  const freshHeader = await createAuthorizationHeader({
    body,
    privateKey,
    subscriberId: 'example-buyer.com',
    subscriberUniqueKeyId: '207',
    created: now.toString(),
    expires: (now + 3600).toString(),
  });
  const freshResult = await isHeaderValid({ header: freshHeader, body, publicKey });
  assert(freshResult === true, 'fresh header within validity window is accepted');

  // 4. Not-yet-valid header (created in the future) is rejected
  const futureHeader = await createAuthorizationHeader({
    body,
    privateKey,
    subscriberId: 'example-buyer.com',
    subscriberUniqueKeyId: '207',
    created: (now + 3600).toString(),
    expires: (now + 7200).toString(),
  });
  const futureResult = await isHeaderValid({ header: futureHeader, body, publicKey });
  assert(futureResult === false, 'not-yet-valid (future created) header is rejected');

  console.log('\nAll replay-protection tests passed.');
})();
