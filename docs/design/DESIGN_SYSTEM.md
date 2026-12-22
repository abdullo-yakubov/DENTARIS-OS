# Design system

Concept: Deep Navy, Clinical Teal, Medical Blue, Ice White. Tokens live in `frontend/src/index.css` (Tailwind 4 theme); primitives in `frontend/src/components/ui/`; layout in `components/layout/` (AppShell, CommandPalette). Themes: light/dark/system (`lib/theme.tsx`). Languages: ru/en/tg (`src/i18n`).

Rules: Radix for accessible primitives; never rely on color alone for medical state (add icon/label/pattern); respect `prefers-reduced-motion`; every data view has loading, empty and error states; target WCAG 2.2 AA (audit pending — NOT RUN).
