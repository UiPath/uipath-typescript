import { describe, it, expect, vi, afterEach } from 'vitest';
import { TEST_CONSTANTS } from '../../../utils/constants/common';

const ASCII_TEXT = 'Shared/Finance';
const ASCII_BASE64 = 'U2hhcmVkL0ZpbmFuY2U=';
const UNICODE_TEXT = 'héllo wörld ✓';
const UNICODE_BASE64 = Buffer.from(UNICODE_TEXT, 'utf8').toString('base64');

type Base64Module = typeof import('../../../../src/utils/encoding/base64');

/** Loads a fresh copy of the module so `isBrowser` is re-evaluated against the current globals. */
async function loadBase64(): Promise<Base64Module> {
  vi.resetModules();
  return import('../../../../src/utils/encoding/base64');
}

describe.each([
  ['Node.js', () => undefined],
  ['browser', () => vi.stubGlobal('window', { document: {}, location: { search: '', href: TEST_CONSTANTS.BASE_URL } })],
])('base64 in a %s environment', (_environment, setupEnvironment) => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('encodes ASCII text', async () => {
    setupEnvironment();
    const { encodeBase64 } = await loadBase64();

    expect(encodeBase64(ASCII_TEXT)).toBe(ASCII_BASE64);
  });

  it('encodes multi-byte UTF-8 text', async () => {
    setupEnvironment();
    const { encodeBase64 } = await loadBase64();

    expect(encodeBase64(UNICODE_TEXT)).toBe(UNICODE_BASE64);
  });

  it('decodes ASCII text', async () => {
    setupEnvironment();
    const { decodeBase64 } = await loadBase64();

    expect(decodeBase64(ASCII_BASE64)).toBe(ASCII_TEXT);
  });

  it('decodes multi-byte UTF-8 text', async () => {
    setupEnvironment();
    const { decodeBase64 } = await loadBase64();

    expect(decodeBase64(UNICODE_BASE64)).toBe(UNICODE_TEXT);
  });

  it('round-trips text through encode and decode', async () => {
    setupEnvironment();
    const { encodeBase64, decodeBase64 } = await loadBase64();

    expect(decodeBase64(encodeBase64(UNICODE_TEXT))).toBe(UNICODE_TEXT);
  });
});
