---
"@evidence-browser/api": patch
---

Report the data directory and server UID when startup fails due to directory permissions. Docker Quick Start and Compose now use named volumes. Existing Compose installations should keep their `./data` bind mount using the README override.
