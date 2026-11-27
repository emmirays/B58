import assert from "node:assert/strict";
import { test } from "vitest";
import nacl from "tweetnacl";
import { base58Decode, base58Encode } from "./base58";
import {
  SECRET_KEY_LENGTH,
  deriveKeyInfo,
  generateKeypair,
  parseBase58SecretKey,
  parseJsonSecretKey,
  secretKeyToBase58,
  secretKeyToJson,
} from "./solanaKeys";

function fixtureKeypair() {
  const seed = new Uint8Array(32);
  for (let i = 0; i < seed.length; i++) seed[i] = i;
  return nacl.sign.keyPair.fromSeed(seed);
}

function expectOk(result: ReturnType<typeof parseJsonSecretKey>): Uint8Array {
  assert.equal(result.ok, true, result.ok ? "" : result.error);
  return (result as { ok: true; bytes: Uint8Array }).bytes;
}

function expectError(result: ReturnType<typeof parseJsonSecretKey>): string {
  assert.equal(result.ok, false, "expected the input to be rejected");
  return (result as { ok: false; error: string }).error;
}

test("accepts a real 64-byte key written as a JSON array", () => {
  const { secretKey } = fixtureKeypair();
  const parsed = expectOk(parseJsonSecretKey(secretKeyToJson(secretKey)));
  assert.deepEqual(parsed, secretKey);
});

test("accepts the JSON the Solana CLI actually writes, spaces and all", () => {
  const { secretKey } = fixtureKeypair();
  const spaced = `  [ ${Array.from(secretKey).join(", ")} ]\n`;
  assert.deepEqual(expectOk(parseJsonSecretKey(spaced)), secretKey);
});

test("explains, rather than guesses, what is wrong with bad JSON input", () => {
  const { secretKey } = fixtureKeypair();
  const full = Array.from(secretKey);

  assert.match(expectError(parseJsonSecretKey("   ")), /empty/i);
  assert.match(expectError(parseJsonSecretKey("[1, 2,")), /JSON syntax/i);
  assert.match(expectError(parseJsonSecretKey('"not an array"')), /JSON array/i);
  assert.match(
    expectError(parseJsonSecretKey(JSON.stringify(full.slice(0, 32)))),
    /length is 32.*expected 64/i
  );
  assert.match(
    expectError(parseJsonSecretKey(JSON.stringify([...full, 7]))),
    /length is 65.*expected 64/i
  );
});

test("rejects array entries that are not whole bytes", () => {
  const full = Array.from(fixtureKeypair().secretKey) as unknown[];

  const withFloat = [...full];
  withFloat[5] = 12.5;
  assert.match(
    expectError(parseJsonSecretKey(JSON.stringify(withFloat))),
    /index 5 is not an integer/i
  );

  const withString = [...full];
  withString[0] = "12";
  assert.match(
    expectError(parseJsonSecretKey(JSON.stringify(withString))),
    /index 0 is not an integer/i
  );

  const withNull = [...full];
  withNull[63] = null;
  assert.match(
    expectError(parseJsonSecretKey(JSON.stringify(withNull))),
    /index 63 is not an integer/i
  );

  for (const [index, value] of [
    [1, -1],
    [2, 256],
  ] as const) {
    const outOfRange = [...full];
    outOfRange[index] = value;
    assert.match(
      expectError(parseJsonSecretKey(JSON.stringify(outOfRange))),
      new RegExp(`index ${index}.*byte range`, "i")
    );
  }
});

test("accepts a real 64-byte key written as Base58", () => {
  const { secretKey } = fixtureKeypair();
  const parsed = expectOk(parseBase58SecretKey(secretKeyToBase58(secretKey)));
  assert.deepEqual(parsed, secretKey);
});

test("rejects a Base58 string that decodes to the wrong size", () => {
  // A 32-byte public key is valid Base58 but is not a secret key.
  const { publicKey } = fixtureKeypair();
  assert.match(
    expectError(parseBase58SecretKey(base58Encode(publicKey))),
    /32 bytes.*expected 64/i
  );
});

test("rejects a Base58 string containing a look-alike character", () => {
  const { secretKey } = fixtureKeypair();
  const encoded = secretKeyToBase58(secretKey);
  const corrupted = `${encoded.slice(0, 10)}0${encoded.slice(11)}`;
  assert.match(expectError(parseBase58SecretKey(corrupted)), /Invalid character/i);
  assert.match(expectError(parseBase58SecretKey("  ")), /empty/i);
});

test("converts between the two formats without changing the key", () => {
  for (let round = 0; round < 200; round++) {
    const { secretKey } = nacl.sign.keyPair();

    const asBase58 = secretKeyToBase58(secretKey);
    const asJson = secretKeyToJson(secretKey);

    assert.deepEqual(expectOk(parseBase58SecretKey(asBase58)), secretKey);
    assert.deepEqual(expectOk(parseJsonSecretKey(asJson)), secretKey);
    assert.equal(secretKeyToJson(base58Decode(asBase58)), asJson);
  }
});

test("derives the public key the wallet will show", () => {
  const { secretKey, publicKey } = fixtureKeypair();
  const info = deriveKeyInfo(secretKey);

  assert.deepEqual(info.publicKeyBytes, publicKey);
  assert.equal(info.publicKeyBase58, base58Encode(publicKey));
  assert.equal(info.isValidKeypair, true);
});

test("flags a key whose two halves do not belong together", () => {
  const { secretKey } = fixtureKeypair();
  const other = nacl.sign.keyPair();

  const mismatched = new Uint8Array(secretKey);
  mismatched.set(other.publicKey, 32);
  assert.equal(deriveKeyInfo(mismatched).isValidKeypair, false);

  const flippedBit = new Uint8Array(secretKey);
  flippedBit[40] ^= 0x01;
  assert.equal(deriveKeyInfo(flippedBit).isValidKeypair, false);

  const flippedSeedBit = new Uint8Array(secretKey);
  flippedSeedBit[3] ^= 0x01;
  assert.equal(deriveKeyInfo(flippedSeedBit).isValidKeypair, false);
});

test("generates keypairs that pass its own validity check", () => {
  for (let round = 0; round < 50; round++) {
    const generated = generateKeypair();
    assert.equal(generated.secretKeyBytes.length, SECRET_KEY_LENGTH);

    const info = deriveKeyInfo(generated.secretKeyBytes);
    assert.equal(info.isValidKeypair, true);
    assert.equal(info.publicKeyBase58, generated.publicKeyBase58);
    assert.deepEqual(info.publicKeyBytes, generated.publicKeyBytes);
  }
});
