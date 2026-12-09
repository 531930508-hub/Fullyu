---
name: fullyu-ui-prototyping
description: Use when designing or revising Full愈 mini-program or admin UI/UX prototypes from existing references before coding.
---

# Full愈 UI Prototyping

## Overview

Create evidence-based, interactive Full愈 prototypes before implementation. Preserve the target product's current design language, validate real interactions, and obtain explicit user approval before coding or export.

**REQUIRED SUB-SKILL:** Use `design-source-ingestion` to establish the design baseline.

**REQUIRED SUB-SKILL:** Use `superpowers:brainstorming` before creating or changing interaction behavior.

## Source Priority

Resolve design evidence in this order:

1. User-designated current brand or design-token source
2. Target application's current tokens, theme files, components, and layout
3. Verified design files and screenshots for the same product surface
4. Historical summaries or remembered values

Do not force one palette across the mini-program, admin, and website when their verified current systems differ. Treat colors, dimensions, and typography inferred from screenshots as approximate unless confirmed by tokens, code, or inspectable design properties.

When sources conflict, report the conflict and ask which source governs. Do not silently choose an older value.

## Workflow

### 1. Establish the baseline

- Identify the requirement source, target surface, relevant existing code, UI reference directory, and expected deliverable.
- For Feishu/Lark documents, invoke `lark-doc` before attempting generic web access.
- If Figma returns 403 or a login wall, stop retrying; use an authorized connector or ask for page/frame batch exports.
- Inventory local UI files, group them by flow and state, then read the relevant files in batches.
- Track separately what was listed, actually read, and not yet read. Never claim all files were reviewed from a directory listing alone.
- Cover primary pages plus dialogs, sheets, empty states, success, failure, and other relevant variants.

Deliver a short baseline containing facts, measured approximations, inferences, conflicts, and missing evidence. Continue only after the user confirms it.

### 2. Clarify the interaction

Ask one or two consequential questions at a time. Confirm scope, actors, permissions, lifecycle, exceptional states, and the decision the prototype must validate.

Inspect the current application before proposing placement or component patterns. Prefer a recommendation with its main tradeoff over an unstructured list of options.

### 3. Choose the prototype route

#### Mini-program

When GenUI is available:

1. Discover the current tool schema.
2. Call `load_guidelines` once before the first `show_widget`, selecting the relevant mockup, form, or interactive modules.
3. Follow the current widget constraints exactly, including fragment structure, CSS-variable requirements, and permitted visual effects.
4. Build a phone frame suited to the verified target dimensions rather than assuming a fixed viewport.
5. Implement meaningful navigation, selection, form, sheet, modal, and feedback states.
6. Use stable IDs, classes, or `data-*` selectors; do not depend on event attributes that the runtime strips.

If brand effects conflict with GenUI constraints, obey the loaded guidelines or switch to a standalone HTML prototype. Do not silently violate tool requirements.

#### Admin or desktop web

- Inspect the existing page shell, component library, density, layout, and responsive behavior first.
- Use the brainstorming visual companion when available.
- Start it with the project directory so artifacts persist; save each iteration under a new semantic filename.
- Use a complete HTML document when full layout control is required.
- Read browser interaction events alongside the user's written feedback.

If the preferred visual tool is unavailable, create a self-contained HTML prototype and verify it in a browser.

### 4. Iterate without overclaiming

- Start with the smallest end-to-end flow that can answer the design question.
- Label page counts from the actual rendered artifact list.
- Create V2/V3 as new artifacts when feedback changes behavior; do not silently overwrite prior versions.
- Keep user-requested audit data visible when relevant, such as creator, creation time, completer, and completion time.
- Do not enter production coding until the user explicitly approves the prototype.

### 5. Verify every claimed interaction

Before presenting a prototype, exercise every control you describe:

- navigation and back actions
- tabs, selections, switches, and forms
- add, edit, confirm, cancel, and destructive confirmations
- minimize/expand, drawers, sheets, and modals
- empty, success, failure, validation, and overflow states
- responsive behavior and keyboard/focus behavior where applicable

A rendered button is not proof that the interaction works. If a control is intentionally illustrative, label it as non-functional.

Check browser console errors and inspect the final artifact against the confirmed baseline. Report any unresolved gap instead of claiming completion.

### 6. Export only after approval

Export only when the user explicitly asks for a local file or approves the design for handoff.

- Produce a self-contained HTML file with no hidden dependency on a temporary preview server.
- Preserve the approved revision; do not export an older screen accidentally.
- Verify the file exists, opens in a browser, and passes the same interaction checklist.
- Return the exact local path.

## Completion Gate

Do not call the prototype complete unless all are true:

- Requirements and relevant design sources were actually read.
- Facts, approximations, and inferences are distinguished.
- Current authoritative tokens win over historical values.
- The prototype matches the target product surface, not a generic design system.
- Every claimed interaction was exercised successfully.
- Page and state counts match the actual artifacts.
- The user approved the design before coding or export.

## Common Mistakes

| Mistake | Correction |
|---|---|
| Repeating failed authenticated web fetches | Switch to the installed domain-specific Skill or exported files |
| Checking only MCP and declaring a CLI Skill absent | Inspect both MCP tools and installed Skills |
| Hardcoding remembered Full愈 colors | Re-read the current authoritative token source |
| Applying mini-program styling to the admin | Verify the target application's own theme and components |
| Showing controls without behavior | Test each control or mark it illustrative |
| Saying “7 pages” while listing 9 | Derive counts from the artifact list |
| Exporting before confirmation | Keep preview iterations temporary until explicitly approved |
| Expanding into implementation or unrelated packaging | Stay within prototype design and handoff scope |