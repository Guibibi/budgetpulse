## Product Direction

BudgetPulse is an **intelligence layer** on top of [Lunch Money](https://lunchmoney.dev). It does NOT manage transactions, categories, accounts, or bank sync — Lunch Money handles all of that via its V2 API. BudgetPulse focuses exclusively on features LM can't do: Pulse, Impulse Check, Debt Simulation, and Savings Buckets.

### What BudgetPulse Does
- **Pulse** — single "available to spend" number computed from LM account data
- **Impulse Check** — "can I afford this?" with real-time impact on Pulse and savings goals
- **Debt Simulator** — avalanche vs snowball payoff comparison with timelines
- **Savings Buckets** — goal-based savings with ETAs and contribution tracking

### What Lunch Money Handles (not our concern)
- Bank connections (Plaid)
- Transaction management (CRUD, categorization, splits, tags)
- Categories and budgets
- Recurring item detection
- Account management

### Architecture
```
Banks → Plaid → Lunch Money (source of truth)
                      ↓ LM V2 API (cached)
               BudgetPulse SQLite (cache + local-only data)
                      ↓ compute
               Pulse / Debt / Impulse / Savings
                      ↓
                   Vue UI (5 pages)
```

### Tech Stack
- **Frontend**: Nuxt 4, Vue 3, TypeScript, Nuxt UI v3
- **Backend**: Nitro server, Drizzle ORM + SQLite
- **Data Source**: Lunch Money V2 API (`https://api.lunchmoney.dev/v2`)
- **Auth**: nuxt-auth-utils, `requireUserSession(event)`

### Pages
| Page | Purpose |
|---|---|
| `index.vue` | Pulse + Impulse Check + debt/savings snapshots |
| `debt.vue` | Debt overview + simulator (avalanche/snowball) |
| `savings.vue` | Savings buckets + contributions |
| `settings.vue` | LM API key connection + credit card APR config |
| `login.vue` | Auth |

### Key Server Files
| File | Purpose |
|---|---|
| `server/utils/lunchmoney.ts` | Typed LM V2 API client |
| `server/utils/lm-cache.ts` | Cache refresh engine (TTL-based) |
| `server/utils/pulse.ts` | Pulse calculation from LM cached data |
| `server/utils/debt-simulator.ts` | Payoff simulation (pure computation) |
| `server/utils/crypto.ts` | AES-256-GCM for LM API key storage |

### Database (8 tables)
- `users` — local auth
- `lm_connections` — encrypted LM API key per user
- `lm_accounts_cache` — mirror of LM accounts (balances, types)
- `lm_account_extras` — BudgetPulse-only metadata (APR, peak balance)
- `lm_recurring_cache` — mirror of LM recurring items
- `lm_categories_cache` — mirror of LM categories
- `savings_buckets` — savings goals (local only)
- `savings_transactions` — deposits/withdrawals (local only)

### Server Import Paths
**NEVER use `~/` in `server/` files.** In Nuxt 4, `~` resolves to `app/`, so `~/server/...` becomes `app/server/...` which does not exist. Always use relative imports in server files.

---

## Design Context

### Users
Solo individuals managing personal finances. Users check in a few times a week to monitor their Pulse (available spending cash) and run impulse checks before purchases. The context is relaxed (evenings, weekends), not high-stress. The job to be done: stay effortlessly aware of where money is going without feeling anxious or overwhelmed.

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
