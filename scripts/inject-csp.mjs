import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { metaContentSecurityPolicy } from "../lib/csp.mjs";

const EXISTING_META =
  /<meta http-equiv="Content-Security-Policy"[^>]*>/gi;

/**
 * `output: "export"` produces plain files with no server to set headers, so the
 * policy has to travel inside the HTML. A meta CSP only governs what the parser
 * reads after it, and Next emits its preload and bootstrap script tags first,
 * so the tag goes immediately after <head> rather than wherever React put it.
 */
export function injectCspMeta(html, policy) {
  const headOpen = html.match(/<head[^>]*>/i);
  if (!headOpen) return null;

  const meta = `<meta http-equiv="Content-Security-Policy" content="${policy}">`;
  const cleaned = html.replace(EXISTING_META, "");
  const insertAt = cleaned.indexOf(headOpen[0]) + headOpen[0].length;

  return cleaned.slice(0, insertAt) + meta + cleaned.slice(insertAt);
}

async function* htmlFiles(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* htmlFiles(full);
    else if (entry.name.endsWith(".html")) yield full;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const outDir = process.argv[2] ?? "out";
  const skipped = [];
  let injected = 0;

  for await (const file of htmlFiles(outDir)) {
    const html = injectCspMeta(
      await readFile(file, "utf8"),
      metaContentSecurityPolicy
    );

    if (html === null) skipped.push(file);
    else {
      await writeFile(file, html);
      injected++;
    }
  }

  if (skipped.length > 0) {
    console.error(`No <head> to secure in:\n  ${skipped.join("\n  ")}`);
    process.exit(1);
  }

  if (injected === 0) {
    console.error(`No pages found in ${outDir}. Did the build run?`);
    process.exit(1);
  }

  console.log(`Applied the Content-Security-Policy to ${injected} page(s).`);
}
