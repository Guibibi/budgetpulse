# BudgetPulse — Implementation Plan

Last updated: 2026-03-10

---

## Completed Phases

- **Phase 1**: Complete — auth, accounts, transactions, categories, pulse number dashboard
- **Phase 2**: Complete — SimpleFIN bank sync, encryption, connection management, account mapping, sync engine, auto-categorization, cron job, settings UI, transaction indicators
- **Phase 3**: Complete — budget categories, monthly budget view, smart suggestions, budget setup flow, trend chart, dashboard integration, pulse budget status
- **Phase 4**: Complete — credit card debt command center, payoff simulator, strategy comparison, interest ticker, milestone tracking, dashboard debt snapshot
- **Phase 5**: Complete — savings buckets, allocation flow, progress tracking, milestone celebrations, dashboard integration
- **Phase 6**: Complete — subscription tracker, auto-detection, dashboard, annual cost view, zombie detection
- **Phase 7**: Complete — household/partner budgeting, invite flow, shared accounts, expense split rules, combined Pulse, household dashboard

## Remaining MVP Roadmap

### Phase 9
- Monthly debrief, polish pass, and Docker finalization

### Phase 10 (final)
- LLM-powered transaction categorization — see `docs/phase-llm-categorization.md`

---

# Phase 8 — Impulse Check & Recurring Detection Polish

Last updated: 2026-03-10

**Goal:** Give the user a quick "should I buy this?" reality check grounded in their actual financial picture, and clean up the recurring transaction detection experience so patterns feel reliable and manageable.

The impulse check is not a lecture. It's a calm, warm response — like a financially savvy friend who knows your situation and gives you the honest picture without judgment.

---

## Prior Phase Status

- **Phase 1**: Complete — auth, accounts, transactions, categories, pulse number dashboard
- **Phase 2**: Complete — SimpleFIN bank sync, encryption, connection management, account mapping, sync engine, auto-categorization, cron job, settings UI, transaction indicators
- **Phase 3**: Complete — budget categories, monthly budget view, smart suggestions, budget setup flow, trend chart, dashboard integration, pulse budget status
- **Phase 4**: Complete — credit card debt command center, payoff simulator, strategy comparison, interest ticker, milestone tracking, dashboard debt snapshot
- **Phase 5**: Complete — savings buckets, allocation flow, progress tracking, milestone celebrations, dashboard integration
- **Phase 6**: Complete — subscription tracker, auto-detection, dashboard, annual cost view, zombie detection
- **Phase 7**: Complete — household/partner budgeting, invite flow, shared accounts, expense split rules, combined Pulse, household dashboard

---

## What Already Exists (Build-On Points)

### Pulse Calculation (`server/api/pulse.get.ts` — 185 lines)

The Pulse is calculated as a single endpoint handler — **not yet extracted** into a shared util. Phase 8 must extract this logic.

**Current formula:**
```
Pulse = checkingBalance - upcomingBills - minDebtPayments - savingsContributions - pendingTransactions
```

**Data components fetched:**
1. Checking balance (cents) — all accessible accounts (personal + shared household, non-private)
2. Upcoming bills (next 14 days) — sums `recurringExpenses` where `nextDue` in range
3. Min debt payments — credit cards with balance > 0; min = max(2% of balance, $10)
4. Savings contributions — active `savingsBuckets` monthly amounts
5. Pending transactions — negative amounts flagged `isPending`
6. Budget status — this month's spending vs. all category budgets (separate `budgetStatus` object)

**Returns:** `{ pulse, isHousehold, breakdown: { ... }, budgetStatus: { ... } }`

### Recurring Detection (`server/api/subscriptions/detect.post.ts`)

Detection algorithm scans 430 days of negative transactions:
1. Groups by `normalizedMerchantName::accountId`
2. Checks amount consistency (60%+ within ±10% of average)
3. Checks interval regularity (60%+ match weekly/monthly/yearly windows)
4. Scores confidence by frequency + sample count
5. Excludes already-tracked subscriptions

**Key utilities in `server/utils/subscriptions.ts` (311 lines):**
- `normalizeMerchantName(value)` — strips noise (REF, PURCHASE, CARD, POS, etc.)
- `namesLikelyMatch(left, right)` — case-insensitive normalized comparison
- `isStale(lastSeen, frequency)` — true if elapsed > 2× billing cycle
- `serializeSubscription(sub)` — DB row → API response (cents→dollars)
- `calculateAnnualCost(amountCents, frequency)` — multiplier by frequency
- `reconcileStaleSubscriptionStatuses(db, userId)` — batch status updates
- `checkForZombieCharges(db, userId, newTransactions)` — cancelled sub charge detection
- `updateSubscriptionLastSeen(db, userId, newTransactions)` — match + auto-resurrect

### Subscription API Endpoints

