# Discover what a vehicle price premium buys

**Status:** ready-for-agent

## Problem Statement

Comparing a Genesis G80 with German or American alternatives can take hours of reading separate equipment lists. A shopper needs to discover even unexpected differences, understand the extra cost and know which claims still need verification. A fit score alone cannot answer these questions.

## Solution

Open directly on verified differences in a dedicated comparison page. List gains and losses, show evidence on demand and let shoppers decide what matters. Add optional decision support, equipped pricing and saved comparisons incrementally.

## User Stories

1. As a shopper, I want to compare two through five configurations from search or my shortlist, so that I can examine my finalists together.
2. As a shopper, I want to reopen an older comparison link and return to my search, so that my research survives navigation.
3. As a shopper, I want to see the differences across the group immediately, so that I can discover features I never knew to ask about.
4. As a shopper, I want to compare trims and model years independently, so that I can judge an upgrade.
5. As a shopper, I want to switch pairs on a phone without losing the group, so that I can read every comparison.
6. As a shopper, I want to keep vehicle headings visible, so that I can identify each column while scrolling.
7. As a shopper, I want to choose a reference, so that I can see a list of gains and losses from switching.
8. As a shopper, I want to search by common or manufacturer equipment names, so that I can locate a particular feature quickly.
9. As a shopper, I want to browse equipment by category, so that I can explore unfamiliar features.
10. As a shopper, I want to reveal shared equipment and full specifications, so that I can confirm important similarities.
11. As a shopper, I want to distinguish standard, individual options, package-only, unavailable and unverified equipment, so that I understand what is included.
12. As a shopper, I want to inspect the Canadian source, date, wording and qualifications, so that I can verify claims about my exact configuration.
13. As a shopper, I want to see uncertainty separately from confirmed differences, so that I can tell what still needs research.
14. As a shopper, I want to recognize rating-only records, so that I won't mistake fuel ratings for verified retail equipment.
15. As a shopper, I want to see current energy estimates and comparable price gaps, so that I can weigh upfront and ongoing expenses.
16. As a shopper, I want to mark priorities inline without onboarding, so that I can refine my decision as I learn.
17. As a shopper, I want to accept several powertrains while requiring three rows, so that I can express alternatives without losing mandatory criteria.
18. As a shopper, I want to distinguish a soft Avoid from a mandatory exclusion, so that I control which compromises are acceptable.
19. As a shopper, I want to see the cost of options needed for a must-have, so that I can judge the actual budget impact.
20. As a shopper, I want to enter a private personal price and optionally specify a province, so that I can compare real offers while retaining published amounts.
21. As a shopper, I want to understand which fees prices include, so that I can recognize incomparable totals.
22. As a shopper, I want to identify a stretch option and its incremental cost, so that I can decide whether it buys a more important benefit.
23. As a shopper, I want to distinguish a failed requirement from missing verification, so that I know what to check.
24. As a shopper, I want to see when no configuration qualifies and what could change that, so that I retain control of my must-haves.
25. As a shopper, I want to receive an explained recommendation only after expressing priorities, so that I can trace it to my choices.
26. As a shopper, I want to see close calls and a question that could resolve them, so that I can weigh competing benefits.
27. As a shopper, I want to keep fit scores and test-drive impressions secondary, so that I can separate evidence from personal experience.
28. As a shopper, I want to rule out or reconsider a vehicle, so that I control eligibility without losing comparison context.
29. As a shopper, I want to discover relevant outside alternatives, so that I can consider them without losing my selection.
30. As a shopper, I want to find the cheapest verified equipment combination across trims, so that I can avoid paying twice for the same package.
31. As a shopper, I want to preview dependencies, incompatibilities and lost features, so that I understand the consequences before changing anything.
32. As a shopper, I want to try configuration changes and undo them, so that I can explore alternatives safely.
33. As a shopper, I want to save multiple comparisons only when I choose, so that I can revisit decisions without an account.
34. As a shopper, I want to see material catalog changes and unavailable selections, so that I can reassess a saved decision.
35. As a shopper, I want to share configurations without private data and export a fuller backup, so that I can collaborate or move devices.
36. As a shopper, I want to compare historical specifications, so that I can research used cars without searching listings here.
37. As a shopper, I want to estimate energy costs over my ownership period, so that I can understand expenses and exclusions.

## Implementation Decisions

- Phase 1. Keep the static shopping application and validated catalog boundary. Use one five-configuration limit across selection, shortlist and link restoration. Preserve legacy links, search context, energy assumptions and existing functionality. Keep group context on mobile with a two-vehicle focus.
- Start with the 2027 Genesis G80, BMW 530i xDrive and Mercedes-Benz E 350 4MATIC. Expand to Audi A6 and Cadillac CT5 as evidence permits. Retain wider catalog access.
- Attach authoritative Canadian evidence to exact years, trims, powertrains and packages through validated imports or manual research. Normalize equivalent capabilities, preserve original wording and distinguish similar equipment. Verify row count independently of seat count.
- Require affirmative evidence of absence for exclusivity. Preserve relevant gaps, group wholly unverified features separately and flag conflicting sources. Keep retail and government rating identities distinct.
- Phase 2. Offer Must have, Nice to have, Doesn't matter and Avoid. Combine alternatives within one requirement and require all mandatory conditions across requirements. Only deliberate selections confirm intent. Avoid is soft unless made mandatory.
- Use deterministic rules. Require verified satisfaction of every must-have for primary recommendations. Keep unknowns, misses and stretch options distinct. Suggest minimal compromises without changing requirements. Exclude ruled-out vehicles until reconsidered. Never rank by journal ratings or force a winner on a small fit-score lead.
- Retain official CAD figures alongside private personal prices. Only compare equivalent charges in the same market. Prefer comparable pre-tax prices with optional provincial context. Require necessary options to be included and priced for budget claims.
- Phase 3. Find the least expensive verified compatible configuration. Count shared packages once and preview consequences. In-place experimentation with undo is desirable subject to cost.
- Phase 4. Offer opt-in local saving and private backups. Exclude notes, assessments and personal prices from shared links. Expand historical coverage and show cumulative energy estimates with explicit assumptions and exclusions.

## Testing Decisions

- Exercise public behaviour with existing desktop and mobile Playwright journeys for comparison, shortlist, browser navigation, sharing, accessibility and keyboard focus. Assert shopper-visible results, never component structure.
- Extend existing public catalog validation and importer examples for evidence scope, conflicts, incompatible packages and model-year boundaries. Verify missing evidence never becomes absence.
- Extend existing domain tests for comparable costs, eligibility and deterministic outcomes. A $58,000 configuration requiring a $4,000 package stretches a flexible $60,000 limit by $2,000 and fails a mandatory one. Two rows plus a second unverified candidate yield no confirmed three-row match.
- Separately test with shoppers on the three sedans. Find one feature in seconds, identify significant differences in 30 seconds and explain comparable premiums, gains and losses in one minute without setup.

## Out of Scope

Dealer inventory, market valuation, local dealer averages, individual used listings, mileage, condition, vehicle history, Garage changes, accounts, runtime AI services and a separate family segment. No inferred safety, reliability or complete ownership cost from partial evidence.

## Further Notes

Preserve each independently usable delivery milestone. Coverage gaps must stay visible. A shopper decides whether additional equipment is worthwhile. The first release prioritizes evidence and discovery over advanced financial modelling.
