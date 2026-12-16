#!/usr/bin/env node
// Run once for a deployment. Keep the private scalar in a Worker secret and
// reuse the same pair for all subscriptions created with this public key.
const subject = process.argv[2];
const validContact = () => {
  if (!subject || subject.length > 512 || /\s/.test(subject)) return false;
  if (/^mailto:[^@?#]+@[^@?#]+$/.test(subject)) return true;
  try {
    if (!subject.startsWith('https://')) return false;
    const url = new URL(subject);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
};
if (process.argv.length !== 3 || !validContact()) {
  console.error('사용법  node scripts/generate-vapid.mjs mailto:admin@example.com');
  console.error('메일 주소 대신 운영자 연락처가 있는 HTTPS 주소를 넣어도 됩니다.');
  process.exit(1);
}
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const raw = await crypto.subtle.exportKey('raw', pair.publicKey);
const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey);
console.error('VAPID_PRIVATE_KEY는 비밀값입니다. 공유하거나 저장소에 올리지 마세요.');
console.log(`VAPID_PUBLIC_KEY=${Buffer.from(raw).toString('base64url')}`);
console.log(`VAPID_PRIVATE_KEY=${d}`);
console.log(`VAPID_SUBJECT=${JSON.stringify(subject)}`);