| Endpoint | File | Purpose |
|---|---|---|
| `GET /api/subscriptions` | `index.get.ts` | List all with status filter, reconcile stale |
| `POST /api/subscriptions` | `index.post.ts` | Create manual subscription |
| `POST /api/subscriptions/confirm` | `confirm.post.ts` | Confirm auto-detected suggestion |
| `POST /api/subscriptions/detect` | `detect.post.ts` | Scan for recurring patterns |
| `GET /api/subscriptions/summary` | `summary.get.ts` | Dashboard snapshot: counts + top 5 |
| `PUT /api/subscriptions/[id]` | `[id].put.ts` | Update subscription |
| `DELETE /api/subscriptions/[id]` | `[id].delete.ts` | Delete subscription |

### Schema (Relevant Tables)

**`subscriptions`:** `id, userId, householdId, name, amount (cents/cycle), frequency (monthly|yearly|weekly), annualCost (cents/year), categoryId, accountId, nextBilling, lastSeen, status (active|cancelled|flagged|stale), autoDetected, notes, createdAt`

**`recurringExpenses`:** `id, accountId, categoryId, amount (cents), description, frequency (monthly|biweekly|weekly|yearly), nextDue, autoDetected`

**`savingsBuckets`:** `id, userId, householdId, name, targetAmount, currentAmount, monthlyContribution, targetDate, ...`

**`users`:** `id, name, email, passwordHash, householdId, role, createdAt` — **no `dismissedPatterns` column yet**

**`categories`:** `id, userId, householdId, parentId, name, icon, color, budgetAmount (cents/month), isEssential`

### What's Missing

- No extracted Pulse util — logic lives entirely in `pulse.get.ts` handler
- No impulse check endpoint or UI
- No `dismissedPatterns` column on `users` table (or `dismissed_patterns` table)
- No `GET /api/subscriptions/unconfirmed` endpoint
- No `POST /api/subscriptions/dismiss-pattern` endpoint
- No `unconfirmedCount` in subscription summary response
- No unconfirmed patterns panel on subscriptions page
- No "Mark as recurring" action on transactions page
- No dashboard nudge for unconfirmed recurring patterns
- No `app/composables/useImpulse.ts`
- No `app/components/ImpulseCheck.vue`

---

## 8.1 Database Migration — Dismissed Patterns

**New table:** `dismissed_patterns`

A small table is preferred over a JSON blob on `users` for queryability and clean separation.

```typescript
// server/database/schema.ts — add after subscriptions table
export const dismissedPatterns = sqliteTable('dismissed_patterns', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  merchantName: text('merchant_name').notNull(),   // normalized merchant name
  createdAt: text('created_at').notNull(),
})

export type DismissedPattern = typeof dismissedPatterns.$inferSelect
```

**Unique constraint:** `(userId, merchantName)` — a user can only dismiss a merchant once.

**Checklist:**
- [ ] Add `dismissedPatterns` table to `server/database/schema.ts`
- [ ] Export `DismissedPattern` type
- [ ] Run `npx drizzle-kit generate` to create migration
- [ ] Verify migration auto-runs on startup

---

## 8.2 Extract Pulse Calculation Utility

**File:** `server/utils/pulse.ts`

The Pulse logic in `server/api/pulse.get.ts` must be extracted into a reusable utility so both the existing `pulse.get.ts` endpoint and the new `impulse/check.post.ts` can call it without duplication.

**Exports:**

```typescript
interface PulseBreakdown {
  checkingBalance: number        // cents
  sharedCheckingBalance: number  // cents (household shared accounts)
  upcomingBills: number          // cents (next 14 days)
  minDebtPayments: number        // cents
  savingsContributions: number   // cents
  pendingTransactions: number    // cents
}

interface BudgetCategoryStatus {
  categoryId: string
  categoryName: string
  budgetAmount: number    // cents
  spent: number           // cents
  remaining: number       // cents
  percentUsed: number     // 0-100
}

interface PulseResult {
  pulse: number                          // cents
  isHousehold: boolean
  breakdown: PulseBreakdown
  budgetStatus: {
    totalBudgeted: number               // cents
    totalSpent: number                  // cents
    percentUsed: number                 // 0-100
    categories: BudgetCategoryStatus[]
  }
}

// Core calculation — used by both pulse.get.ts and impulse/check.post.ts
async function calculatePulse(db, userId: string, householdId: string | null): Promise<PulseResult>
```

**Implementation notes:**
- Move the entire body of `pulse.get.ts`'s handler into `calculatePulse()`
- `pulse.get.ts` becomes a thin wrapper: auth check → call `calculatePulse()` → serialize response (cents→dollars)
- The impulse check endpoint will call `calculatePulse()` directly and work in cents internally

