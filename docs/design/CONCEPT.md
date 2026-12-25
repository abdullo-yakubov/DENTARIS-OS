# Product concept: Tabassum

Status: working brand, chosen 2026-12-24. Only the display name changes; .NET namespaces, environment variables, storage keys and database names stay `Tabassum`.
No trademark, domain or company-register check has been done. Do that before any public use.

## Name
**Tabassum** (Cyrillic: НОБА). Four letters, two open syllables, read the same in Russian, Tajik and English.
- Tajik/Persian *ноб / ناب*: pure, unalloyed, choice. The name itself says "the best, without impurities".
- Arabic *nāb* (plural *anyāb*): canine tooth. The dentist's own word is inside it.
- Association, not an etymology claim: *навбат* (turn, appointment), the thing the product organises.
Tagline (ru): «Чистый порядок в клинике». (en) "Clinic, in pure order." (tg, needs a native check) «Тартиби ноб дар клиника».

## Promise
The product answers three questions without a report: what is happening now, what needs me, what is next.

## Colour
Blue and green sit among low-arousal positive associations; strong effects depend on context. So: calm sea-teal and quiet blue, few saturated areas, amber and red only for something that needs action. We do not claim that the palette reduces anxiety.

## Simplicity rules
1. One primary action per screen. 2. The next status is one click. 3. Every number can be explained (hover or caption says how it was computed). 4. Never a guess shown as a fact: no "health percent", no "no-show probability". 5. Empty states say what to do.

## Working-day algorithm (server side, deterministic)
- Capacity = working hours x active dentists. Utilisation % = booked minutes of non-cancelled, non-no-show visits, clipped to working hours, overlaps merged / capacity.
- Waiting = Arrived -> InProgress. While waiting: now - arrivedAt.
- Free slots: gaps inside working hours that fit the duration. Score prefers slots that touch another visit (fewer unusable holes), then the earlier one.
- Filling a freed slot: waitlist entries whose dentist and dates match, ranked by exact dentist, by date-window urgency, by time in the queue. Accepted treatment-plan items with no future visit come after them, and only for users with clinical access.
- Every score returns its reasons as codes; the UI translates them.
- Stock: average daily use over 90 days -> days left -> suggested order quantity. With too little history the answer is "not enough data".
