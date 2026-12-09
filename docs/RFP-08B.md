# RFP-08B foundation
Baseline: 7efbbaf166eaada36e51638afa2a76fdc68c51cf.
Preserve the Lovable TanStack Start scaffold, Vite configuration and Bun lockfile.
The application shell deliberately exposes no procurement data or credentials before authentication.
Google Sheets is canonical; no public spreadsheet access or bundled snapshot is permitted.
Next: establish authenticated read-only server integration and validate the actual Lovable runtime.
Release gates: exact-head CI, browser preview, authentication and no unauthorized data access.
The previously reported Lovable preview failure has not been diagnosed; the baseline commit changed README only.
