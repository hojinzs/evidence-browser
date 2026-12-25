---
"@evidence-browser/api": patch
"@evidence-browser/web": patch
---

Require a one-time token for first-admin setup and at least 12 characters for new local passwords. Use the token from API startup logs or provide `SETUP_TOKEN`. Repeated failed logins now return HTTP 429 with a retry delay.

Back up SQLite before upgrading. Schema version 4 records used token fingerprints and requires restoring the backup to roll back.
