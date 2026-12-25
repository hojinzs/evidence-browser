---
"evidence-browser-cli": patch
---

Fix `eb whoami` to honor URL and API key flags and environment variables before saved settings, show each value's source, and exit with code 1 when credentials are missing or rejected.