**Checklist:**
- [ ] Create `server/utils/pulse.ts`
- [ ] Extract checking balance query (personal + shared household accounts)
- [ ] Extract upcoming bills query (recurringExpenses, next 14 days)
- [ ] Extract min debt payments calculation
- [ ] Extract savings contributions query
- [ ] Extract pending transactions query
- [ ] Extract budget status calculation (per-category spend vs. budget)
- [ ] Export `calculatePulse()`, `PulseResult`, `PulseBreakdown`, `BudgetCategoryStatus`
- [ ] Refactor `server/api/pulse.get.ts` to call `calculatePulse()` (import via `../utils/pulse`)
- [ ] Verify existing Pulse endpoint returns identical data after refactor

---

## 8.3 Impulse Check — Server API

### `POST /api/impulse/check` — Check a potential purchase

**File:** `server/api/impulse/check.post.ts`

Receives a hypothetical purchase and returns a personalized financial reality check using live data from the user's accounts, budgets, savings goals, and Pulse.

**Request body:**
```typescript
{
  amount: number          // dollars
  description?: string    // e.g. "new headphones" — optional, for context
  categoryId?: string     // optional, to check against a specific budget
}
```

**Implementation:**
1. Auth via `requireUserSession(event)`
2. Validate `amount` is a positive number
3. Fetch `dbUser` from users table (need `householdId`)
4. Call `calculatePulse(db, userId, householdId)` from extracted util
5. Convert input `amount` to cents: `amountCents = Math.round(amount * 100)`
6. If `categoryId` provided:
   - Find matching category in `pulseResult.budgetStatus.categories`
   - Calculate `budgetRemainingAfter = category.remaining - amountCents`
   - Calculate `budgetUsedPercentAfter`
7. Fetch this month's total discretionary spending:
   - Sum negative transactions this month where category `isEssential = false`
   - Exclude transactions on recurring/bill categories
8. Fetch the closest savings goal by ETA:
   - Query `savingsBuckets` where `targetDate IS NOT NULL` and `currentAmount < targetAmount`
   - Sort by `targetDate` ascending, take first
   - Calculate days delayed: `amountCents / monthlyContribution * 30` (rough estimate)
9. Calculate verdict (see thresholds below)
10. Generate plain-language message
11. Return response (convert cents → dollars at boundary)

**Response:**
```typescript
{
  verdict: 'go_for_it' | 'think_twice' | 'tight' | 'not_now'
  amount: number                      // dollars (echo back)
  pulseNow: number                    // dollars
  pulseAfter: number                  // dollars
  message: string                     // warm, plain-language summary (1–2 sentences)
  details: {
    budgetCategoryName: string | null
    budgetRemaining: number | null    // dollars remaining in category AFTER purchase
    budgetUsedPercent: number | null  // 0-100, AFTER purchase
    savingsGoalName: string | null
    savingsGoalDaysDelayed: number | null
    monthlyDiscretionarySpent: number // dollars, this month so far
  }
}
```

**Verdict thresholds (evaluated in order, first match wins):**

| Verdict | Condition |
|---|---|
| `not_now` | `pulseAfter <= 0` or `pulseNow <= 0` (already negative) |
| `tight` | `pulseAfter > 0` but `pulseAfter < pulseNow * 0.3` |
| `think_twice` | `pulseAfter < pulseNow * 0.6` OR budget category would exceed 100% |
| `go_for_it` | All other cases (healthy room remaining) |

**Message generation:**

```typescript
function buildMessage(verdict: string, pulseAfter: number, budgetExceeded: boolean): string {
  const p = formatDollars(pulseAfter)
  switch (verdict) {
    case 'go_for_it':
      return `You've got room for this. Your Pulse stays healthy at ${p} after.`
    case 'think_twice':
      return budgetExceeded
        ? `This would push your budget over. Your Pulse lands at ${p} — doable, but keep an eye on that category.`
        : `You can swing it, but it'll leave your Pulse at ${p} — a bit thin for the rest of the month.`
    case 'tight':
      return `This month is already stretched. Pulse would drop to ${p}. Maybe wait until next cycle?`
    case 'not_now':
      return pulseAfter <= 0
        ? `This would put your Pulse in the red. Better to wait for a fresh cycle.`
        : `Your Pulse is already at its limit. This one's better left for later.`
  }
}
```

**Import paths** (from `server/api/impulse/check.post.ts`):
- `../../utils/pulse` → `calculatePulse`
- `../../utils/db` → `useDB`
- `../../database/schema` → `users, categories, savingsBuckets, transactions`

**Checklist:**
- [ ] Create `server/api/impulse/check.post.ts`
- [ ] Validate `amount` > 0
- [ ] Call `calculatePulse()` for current Pulse
- [ ] Look up budget category spend if `categoryId` provided (from pulse result's `budgetStatus.categories`)
- [ ] Query this month's discretionary spending (non-essential categories)
- [ ] Query nearest savings goal by `targetDate`
- [ ] Calculate `savingsGoalDaysDelayed` = `amountCents / monthlyContribution * 30`
- [ ] Evaluate verdict thresholds in order
- [ ] Generate plain-language message with `buildMessage()`
- [ ] Return full response shape with cents→dollars conversion

---

## 8.4 Impulse Check — UI Widget

The impulse check is accessed from a persistent button in the dashboard or nav — always one tap away. It opens a compact modal/sheet.

### Entry Points

1. **Pulse card button** — a soft caramel pill on the dashboard Pulse card: `[ ✦ Impulse Check ]`
2. **Sidebar nav** — bottom of sidebar, subtle link (desktop only)
3. **Mobile** — accessible from the "More" sheet in mobile bottom bar

### `useImpulse()` Composable

**File:** `app/composables/useImpulse.ts`

```typescript
interface ImpulseCheckResult {
  verdict: 'go_for_it' | 'think_twice' | 'tight' | 'not_now'
  amount: number
  pulseNow: number
  pulseAfter: number
  message: string
  details: {
    budgetCategoryName: string | null
    budgetRemaining: number | null
    budgetUsedPercent: number | null
    savingsGoalName: string | null
    savingsGoalDaysDelayed: number | null
    monthlyDiscretionarySpent: number
  }
}

