const directives = {
  "default-src": ["'self'"],
  // Next inlines its bootstrap and RSC payload scripts. A static export has no
  // server to mint a per-request nonce, so those inline scripts are allowed by
  // keyword. Exfiltration is blocked by connect-src/img-src/form-action below.
  "script-src": ["'self'", "'unsafe-inline'"],
  // Motion animates by writing to the style attribute.
  "style-src": ["'self'", "'unsafe-inline'"],
  "img-src": ["'self'", "data:", "blob:"],
  "font-src": ["'self'"],
  // The built site talks to nothing.
  "connect-src": ["'self'"],
  "object-src": ["'none'"],
  "base-uri": ["'none'"],
  "form-action": ["'none'"],
  "frame-ancestors": ["'none'"],
  "upgrade-insecure-requests": [],
};

export const contentSecurityPolicy = Object.entries(directives)
  .map(([directive, values]) => [directive, ...values].join(" "))
  .join("; ");

// frame-ancestors is ignored in a meta tag and has to arrive as a real header,
// which vercel.json sends. X-Frame-Options covers the same ground for the rest.
export const metaContentSecurityPolicy = contentSecurityPolicy
  .split("; ")
  .filter((directive) => !directive.startsWith("frame-ancestors"))
  .join("; ");
