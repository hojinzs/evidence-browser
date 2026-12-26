---
"evidence-browser-cli": minor
---

Add `eb upload --replace` and `eb login <url> --api-key-stdin`. Explain invalid bundle IDs, corrupt ZIPs and connection failures. Login without a terminal now requires explicit piped input, and cancelled or unconfirmed bundle deletes exit non-zero.

Replacement deletes the existing bundle and its share links before retrying once. If the retry fails, the original bundle may be lost.
