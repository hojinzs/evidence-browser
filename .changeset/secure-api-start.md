---
"@evidence-browser/api": patch
---

Run the built API in production mode with `npm run start`. Startup rejects a missing, blank, or default `AUTH_SECRET`, and session cookies carry the `Secure` flag.

Docker already runs in production mode. If your Docker deployment uses an empty or whitespace-only `AUTH_SECRET`, set a non-blank secret before upgrading or the container will fail to start.
