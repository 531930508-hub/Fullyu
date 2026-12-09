---
name: browser-async-transaction-testing
description: Test asynchronous transactional flows in a running app — payment, order submission, handover/fulfillment, stock deduction, receipt confirmation — where a click starts work that finishes later. Use when writing or debugging browser acceptance scripts, when a test reads state right after a click and sees stale or missing data, when a passing test must be distinguished from a real business-logic defect, or when verifying that an inventory change or audit event happened exactly once.
---

# Browser Async Transaction Testing

## Overview

Transactional UI flows complete after the click returns. Tests that read state on the next line observe the pre-transaction world and fail for timing reasons that look exactly like business-logic bugs. Wait on explicit postconditions, assert at both the UI and the persisted layer, and verify effects happened exactly once.

## Core Rule

**A click returning is not a transaction completing.** Submitting a payment, confirming a handover, or acknowledging a receipt dispatches async work: a request, a lock acquisition, a DB write, a state refresh. Never read state on the line after the click.

Forbidden:

```js
await page.click('#pay');
const status = await page.textContent('#order-status');  // reads pre-transaction state
```

## Wait on Postconditions, Not Time

Pick a condition that can only be true after the transaction settled:

| Flow | Postcondition to wait for |
| --- | --- |
| Payment submit | Payment dialog detached, **or** an explicit error message node appears |
| Handover / fulfillment | The counter text reaches its terminal value (`2/2`), or status text becomes the expected terminal string |
| Receipt / pickup confirm | Record status text equals `delivered` (or the project's terminal token) |
| Rejected input | The specific rejection message renders — not merely "dialog still open" |

Rules:

- Wait for **one of success-or-explicit-failure**, so a genuine rejection fails fast instead of timing out.
- Never use a fixed sleep as the barrier. A sleep that passes locally hides the race rather than testing it.
- Waiting for "dialog closed" alone is insufficient when the dialog also closes on cancel. Pair it with a state assertion.

## Assert at Two Layers

UI text alone proves rendering, not persistence. Assert both for every money- or stock-moving step.

Verified pattern from the teahour assisted-order flow: the bill panel rendered ¥40 → ¥38 **and** the persisted order line was separately confirmed at unit price 19.00. Either assertion alone would have passed over a discount applied in the UI but dropped on write, or written correctly but rendered stale.

For each transaction assert:

1. The UI value the operator sees.
2. The persisted record fetched back through the API.
3. Where relevant, the derived aggregate (store net, stock on hand).

## Exactly-Once Effects

Assert the **delta**, not the presence of change. "Stock decreased" passes when a double-submit decremented twice.

- Snapshot the stock or balance before, compare after: the difference must equal the expected quantity exactly.
- Count audit events for the transaction: expect exactly one row per logical action. The teahour run traced login, order submit, payment success and retail-delivery confirmation as discrete single rows — a duplicate there is the signal a retry leaked through.
- A terminal state reached twice is a defect even when the final value looks right.

## Stale-State Races

Two clients holding the same record is the normal failure mode for counter-staffed flows (two tablets, a reopened tab, an operator double-tapping).

Reproduce with two concurrent clients on one record:

- Both load the record.
- Both act on it.
- Expect **one success and one explicit rejection** — not two successes, not one silent no-op.
- Assert the effect landed once: one handover, one stock deduction, one audit row.

A rejection that renders no message is a defect even if the data stayed correct; the operator cannot tell what happened.

## Negative Paths Are Mandatory

Run these deliberately rather than assuming the guard works. All of the following were executed and confirmed in the teahour flow:

- Invalid member code → `400`, and no discount applied anywhere.
- Wrong pickup code → `404`, and no delivery, no stock movement.
- Cross-role access (staff reading HQ finance, audit role reading member benefits, one store's manager reading another's queue) → `403` each.

For a **rejected payment** specifically, assert all three:

1. The draft/cart survives intact and is still editable.
2. No order record was created.
3. No stock or balance moved.

A rejected payment that silently clears the cart loses the customer's order; a rejected payment that creates a pending order poisons the queue.

## Test the Target You Ship

Acceptance that runs only the compiled artifact can pass while the documented dev command is entirely broken.

Real instance: the teahour backend's `dev` script ran TypeScript through tsx/esbuild, which does not emit `emitDecoratorMetadata`. Every NestJS service was injected as `undefined` and every route returned 500. All 76 tests and 44 browser checks were green because they ran against the compiled build. The defect surfaced only when the dev command itself was exercised.

Therefore:

- Boot the app through **each** documented entry point (dev watch mode and production build) and hit at least one real route on each.
- Treat a decorator/metadata-dependent framework (NestJS, TypeORM, Angular) as a specific risk: verify DI resolves, don't assume the transpiler honored tsconfig.

## Triage: Timing Bug or Business Bug

When an async transaction test fails, resolve this **before** editing business code:

1. Re-read the same state after the postcondition is satisfied. If it is now correct, the test was reading too early — fix the test.
2. Compare the state immediately after the click against the state after settlement. A difference confirms a test-timing error; identical wrong values point at business logic.
3. Only after the postcondition-based read still fails, inspect the handler, lock, or transaction.

Changing business logic to satisfy a test that reads too early introduces a real defect to silence a false one.

## Reporting Results

- Report only assertions that actually ran, with their observed values (`¥40 → ¥38`, `prepay_id=mock_A160_751819`, `1/2 pending → 2/2 ready`).
- Name the checks that were deliberately provoked, so a reader can tell enforced guards from untested ones.
- State verification gaps explicitly: screenshots captured but not inspected, platforms not available locally, DB engines not swapped, concurrency not load-tested.
- When any external integration is mocked, say so and confirm no real charge, print, or third-party call occurred.