export function useImpulse() {
  const open = ref(false)
  const amount = ref<number | null>(null)
  const description = ref('')
  const categoryId = ref<string | null>(null)
  const result = ref<ImpulseCheckResult | null>(null)
  const checking = ref(false)

  async function check(): Promise<void> {
    if (!amount.value || amount.value <= 0) return
    checking.value = true
    try {
      result.value = await $fetch('/api/impulse/check', {
        method: 'POST',
        body: {
          amount: amount.value,
          description: description.value || undefined,
          categoryId: categoryId.value || undefined,
        },
      })
    } catch (err) {
      useToast().add({ title: 'Could not check impulse', color: 'red' })
    } finally {
      checking.value = false
    }
  }

  function reset() {
    amount.value = null
    description.value = ''
    categoryId.value = null
    result.value = null
  }

  function toggle() {
    open.value = !open.value
    if (!open.value) reset()
  }

  return { open, amount, description, categoryId, result, checking, check, reset, toggle }
}
```

### `ImpulseCheck.vue` Component

**File:** `app/components/ImpulseCheck.vue`

A modal (UModal) with two states: input form → result panel.

**Modal layout:**

```
┌──────────────────────────────────────────────────────┐
│  Impulse Check                                    [×] │
│                                                       │
│  How much does it cost?                               │
│  [$         ]                                         │
│                                                       │
│  What is it?  (optional)                              │
│  [new headphones                    ]                 │
│                                                       │
│  Budget category  (optional)                          │
│  [Clothing & Personal ▾             ]                 │
│                                                       │
│                         [Check It]                    │
├──────────────────────────────────────────────────────┤
│                                                       │
│  ✦ You've got room for this.                          │
│    Your Pulse stays healthy at $420 after.            │
│                                                       │
│  Before:  $620   →   After:  $420                     │
│                                                       │
│  Clothing budget:  $45 remaining after this purchase  │
│  ████████████████░░░░  82% used                       │
│                                                       │
│  Savings goal "New Laptop" pushed back ~3 days        │
│                                                       │
└──────────────────────────────────────────────────────┘
```

**Component details:**
- **Props:** none (uses `useImpulse()` composable internally, or receives it via provide/inject)
- **Amount input:** `UInput` with `type="number"`, dollar prefix, auto-focus on modal open
- **Description input:** `UInput` with placeholder "e.g. new headphones"
- **Category dropdown:** `USelectMenu` populated from `useFetch('/api/categories')`, uses `buildGroupedLeafCategoryItems()` from `app/utils/categories.ts` for grouped display
- **"Check It" button:** `UButton` with loading state bound to `checking`, disabled when `amount` is null/0
- **Result panel:** conditionally rendered when `result` is not null, animated with CSS transition (smooth expand)

**Verdict display:**

| Verdict | Color | Icon | Tone |
|---|---|---|---|
| `go_for_it` | Warm green (`#4ade80` / `emerald`) | ✦ | Encouraging |
| `think_twice` | Amber (`#fbbf24` / `amber`) | ⚠ | Gentle caution |
| `tight` | Orange (`#fb923c` / `orange`) | ◈ | Honest, not alarming |
| `not_now` | Muted red (`#f87171` / `red`) | ✕ | Firm, not shaming |

**Result panel sections (all conditionally rendered):**
1. **Verdict badge + message** — icon + colored text + plain-language message
2. **Pulse before/after** — side-by-side: `Before: $620 → After: $420`
3. **Budget impact** — only when `categoryId` was provided: category name, remaining dollars, progress bar with `budgetUsedPercent`
4. **Savings goal impact** — only when a goal exists: `"New Laptop" pushed back ~3 days`
5. **Discretionary spending** — `$X spent on non-essentials this month`

