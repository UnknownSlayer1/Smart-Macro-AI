# Security and publication

Private Gemini, Stripe and Firebase Admin credentials belong in the deployment's
server environment. Never prefix them with `VITE_`, commit local environment
files, or include them in browser output. Download the Stripe CLI separately
instead of committing its executable.

The project requires Node.js 22 or newer. Run `npm ci`, `npm audit` and
`npm run build` before deploying dependency changes. The gRPC override keeps
Firebase's older Node transport on a patched release; review it when upgrading
the Firebase client SDK.

Previously committed Stripe test and webhook credentials must be revoked or
rotated in Stripe even after they have been removed from Git. Deploy their
replacements and verify signed webhook handling. Removing files or rewriting
Git history does not revoke credentials or invalidate cached copies.

When a sanitized history replaces the old history, replace old working clones
or carefully rebase their work. Do not merge old branches back into the cleaned
repository. Old pull-request refs and cached commit views may require separate
GitHub cleanup before the repository can be published.
