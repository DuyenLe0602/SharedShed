# Smart Locker setup and recovery

The current local implementation is documented in [smart-locker-lifecycle.md](smart-locker-lifecycle.md).
It covers size eligibility, atomic assignment and all four handoffs, rolling
24-hour access, one borrower pickup renewal, safe lender retrieval after cancellation,
legacy compatibility, default-off rollout configuration and local test commands.

See [smart-locker-cutover.md](smart-locker-cutover.md) for the deployed-handler
review, scheduler cutover, conditional rollback and separately approved reversible
reconciliation plan. Billing was verified enabled in the read-only investigation;
the former disabled-billing diagnosis is historical, not the current prerequisite.

No production locker reset, data migration, deployment, or scheduler change is
performed by these local changes. Approval is separate from locker readiness, and
expiration alone never proves that a compartment is empty.
