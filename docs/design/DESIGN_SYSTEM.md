# Design system

Concept: Deep Navy, Clinical Teal, Medical Blue, Ice White. Tokens live in `frontend/src/index.css` (Tailwind 4 theme); primitives in `frontend/src/components/ui/`; layout in `components/layout/` (AppShell, CommandPalette). Themes: light/dark/system (`lib/theme.tsx`). Languages: ru/en/tg (`src/i18n`).

Rules: Radix for accessible primitives; never rely on color alone for medical state (add icon/label/pattern); respect `prefers-reduced-motion`; every data view has loading, empty and error states; target WCAG 2.2 AA (audit pending — NOT RUN).

## 3D tooth viewer
- Always dark, in both themes: the root has the class `dark`, and `index.css` redeclares the `--color-*` tokens for it.
- An addition to the 2D odontogram, which stays the default, accessible view. Entry kinds keep shape + letter + colour.
- Two kinds of numbers, never mixed: counted from the patient's entries (chart) and measured on the average model (tooth, marked UNVALIDATED). Never show a "health percentage".
- With reduced motion there is no film, pulse or flight; every state is reachable at once.

## Patient education and sound
- The scene illustrates a process and is not a diagnosis: the page says so, and stages also differ by number and title, never by colour alone.
- Sound never starts before a user action. Lesson sound is on by default, viewer sound off; both choices are remembered. Narration always has visible text.
- Printed documents from an unapproved template carry a draft mark.