**Interactions:**
- Amount field auto-focuses on open
- "Check It" → `POST /api/impulse/check` → animate in result section below form
- Changing amount and re-clicking "Check It" replaces previous result
- Close button or click-outside dismisses and resets
- Category dropdown populated from `GET /api/categories`

**Styling notes:**
- Modal background: warm dark (`#1a1410` range)
- Verdict badge uses accent rail pattern (thin left border in verdict color)
- Pulse before/after uses the same metric-chip style as dashboard
- Progress bar matches budget page style

**Checklist:**
- [ ] Create `app/composables/useImpulse.ts`
- [ ] Create `app/components/ImpulseCheck.vue` — modal with form + result panel
- [ ] Amount input (UInput, number, dollar prefix, auto-focus)
- [ ] Optional description text input (UInput)
- [ ] Optional category dropdown (USelectMenu, grouped via `buildGroupedLeafCategoryItems()`)
- [ ] "Check It" button → call `check()` → show result with smooth animation
- [ ] Verdict badge with appropriate color + icon
- [ ] Pulse before/after display (metric-chip style)
- [ ] Budget remaining bar (only when category provided, UProgress)
- [ ] Savings goal impact line (only when a goal exists)
- [ ] Monthly discretionary spending stat
- [ ] Close/reset behavior

---

## 8.5 Impulse Check — Dashboard + Nav Integration

### Dashboard (`app/pages/index.vue`)

Add an impulse check trigger button to the Pulse card section. The Pulse card is the top/centerpiece section of the dashboard.

**Button placement:** Below the Pulse number and breakdown toggle, as a soft caramel pill:

```
┌──────────────────────────────────────────┐
│          Your Pulse                       │
│            $620                           │
│       [Show breakdown]                    │
│                                           │
│       [ ✦ Impulse Check ]                │
└──────────────────────────────────────────┘
```

**Implementation:**
- Import `ImpulseCheck` component
- Add `UButton` with `variant="soft"`, warm caramel color, opens the modal via `useImpulse().toggle()`
- The `ImpulseCheck.vue` modal is rendered once in the page (or in `default.vue` layout for global access)

### Navigation (`app/layouts/default.vue`)

**Desktop sidebar:** Add "Impulse Check" as a subtle link at the bottom of the sidebar, below the finance sub-nav:

```typescript
// In the sidebar/nav section, after existing links
{ label: 'Impulse Check', icon: 'i-heroicons-sparkles', action: () => impulseCheck.toggle() }
```

This is not a route link — it's a button that opens the modal.

**Mobile bottom bar:** Add to the "More" sheet (alongside Subscriptions, Savings, Debt, Household, Settings).

**Implementation notes:**
- The `ImpulseCheck.vue` component should be rendered in `default.vue` layout (once, globally) rather than per-page, so it's accessible from both nav and dashboard
- `useImpulse()` is called in `default.vue` and the `open` ref controls the modal

**Checklist:**
- [ ] Add impulse check button to dashboard Pulse card in `app/pages/index.vue`
- [ ] Render `ImpulseCheck.vue` in `app/layouts/default.vue` (global modal)
- [ ] Add "Impulse Check" action button to desktop sidebar nav
- [ ] Add "Impulse Check" to mobile "More" sheet
- [ ] Wire all entry points to `useImpulse().toggle()`

---

## 8.6 Unconfirmed Recurring Patterns — Server API

### `GET /api/subscriptions/unconfirmed` — Pending detections

**File:** `server/api/subscriptions/unconfirmed.get.ts`

Returns transaction patterns that look recurring but haven't been confirmed as subscriptions. Reuses the detection algorithm from `detect.post.ts` but filters out confirmed subscriptions and dismissed patterns.

**Implementation:**
1. Auth via `requireUserSession(event)`
2. Fetch user's accessible account IDs (personal + shared household)
3. Fetch last 430 days of negative transactions (same as `detect.post.ts`)
4. Group by `normalizedMerchantName::accountId`
5. Apply same detection logic: amount consistency (60%+), interval regularity (60%+)
6. Fetch user's confirmed subscriptions → extract normalized names
7. Fetch user's dismissed patterns from `dismissed_patterns` table
8. Filter out patterns that match a confirmed subscription name (via `namesLikelyMatch()`)
9. Filter out patterns that match a dismissed merchant name
10. Sort remaining by confidence (occurrences × recency)
11. Return patterns

**Note on code reuse:** The detection logic in `detect.post.ts` (lines 42–117) should be extracted into a shared function in `server/utils/subscriptions.ts` so both `detect.post.ts` and `unconfirmed.get.ts` can call it. The extracted function returns all detected patterns; each endpoint applies its own filtering.

**New utility in `server/utils/subscriptions.ts`:**
```typescript
interface DetectedPattern {
  merchantName: string            // normalized
  estimatedAmount: number         // median amount in cents
  estimatedFrequency: 'monthly' | 'weekly' | 'yearly' | 'irregular'
  confidence: number              // 0-1
  occurrences: number
  lastSeen: string                // ISO date
  sampleTransactionIds: string[]
  accountId: string
}

// Extract from detect.post.ts
async function detectRecurringPatterns(
  db, userId: string, accountIds: string[]
): Promise<DetectedPattern[]>
```

