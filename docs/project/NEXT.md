# NEXT

Updated: 2026-12-25.

## First: what EV-036 left open
0. Through the UI on a separate database: post and reverse a payroll run, merge and undo, sterilization recall, booking slot hold. Scan the MFA QR code with a real phone; listen to the sound; try dictation. Rehearse migration `Down` on a copy.

## Needs a person
1. Dentist review: education stages and texts (`frontend/src/features/education/`, `frontend/src/i18n/modules/education.ts`), 3D numbers (`docs/research/SOURCES.md`), starter document texts.
2. Lawyer review of the starter consents; remove the draft line only after that.
3. Native Tajik review, including the audit log names.
4. Owner decision: commit the current work; trademark check for "Tabassum".

## Known gaps in the new features
5. Payroll: changing the basis from work to payments can count the same work twice, so the run shows a warning; a hard block needs invoice lines linked to plan works. No taxes.
6. Messages are prepared and sent by staff; there is no provider integration.
7. Documents: reception cannot issue or see documents that contain treatment-plan fields (stricter option chosen).
8. Small UI: the issue button wraps in inventory at 1440 px; the "all languages" template list mixes languages; small dark gaps at the gum on education stages 4–5.

## Verification still open
9. Make Playwright independent of spec order; add flows for booking, documents, payroll, records, reversal/void.
10. Browser checks not run: `/facilities`, Z-report print, `/learn` in English, the `/learn` link on the booking page, education without WebGL and with reduced motion, sound by ear, other browsers.

## Later
12. AnalyticsService tests, message provider, finish competitive research, distribution, audit.
