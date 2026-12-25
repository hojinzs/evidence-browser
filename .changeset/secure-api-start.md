---
"@evidence-browser/api": patch
---

Run the built API in production mode with `npm run start`. Startup rejects a missing, blank, or default `AUTH_SECRET`, and session cookies carry the `Secure` flag.
