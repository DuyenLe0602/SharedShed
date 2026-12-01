# Smart Locker setup and recovery

The current implementation is documented in
[smart-locker-lifecycle.md](smart-locker-lifecycle.md). It covers size eligibility,
atomic assignment, all four handoffs, rolling 24-hour access, one borrower pickup
renewal, and lender retrieval after pickup cancellation.

## When access needs recovery

Approval is separate from locker readiness. If approval succeeds but assignment
or code creation fails, the lender can retry setup from the reservation card.
Unavailable compatible capacity leaves the approval saved.

For expired or missing stage access, use the recovery action when offered.
Recovery validates the reservation, participant, locker, and stage. It does not
move an assignment to another locker or confirm a physical handoff. Older
reservations with no recorded locker fit may require lender fit confirmation.

If the records disagree or legacy pickup deadlines cannot be established, the
backend can require manual review. Check the reservation, locker, passcode, and
workflow together; do not clear occupancy based only on dates or an expired code.

## Operational references

See [hardware setup](hardware-setup.md) for keypad verification and physical
unlocking. App handoff confirmation remains separate from hardware access.

The [cutover runbook](smart-locker-cutover.md) records the earlier backend
replacement and reconciliation plan. Its deployed-service observations are
historical; verify current Firebase state before applying operational steps.
