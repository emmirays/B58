import assert from "node:assert/strict";
import { test } from "vitest";
import {
  Base58Error,
  base58Decode,
  base58Encode,
  isLikelyBase58,
} from "./base58";

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function fromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function referenceEncode(bytes: Uint8Array): string {
  let value = 0n;
  for (const byte of bytes) value = value * 256n + BigInt(byte);

  let encoded = "";
  while (value > 0n) {
    encoded = ALPHABET[Number(value % 58n)] + encoded;
    value /= 58n;
  }

  let leadingZeroes = 0;
  while (leadingZeroes < bytes.length && bytes[leadingZeroes] === 0) {
    leadingZeroes++;
  }

  return "1".repeat(leadingZeroes) + encoded;
}

function makeRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state;
  };
}

const VECTORS: Array<[hex: string, base58: string]> = [
  ["", ""],
  ["00", "1"],
  ["000000", "111"],
  ["61", "2g"],
  ["626262", "a3gV"],
  ["636363", "aPEr"],
  ["73696d706c792061206c6f6e6720737472696e67", "2cFupjhnEsSn59qHXstmK2ffpLv2"],
  [
    "00eb15231dfceb60925886b67d065299925915aeb172c06647",
    "1NS17iag9jJgTHD1VXjvLCEnZuQ3rJDE9L",
  ],
  ["516b6fcd0f", "ABnLTmg"],
  ["bf4f89001e670274dd", "3SEo3LWLoPntC"],
  ["572e4794", "3EFU7m"],
  ["ecac89cad93923c02321", "EJDM8drfXA6uyA"],
  ["10c8511e", "Rt5zm"],
  ["00000000000000000000", "1111111111"],
];

test("matches the published Bitcoin base58 vectors", () => {
  for (const [hex, expected] of VECTORS) {
    assert.equal(base58Encode(fromHex(hex)), expected, `encode ${hex}`);
    assert.deepEqual(base58Decode(expected), fromHex(hex), `decode ${expected}`);
  }
});

test("agrees with an independent big-integer implementation", () => {
  const random = makeRandom(0x5eed1234);
  const lengths = [0, 1, 2, 31, 32, 33, 63, 64, 65];

  for (let round = 0; round < 20_000; round++) {
    const length = lengths[round % lengths.length];
    const bytes = new Uint8Array(length);
    for (let i = 0; i < length; i++) bytes[i] = random() & 0xff;

    // Exercise the leading-zero path, which the `1` prefix depends on.
    if (round % 7 === 0 && length > 0) {
      bytes[0] = 0;
      if (round % 14 === 0 && length > 1) bytes[1] = 0;
    }

    const encoded = base58Encode(bytes);
    assert.equal(encoded, referenceEncode(bytes));
    assert.deepEqual(base58Decode(encoded), bytes);
  }
});

test("preserves every leading zero byte as a leading '1'", () => {
  for (let zeroes = 0; zeroes <= 8; zeroes++) {
    const bytes = new Uint8Array(zeroes + 4);
    bytes.set([1, 2, 3, 4], zeroes);

    const encoded = base58Encode(bytes);
    assert.equal(encoded.slice(0, zeroes), "1".repeat(zeroes));
    assert.notEqual(encoded[zeroes], "1");
    assert.deepEqual(base58Decode(encoded), bytes);
  }
});

test("rejects the characters base58 deliberately leaves out", () => {
  for (const char of ["0", "O", "I", "l"]) {
    assert.equal(isLikelyBase58(char), false, `${char} should not be base58`);
    assert.throws(
      () => base58Decode(char),
      (err: unknown) =>
        err instanceof Base58Error && (err as Error).message.includes(char)
    );
  }
});

test("reports the position of the first invalid character", () => {
  assert.throws(
    () => base58Decode("abc0def"),
    (err: unknown) => (err as Error).message.includes("position 3")
  );
});

test("treats whitespace around a key as insignificant", () => {
  const bytes = fromHex("516b6fcd0f");
  assert.deepEqual(base58Decode("  ABnLTmg\n"), bytes);
  assert.equal(isLikelyBase58(" ABnLTmg "), true);
});

test("treats empty input as empty output rather than an error", () => {
  assert.equal(base58Encode(new Uint8Array(0)), "");
  assert.deepEqual(base58Decode(""), new Uint8Array(0));
  assert.equal(isLikelyBase58(""), false);
});
