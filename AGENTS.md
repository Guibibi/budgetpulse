## Design Context

### Users
Solo individuals managing personal finances are the primary audience, with household/couples budgeting as a secondary mode. Users typically check in a few times a week to review spending, assign categories, and monitor their Pulse (available spending cash). The context is often relaxed (evenings, weekends), not high-stress or transactional. The job to be done: stay effortlessly aware of where money is going without feeling anxious or overwhelmed.

### Brand Personality
**Warm · Calm · Delightful**

BudgetPulse is a personal companion, not a corporate banking tool. It speaks plainly, celebrates small wins, and never lectures. The tone is like a trusted friend who happens to be great with money — reassuring, never clinical.

### Aesthetic Direction
- **Warm & approachable**: Soft backgrounds, gentle shadows, rounded forms. Avoid harsh edges or cold grays.
- **Coffee-toned accent palette**: Primary accent is a warm brown/caramel family (e.g., `#a07850`, `#c9956a`, `#7c5c3e`) rather than generic "bank blue". Earthy, calm, premium without being pretentious.
- **Dark-first**: Default theme is dark mode. Backgrounds should use warm dark tones (e.g., `#1a1410`, `#221c17`) rather than cool gray (`gray-900`). Light mode is a secondary option.
- **Section accent rails**: Use subtle left-edge accent lines on key panels/sections to improve visual grouping and hierarchy. Keep them thin, warm-toned, and purposeful (not decorative noise).
- **Delightful micro-interactions**: Smooth transitions, subtle hover effects, satisfying progress animations. Small moments of polish that reward attention.
- **Color restraint**: Avoid bright, flashy, neon, or high-saturation treatments. Keep chroma controlled and premium.
- **Anti-references**: NOT clinical/sterile (avoid cold blues + white + sharp corners), NOT gamified/aggressive (avoid red urgency everywhere), NOT spreadsheet-like (avoid dense tables without breathing room).

### Design Principles
1. **Warmth over precision** — Prefer warm tones, rounded shapes, and soft shadows over sharp, clinical aesthetics. Even data displays should feel inviting.
2. **Delight in the details** — Add small moments of polish: smooth transitions, satisfying animations on the Pulse number, subtle hover states. Never feel like a raw dashboard.
3. **Calm confidence** — Status colors should inform without alarming. Red means "pay attention", not "panic". Typography hierarchy should guide the eye gently.
4. **Dark-native** — Design primarily for dark mode. Warm dark backgrounds (`#1a1410`-range) rather than cold grays. Light mode adapts from dark, not the other way around.
5. **Breathing room** — Generous padding, clear section separation, whitespace as a design element. Never cramped. Data needs space to be readable.
6. **Never flashy** — Keep visuals refined and controlled; avoid overly bright accents, loud gradients, or attention-grabbing effects that feel noisy.
7. **Compact, not crowded** — Favor dense but breathable layouts: tighter vertical rhythm, smaller control heights, and reduced panel padding while preserving readability and calm.

### Density Guidelines
- **Compact by default**: Use tighter spacing tokens and smaller vertical gaps as the baseline for all pages.
- **Panel rhythm**: Prefer panel/card padding in the `0.75rem`-`1rem` range unless content density requires more.
- **Control sizing**: Keep form controls and action rows compact (`xs`/`sm` where appropriate), especially in repeated lists and modal forms.
- **List efficiency**: Reduce row heights, intra-card gaps, and section margins to show more context per screen without introducing visual clutter.
- **Consistency first**: Apply compactness uniformly across dashboard, setup, and modal surfaces so pages feel like one coherent system.
- **Ledger-first density**: Transaction and settings-heavy surfaces should feel like a calm ledger: tight headers, compact filters, and data-first hierarchy.
- **Target row cadence**: Favor desktop table/list rows in the ~`34px`-`40px` visual height range (including padding/borders); mobile rows can be slightly taller.
- **Utility rail discipline**: Keep right-side summary rails narrow and scannable (`~16rem`-`18rem`) with concise labels and tabular numeric emphasis.
- **Action hierarchy at small sizes**: Default repeated actions to `xs`/`sm`; reserve larger buttons for primary create/confirm actions only.
