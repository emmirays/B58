import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { contentSecurityPolicy, metaContentSecurityPolicy } from "./csp.mjs";
import { injectCspMeta } from "../scripts/inject-csp.mjs";

function parse(policy: string): Map<string, string[]> {
  return new Map(
    policy.split("; ").map((directive) => {
      const [name, ...values] = directive.split(" ");
      return [name, values];
    })
  );
}

test("allows no origin the site does not serve itself", () => {
  const policy = parse(contentSecurityPolicy);

  for (const [directive, values] of policy) {
    for (const value of values) {
      assert.ok(
        !/^(https?:)?\/\//.test(value),
        `${directive} allows the external origin ${value}`
      );
    }
  }

  assert.deepEqual(policy.get("default-src"), ["'self'"]);
  assert.deepEqual(policy.get("connect-src"), ["'self'"]);
  assert.deepEqual(policy.get("form-action"), ["'none'"]);
  assert.deepEqual(policy.get("object-src"), ["'none'"]);
  assert.deepEqual(policy.get("base-uri"), ["'none'"]);
});

test("drops frame-ancestors from the meta tag, where browsers ignore it", () => {
  assert.ok(contentSecurityPolicy.includes("frame-ancestors 'none'"));
  assert.ok(!metaContentSecurityPolicy.includes("frame-ancestors"));
});

test("serves the same policy as a header as it embeds in the page", () => {
  const config = JSON.parse(readFileSync("vercel.json", "utf8"));
  const header = config.headers
    .flatMap((entry: { headers: Array<{ key: string; value: string }> }) =>
      entry.headers
    )
    .find((entry: { key: string }) => entry.key === "Content-Security-Policy");

  assert.ok(header, "vercel.json must send a Content-Security-Policy header");
  assert.equal(header.value, contentSecurityPolicy);
});

test("puts the policy ahead of every script on the page", () => {
  const page =
    '<!DOCTYPE html><html><head><link rel="preload" href="/a.js">' +
    '<script src="/a.js"></script><title>B58</title></head>' +
    "<body><script>ok()</script></body></html>";

  const injected = injectCspMeta(page, metaContentSecurityPolicy);
  assert.ok(injected, "the page should have been secured");

  assert.ok(injected.startsWith("<!DOCTYPE html><html><head><meta http-equiv"));
  assert.ok(injected.indexOf("Content-Security-Policy") < injected.indexOf("<script"));
  assert.ok(injected.includes("<title>B58</title>"));
});

test("replaces an existing policy instead of stacking a second one", () => {
  const page =
    '<html><head><meta http-equiv="Content-Security-Policy" content="default-src *">' +
    "<title>B58</title></head><body></body></html>";

  const injected = injectCspMeta(page, metaContentSecurityPolicy);
  assert.ok(injected, "the page should have been secured");

  assert.equal(injected.match(/Content-Security-Policy/g)?.length, 1);
  assert.ok(!injected.includes("default-src *"));
});

test("refuses to silently pass a page it cannot secure", () => {
  assert.equal(injectCspMeta("<html><body>no head</body></html>", "x"), null);
});