**Response:**
```typescript
{
  patterns: Array<{
    merchantName: string
    estimatedAmount: number         // dollars (converted from cents)
    estimatedFrequency: 'monthly' | 'weekly' | 'yearly' | 'irregular'
    occurrences: number
    lastSeen: string                // ISO date
    sampleTransactionIds: string[]
  }>
}
```

**Import paths** (from `server/api/subscriptions/unconfirmed.get.ts`):
- `../../utils/subscriptions` → `detectRecurringPatterns, namesLikelyMatch, normalizeMerchantName`
- `../../utils/db` → `useDB`
- `../../database/schema` → `subscriptions, dismissedPatterns, transactions, accounts`

**Checklist:**
- [ ] Extract detection logic from `detect.post.ts` into `detectRecurringPatterns()` in `server/utils/subscriptions.ts`
- [ ] Refactor `detect.post.ts` to call extracted function
- [ ] Create `server/api/subscriptions/unconfirmed.get.ts`
- [ ] Fetch confirmed subscription names for exclusion
- [ ] Fetch dismissed patterns for exclusion
- [ ] Filter and return unconfirmed patterns sorted by confidence
- [ ] Convert cents → dollars in response

---

### `POST /api/subscriptions/dismiss-pattern` — Dismiss a recurring pattern

**File:** `server/api/subscriptions/dismiss-pattern.post.ts`

Stores a dismissal so the merchant/pattern doesn't resurface in unconfirmed patterns.

**Request body:**
```typescript
{
  merchantName: string   // will be normalized before storage
}
```

