'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
let passed = 0;
function check(name, fn) { fn(); passed++; console.log('PASS', name); }
function loadPure(rel, globalName) {
  const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const m = html.match(/\/\*PURE-START\*\/([\s\S]*?)\/\*PURE-END\*\//);
  assert.ok(m, rel + ' has PURE section');
  assert.ok(!html.includes('innerHTML'), rel + ' must not use innerHTML (XSS)');
  const mod = { exports: {} };
  new Function('module', 'exports', m[1] + '\nmodule.exports = ' + globalName + ';')(mod, mod.exports);
  return mod.exports;
}
const P = loadPure('tools/photo-privacy-scrubber.html', 'PhotoScrub');
const H = loadPure('tools/har-sanitizer.html', 'HarSanitizer');
const S = loadPure('tools/subtitle-timing-fixer.html', 'SubtitleFixer');

// Photo: synthetic JPEG with APP1 Exif segment
check('photo scan detects EXIF in JPEG, clean JPEG has none', () => {
  const exif = Buffer.from('Exif\0\0' + 'x'.repeat(20));
  const seg = Buffer.alloc(4 + exif.length);
  seg[0] = 0xFF; seg[1] = 0xE1; seg.writeUInt16BE(exif.length + 2, 2); exif.copy(seg, 4);
  const jpg = new Uint8Array(Buffer.concat([Buffer.from([0xFF, 0xD8]), seg, Buffer.from([0xFF, 0xD9])]));
  const r = P.scanBytes(jpg);
  assert.strictEqual(r.format, 'jpeg'); assert.strictEqual(r.hasExif, true);
  const clean = P.scanBytes(new Uint8Array([0xFF, 0xD8, 0xFF, 0xD9]));
  assert.strictEqual(clean.hasExif, false);
});
check('photo cleanName strips path/extension safely', () => {
  assert.ok(!P.cleanName('../../etc/passwd.jpg').includes('/'));
});

// HAR: fictional secrets must be redacted, status kept
check('har redacts auth/cookie/token/JWT, keeps status', () => {
  const har = JSON.stringify({ log: { entries: [{
    request: { method: 'GET', url: 'https://example.com/api?token=FAKESECRET123&page=1',
      headers: [{ name: 'Authorization', value: 'Bearer FAKESECRET123' }, { name: 'Cookie', value: 'session=FAKE' }],
      queryString: [{ name: 'token', value: 'FAKESECRET123' }, { name: 'page', value: '1' }] },
    response: { status: 500, headers: [{ name: 'Set-Cookie', value: 's=FAKE' }],
      content: { text: '{"jwt":"eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signaturepart"}' } },
    time: 1234 }] } });
  const r = H.sanitizeHar(har, {});
  assert.ok(!r.error, JSON.stringify(r));
  const out = typeof r.har === 'string' ? r.har : JSON.stringify(r.har);
  assert.ok(!out.includes('FAKESECRET123'), 'secret leaked');
  assert.ok(!out.includes('session=FAKE'), 'cookie leaked');
  assert.ok(out.includes('500'), 'status kept');
  const totalRed = typeof r.redactions === 'number' ? r.redactions
    : Object.values(r.redactions || {}).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0);
  assert.ok(totalRed >= 3, 'redactions counted: ' + JSON.stringify(r.redactions));
});
check('har invalid JSON returns error', () => {
  assert.ok(H.sanitizeHar('not json', {}).error);
});

// Subtitles
check('subtitle shift + overlap fix + fast cue flag', () => {
  const srt = '1\n00:00:01,000 --> 00:00:03,000\nHello world\n\n2\n00:00:02,500 --> 00:00:04,000\nOverlap here\n\n3\n00:00:05,000 --> 00:00:05,500\nThis sentence is far too long to read in half a second flat\n';
  const r = S.process(srt, { shiftMs: 1500, outputFormat: 'srt' });
  assert.ok(!r.error, JSON.stringify(r));
  assert.strictEqual(r.cueCount, 3);
  assert.ok(r.overlapsFixed >= 1);
  assert.ok(r.output.includes('00:00:02,500'));
  assert.ok(r.fastCues.length >= 1);
});
check('subtitle SRT->VTT and invalid input', () => {
  const r = S.process('1\n00:00:01,000 --> 00:00:02,000\nHi\n', { outputFormat: 'vtt' });
  assert.ok(r.output.startsWith('WEBVTT'));
  assert.ok(S.process('garbage', {}).error);
});

console.log(passed + ' utilities tests PASS');
