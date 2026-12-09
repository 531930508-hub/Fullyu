---
name: full-yu-design-workflow
description: Use when designing, redesigning, prototyping, or implementing UI/UX for Full愈 mini-program or PC admin products, especially when requirements come from Feishu/Lark, Figma, screenshots, local UI assets, or existing source code.
---

# Full愈 Design Workflow

## Core Principle

Design from verified Full愈 context, not generic UI conventions. Produce and validate an interactive prototype before modifying production code. Do not treat prototype approval as coding approval unless the user explicitly authorizes implementation.

## Required Skill Routing

- **REQUIRED SUB-SKILL:** Use `design-source-ingestion` when work depends on Figma, Feishu/Lark, screenshots, exported UI, or another visual baseline.
- For Feishu documents, invoke `lark-doc`; do not substitute MCP discovery or WebFetch.
- **REQUIRED SUB-SKILL:** Use `superpowers:brainstorming` before creating or changing product behavior.
- Use `product-design:flow-mobile` for mini-program flows and `product-design:flow-web` or `design-review:ui-designer` for PC admin flows when applicable.
- After implementation, use relevant alignment, accessibility, and Design QA skills.

## Source Authority

Resolve conflicts in this order:

1. Current explicit user requirements
2. Current brand source, design tokens, and production source code
3. User-approved current prototype
4. Local exported UI or verified design-source content
5. Historical screenshots, summaries, and conversation notes

Never hardcode historical colors or components when a current source of truth exists. Keep mini-program and PC admin design systems separate unless shared tokens are verified.

## Workflow

1. **Identify scope.** Confirm product surface, target users, affected screens, task stage, and whether the request is design-only or includes implementation.
2. **Ingest requirements.** Read provided documents and visual sources. For Feishu URLs, use `lark-doc`. For inaccessible Figma URLs, use `design-source-ingestion`, an authorized Figma connector, or local exports. Never claim content was read without tool evidence.
3. **Inspect the current product.** Read relevant source, routes, components, styles, tokens, and existing interaction patterns before proposing UI.
4. **Clarify critical rules.** Ask one or two questions at a time about permissions, ownership, state transitions, lifecycle, exceptional states, and cross-day behavior. Avoid interrogation loops.
5. **Propose direction.** Give one recommended approach with its main tradeoff; add alternatives only when they represent meaningful choices.
6. **Build an interactive prototype.** Match verified Full愈 visual language and real page structure. Cover the golden path plus relevant empty, loading, error, permission, completed, expired, and history states. Validate that the preview opens and key interactions work.
7. **Iterate.** Incorporate feedback into a new version. Maintain a screen-by-state coverage list so no requested page or state is silently omitted. Export a standalone local HTML file when requested.
8. **Stop for approval.** Summarize the approved behavior and ask whether to begin coding. Do not edit production source until the user explicitly confirms implementation.
9. **Implement minimally.** After approval, follow existing architecture and component conventions, use current tokens, apply TDD where behavior changes, and avoid unrelated refactors.
10. **Verify the real UI.** Start the development server and test the feature in a browser. Check the golden path, edge states, responsiveness, accessibility, console errors, and regressions. Compare against the approved prototype and source baseline before reporting completion.

## Failure Handling

| Situation | Required response |
|---|---|
| Figma returns 403 or anti-scraping failure | Switch to an authorized connector or local exports; do not repeatedly retry WebFetch. |
| Feishu fetch fails | Use `lark-doc` and its authentication guidance before asking for manual copy/export. |
| Preview URL is unavailable | Verify the preview server, then provide a validated standalone HTML fallback if needed. |
| Sources disagree | State the conflict and apply the authority order; ask only when no authoritative source resolves it. |
| Prototype tool limits brand fidelity | Use a standalone HTML prototype that can consume verified tokens instead of accepting generic styling. |

## Red Flags

Stop and correct course if any of these occur:

- Designing before reading available UI and source context
- Treating a public link as proof its content was successfully read
- Checking only MCP when the required capability is a CLI Skill
- Coding immediately after a design request
- Claiming all pages are covered without a screen-by-state check
- Reusing mini-program styling in the PC admin, or vice versa, without evidence
- Reporting UI work complete without browser verification