**Implementation:**
1. Auth via `requireUserSession(event)`
2. Validate `merchantName` is non-empty
3. Normalize the merchant name via `normalizeMerchantName()`
4. Check if already dismissed (idempotent — don't error on duplicate)
5. Insert into `dismissed_patterns` table
6. Return success

**Response:**
```typescript
{
  dismissed: {
    id: string
    merchantName: string    // normalized
    createdAt: string
  }
}
```

**Import paths** (from `server/api/subscriptions/dismiss-pattern.post.ts`):
- `../../utils/subscriptions` → `normalizeMerchantName`
- `../../utils/db` → `useDB`
- `../../database/schema` → `dismissedPatterns`

**Checklist:**
- [ ] Create `server/api/subscriptions/dismiss-pattern.post.ts`
- [ ] Validate merchantName non-empty
- [ ] Normalize merchant name
- [ ] Upsert into `dismissed_patterns` table (ignore if exists)
- [ ] Return dismissed record

---

### Update `GET /api/subscriptions/summary` — Add unconfirmed count

**File:** `server/api/subscriptions/summary.get.ts`

Add `unconfirmedCount` to the existing summary response so the dashboard can show a nudge.

**Implementation:**
- After existing summary queries, call `detectRecurringPatterns()` with the same filtering as `unconfirmed.get.ts`
- Count the remaining unconfirmed patterns
- Add `unconfirmedCount: number` to response

**Performance note:** The detection scan queries 430 days of transactions. To keep the summary endpoint fast, consider caching the count or doing a lighter query. Options:
1. **Simple approach (recommended for now):** Run the full detection, count results. The 430-day scan is already fast for typical user volumes.
2. **Future optimization:** Cache unconfirmed count in a user-level field, invalidated on new sync or subscription change.

**Updated response (additions only):**
```typescript
{
  // ... existing fields (activeCount, flaggedCount, staleCount, cancelledCount, etc.)
  unconfirmedCount: number   // NEW — number of unconfirmed recurring patterns
}
```

**Checklist:**
- [ ] Update `server/api/subscriptions/summary.get.ts`
- [ ] Call `detectRecurringPatterns()` and apply exclusion filters
- [ ] Add `unconfirmedCount` to response
- [ ] Verify existing summary fields unchanged

---

## 8.7 Unconfirmed Recurring Patterns — UI

### Subscriptions Page Panel (`app/pages/subscriptions.vue`)

Add an "Unconfirmed Recurring Patterns" section to the subscriptions page. Positioned above the main subscriptions list.

**Layout:**
```
┌──────────────────────────────────────────────────────┐
│  Unconfirmed Recurring Patterns                   3  │
│                                                       │
│  ┌─────────────────────────────────────────────────┐  │
│  │ Netflix           $17.99 / month                │  │
│  │ 4 occurrences · Last seen Mar 5                 │  │
│  │              [Add to Subscriptions] [Dismiss]   │  │
│  ├─────────────────────────────────────────────────┤  │
│  │ Spotify           $9.99 / month                 │  │
│  │ 6 occurrences · Last seen Mar 1                 │  │
│  │              [Add to Subscriptions] [Dismiss]   │  │
│  ├─────────────────────────────────────────────────┤  │
│  │ LCBO #0234        $38.00 / irregular            │  │
│  │ 3 occurrences · Last seen Feb 20                │  │
│  │              [Add to Subscriptions] [Dismiss]   │  │
│  └─────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────┘
```

**Interactions:**
- **"Add to Subscriptions"** → Opens existing subscription creation modal, pre-filled:
  - `name` = `merchantName`
  - `amount` = `estimatedAmount` (dollars)
  - `frequency` = `estimatedFrequency` (map `'irregular'` → `'monthly'` as default, user can change)
  - User confirms → creates subscription via `POST /api/subscriptions`
  - On success, pattern disappears from unconfirmed list (refresh data)
- **"Dismiss"** → `POST /api/subscriptions/dismiss-pattern` → pattern disappears immediately (optimistic update)
- **Auto-scroll:** When URL has `?review=recurring`, auto-scroll to this section and briefly highlight it (subtle pulse animation)

**Data fetching:**
- `useFetch('/api/subscriptions/unconfirmed')` — separate from the main subscriptions list
- Section is hidden when `patterns.length === 0`

**Checklist:**
- [ ] Add unconfirmed patterns section to `app/pages/subscriptions.vue`
- [ ] Fetch from `GET /api/subscriptions/unconfirmed`
- [ ] Display each pattern: merchant name, amount, frequency, occurrences, last seen
- [ ] "Add to Subscriptions" → pre-fill subscription form modal
- [ ] "Dismiss" → POST dismiss-pattern → optimistic removal from list
- [ ] Auto-scroll + highlight when `?review=recurring` query param present
- [ ] Hide section when no patterns exist
- [ ] Accent rail styling on section header (warm caramel left border)

---

### "Mark as Recurring" on Transactions Page (`app/pages/transactions.vue`)

Add a context action on transaction rows to manually flag a transaction as a subscription.

**Implementation:**
- Add a "Mark as recurring" option to the transaction row's action menu (likely a dropdown or `...` menu)
- On click, opens the subscription creation modal pre-filled with:
  - `name` = transaction's `description` (or merchant name if available)
  - `amount` = absolute value of transaction amount (dollars)
  - `frequency` = `'monthly'` (default, user can change)
  - `accountId` = transaction's account
- On subscription creation success:
  - Auto-dismiss the merchant from unconfirmed patterns (call `POST /api/subscriptions/dismiss-pattern` with normalized name)
  - Show toast: "Subscription added"

**Note:** This action should only appear on expense transactions (negative amounts), not on income.

**Checklist:**
- [ ] Add "Mark as recurring" action to transaction row dropdown/menu in `app/pages/transactions.vue`
- [ ] Only show on expense transactions (amount < 0)
- [ ] Pre-fill subscription form with transaction data
- [ ] On confirm, create subscription + auto-dismiss pattern
- [ ] Show success toast

---

### Dashboard Recurring Nudge (`app/pages/index.vue`)

If there are unconfirmed recurring patterns, show a subtle nudge on the dashboard.

**Placement:** Below the subscriptions snapshot section (or inline within it).

**Layout:**
```
┌──────────────────────────────────────────────────────┐
│  ◈  3 recurring patterns detected — Review them →    │
└──────────────────────────────────────────────────────┘
```

**Implementation:**
- The subscription summary fetch (`GET /api/subscriptions/summary`) already returns `unconfirmedCount` (added in 8.6)
- Conditionally render the nudge when `unconfirmedCount > 0`
- Clicking links to `/subscriptions?review=recurring`
- Style: subtle, warm-toned banner with accent rail (left border), not alarming

**Checklist:**
- [ ] Add recurring nudge to `app/pages/index.vue` dashboard
- [ ] Show when `unconfirmedCount > 0` from subscription summary
- [ ] Link to `/subscriptions?review=recurring`
- [ ] Warm, subtle styling (not alarming)
- [ ] Hide when count is 0

---

## Build Order

Steps ordered for incremental delivery and testability.

### Step 1: Schema + Migration (8.1)
Add dismissed patterns table. Generate migration.

**Files created/modified:**
- `server/database/schema.ts` — add `dismissedPatterns` table + type export
- `server/database/migrations/` — new migration (auto-generated)

### Step 2: Extract Pulse Utility (8.2)
Extract Pulse calculation into shared util. Refactor existing endpoint.

**Files created:**
- `server/utils/pulse.ts`

**Files modified:**
- `server/api/pulse.get.ts` — refactor to call `calculatePulse()`

**Verify:** Existing Pulse endpoint returns identical data.

### Step 3: Impulse Check API (8.3)
Create the impulse check endpoint using the extracted Pulse utility.

**Files created:**
- `server/api/impulse/check.post.ts`

**Verify:** POST with amount returns verdict, pulse before/after, details.

### Step 4: Impulse Check UI (8.4 + 8.5)
Build the modal component, composable, and wire into dashboard + nav.

**Files created:**
- `app/composables/useImpulse.ts`
- `app/components/ImpulseCheck.vue`

**Files modified:**
- `app/pages/index.vue` — add impulse check button to Pulse card
- `app/layouts/default.vue` — render global modal + add sidebar/mobile entry

### Step 5: Extract Detection Logic + Unconfirmed API (8.6)
Extract recurring detection into shared function, create unconfirmed + dismiss endpoints, update summary.

**Files created:**
- `server/api/subscriptions/unconfirmed.get.ts`
- `server/api/subscriptions/dismiss-pattern.post.ts`

**Files modified:**
- `server/utils/subscriptions.ts` — add `detectRecurringPatterns()` function
- `server/api/subscriptions/detect.post.ts` — refactor to call extracted function
- `server/api/subscriptions/summary.get.ts` — add `unconfirmedCount`

### Step 6: Recurring UI (8.7)
Add unconfirmed panel to subscriptions, mark-as-recurring on transactions, dashboard nudge.

**Files modified:**
- `app/pages/subscriptions.vue` — unconfirmed patterns panel + auto-scroll
- `app/pages/transactions.vue` — "Mark as recurring" action on transaction rows
- `app/pages/index.vue` — recurring nudge banner

### Step 7: Testing + Polish
- [ ] Enter a purchase amount → verify verdict matches expected thresholds
- [ ] Enter amount that exceeds Pulse → verify `not_now` verdict and correct message tone
- [ ] Enter amount with `pulseAfter` between 0 and 30% → verify `tight` verdict
- [ ] Enter amount with `pulseAfter` between 30% and 60% → verify `think_twice` verdict
- [ ] Enter amount with `pulseAfter` above 60% → verify `go_for_it` verdict
- [ ] Enter amount with a category → verify budget remaining shown correctly
- [ ] Enter amount that exceeds category budget → verify `think_twice` fires even if Pulse is healthy
- [ ] Verify savings goal delay is calculated (or gracefully absent if no goals)
- [ ] Verify Pulse endpoint still returns identical data after refactor
- [ ] Unconfirmed patterns panel shows only non-subscription, non-dismissed merchants
- [ ] "Add to Subscriptions" pre-fills subscription form correctly
- [ ] "Not recurring" / dismiss → pattern disappears immediately, doesn't reappear on refresh
- [ ] "Mark as recurring" on transaction row opens subscription form pre-filled
- [ ] After confirming subscription from "Mark as recurring", pattern auto-dismissed
- [ ] Dashboard nudge appears when `unconfirmedCount > 0`
- [ ] Dashboard nudge disappears after all patterns confirmed or dismissed
- [ ] Clicking nudge navigates to `/subscriptions?review=recurring`
- [ ] Subscriptions page auto-scrolls to unconfirmed panel when `?review=recurring`
- [ ] Impulse check modal accessible from dashboard Pulse card
- [ ] Impulse check modal accessible from sidebar nav
- [ ] Impulse check modal accessible from mobile "More" sheet
- [ ] Responsive layout check (modal on mobile — full-width, stacked)
- [ ] All existing subscription, transaction, and Pulse functionality unaffected

---

## Definition of Done (Phase 8)

- [ ] `dismissed_patterns` table created with migration
- [ ] Pulse calculation extracted to `server/utils/pulse.ts` — shared by pulse endpoint and impulse check
- [ ] Existing Pulse endpoint returns identical data after refactor
- [ ] `POST /api/impulse/check` returns verdict, pulse before/after, budget impact, savings goal impact
- [ ] Verdict thresholds are correct: `not_now` → `tight` → `think_twice` → `go_for_it`
- [ ] Verdict tone is warm and non-judgmental across all four states
- [ ] Impulse check modal accessible from dashboard, sidebar, and mobile nav
- [ ] Modal has amount input, optional description, optional category dropdown
- [ ] Result panel shows verdict badge, pulse before/after, budget bar, savings impact
- [ ] Recurring detection logic extracted to `detectRecurringPatterns()` in subscriptions utils
- [ ] `GET /api/subscriptions/unconfirmed` returns patterns excluding confirmed + dismissed
- [ ] `POST /api/subscriptions/dismiss-pattern` stores normalized merchant dismissal
- [ ] `GET /api/subscriptions/summary` includes `unconfirmedCount`
- [ ] Unconfirmed recurring patterns panel on subscriptions page with confirm + dismiss actions
- [ ] "Add to Subscriptions" from unconfirmed panel pre-fills subscription form
- [ ] "Mark as recurring" action on transaction rows pre-fills subscription form
- [ ] Dashboard shows nudge when unconfirmed patterns exist, links to subscriptions page
- [ ] All existing subscription, transaction, and Pulse functionality unaffected
- [ ] Solo users (no subscriptions, no patterns) see no errors or empty panels
