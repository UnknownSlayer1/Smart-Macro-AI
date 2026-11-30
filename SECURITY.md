# Security and publication

Private Gemini, Stripe and Firebase Admin credentials belong in the deployment's
server environment. Never prefix them with `VITE_`, commit local environment
files, or include them in browser output. Download the Stripe CLI separately
instead of committing its executable.

The deployment uses Node.js 24.x. Run `npm ci`, `npm audit` and
`npm run build` before deploying dependency changes. The gRPC override keeps
Firebase's older Node transport on a patched release; review it when upgrading
the Firebase client SDK.

The scoped `jwks-rsa` override uses `jose` 5.10.0 because Firebase Admin 14's
CommonJS dependency cannot load ESM-only `jose` 6 in Vercel's function runtime.
See https://github.com/firebase/firebase-admin-node/issues/3181. Review this
workaround when that upstream issue is fixed. The runtime-loading regression
test disables Node's synchronous ESM interop to catch this startup failure.

Previously committed Stripe test and webhook credentials must be revoked or
rotated in Stripe even after they have been removed from Git. Deploy their
replacements and verify signed webhook handling. Removing files or rewriting
Git history does not revoke credentials or invalidate cached copies.

When a sanitized history replaces the old history, replace old working clones
or carefully rebase their work. Do not merge old branches back into the cleaned
repository. Old pull-request refs and cached commit views may require separate
GitHub cleanup before the repository can be published.
