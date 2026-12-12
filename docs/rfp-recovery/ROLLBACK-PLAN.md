# Rollback Plan

1. Set `RFP_WRITER_MODE=paused` (immediate app write stop).
2. Disable coordinator cron / ignore `POST /api/coordinator/run`.
3. Revert Lovable deployment to prior `main` commit (`1345f9e`) if coordinator mis-writes.
4. Clear or freeze `Writer coordination` lease row (Mode=`paused`, Expires at ms=`0`).
5. Audit `Mutation receipts` and `Activity` for coordinator-origin rows; reconcile manually in Sheets if needed.
6. ChatGPT: stop appending intake rows until root cause addressed.

Digest and dashboard read paths remain available on rollback commit; discovery returns to manual/supervised mode.