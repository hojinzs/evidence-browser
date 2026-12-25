---
"@evidence-browser/api": patch
---

Prevent concurrent reads of a new or expired bundle from returning incomplete files. Failed extractions now clean up partial files before retrying.
