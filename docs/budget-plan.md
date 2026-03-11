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
- **Phase 8**: Complete — impulse check (verdict engine, modal UI, dashboard/nav integration), recurring detection polish (extracted detection util, unconfirmed patterns panel, dismiss flow, mark-as-recurring on transactions, dashboard nudge), dismissed patterns table

## Remaining MVP Roadmap

### Phase 9
- Monthly debrief, polish pass, and Docker finalization

### Phase 10 (final)
- LLM-powered transaction categorization — see `docs/phase-llm-categorization.md`

---

# Phase 9 — Monthly Debrief, Polish Pass & Docker Finalization

Last updated: 2026-03-11

**Goal:** Give the user a monthly "how did I do?" moment that surfaces insights without requiring them to dig through pages, harden the app with error handling and loading consistency, and ship a Docker image so the app runs anywhere with one command.

The monthly debrief is not a report card. It's a warm retrospective — celebrating wins, gently flagging drift, and helping the user feel in control heading into the next month.

---

## Prior Phase Status

- **Phase 1**: Complete — auth, accounts, transactions, categories, pulse number dashboard
- **Phase 2**: Complete — SimpleFIN bank sync, encryption, connection management, account mapping, sync engine, auto-categorization, cron job, settings UI, transaction indicators
- **Phase 3**: Complete — budget categories, monthly budget view, smart suggestions, budget setup flow, trend chart, dashboard integration, pulse budget status
- **Phase 4**: Complete — credit card debt command center, payoff simulator, strategy comparison, interest ticker, milestone tracking, dashboard debt snapshot
- **Phase 5**: Complete — savings buckets, allocation flow, progress tracking, milestone celebrations, dashboard integration
- **Phase 6**: Complete — subscription tracker, auto-detection, dashboard, annual cost view, zombie detection
- **Phase 7**: Complete — household/partner budgeting, invite flow, shared accounts, expense split rules, combined Pulse, household dashboard
- **Phase 8**: Complete — impulse check (verdict engine, modal UI, dashboard/nav integration), recurring detection polish (extracted detection util, unconfirmed patterns panel, dismiss flow, mark-as-recurring on transactions, dashboard nudge), dismissed patterns table

---

## What Already Exists (Build-On Points)

### Data Sources Available for Monthly Debrief

All financial data needed for a month-in-review is already queryable:

| Data | Source | Key Fields |
|---|---|---|
| Budget vs. actual | `GET /api/budgets/summary?month=YYYY-MM` | Per-category: budgetAmount, spent, remaining, percentUsed, transactionCount |
| Budget trends | `GET /api/budgets/history?months=N` | Last N months: totalBudgeted, totalSpent per month |
| Pulse snapshot | `server/utils/pulse.ts` → `calculatePulse()` | pulse (cents), breakdown, budgetStatus |
| Debt status | `GET /api/debt/overview` | totalDebt, monthlyInterest, highestEverDebt, per-card balances |
| Savings progress | `GET /api/savings/summary` | totalSaved, totalTarget, activeBuckets, completedBuckets, monthlyContributions |
| Subscriptions | `GET /api/subscriptions/summary` | totalMonthly, totalAnnual, activeCount, flaggedCount, staleCount |
| Transactions | `transactions` table | All expenses with category, date, amount, account |
| Categories | `categories` table | isEssential flag, budgetAmount per category |

### Existing Budget Utilities (`server/utils/budgets.ts`)

- `getBudgetScope(db, userId)` — returns accountIds + categoryWhere for household-aware queries
- `getMonthRange(month)` — ISO startDate/endDate for a YYYY-MM string
- `listRecentMonths(count)` — returns last N months as YYYY-MM strings
- `parseMonthParam(param)` — validates/defaults month query param
- `centsToDollars(cents)` — conversion helper

### Infrastructure State

- **No Docker config** — no Dockerfile, docker-compose.yml, or .dockerignore
- **No health check endpoint** — no `/api/health` for container readiness probes
- **No graceful shutdown** — sync cron uses `setTimeout`/`setInterval` without cleanup
- **Database** — SQLite via better-sqlite3, WAL mode, auto-migrations on startup
- **Cron** — `server/plugins/sync-cron.ts` runs every 24h with 5-min warmup delay
- **Runtime config** — `NUXT_ENCRYPTION_KEY`, `DATABASE_PATH`, `NUXT_SESSION_PASSWORD`
- **Build** — `nuxt build` produces `.output/` directory for Node server

### UI Patterns in Use

- **Loading skeletons** — `animate-pulse` divs (dashboard, budget, savings)
- **Snapshot panels** — `bp-snapshot-panel` class with accent rail left border
- **Motion reveal** — `bp-motion-reveal` with staggered `--bp-enter-delay`
- **Inline rows** — `bp-inline-row` with hover translateX
- **Modals** — `UModal` (Nuxt UI), used for transaction form, impulse check, subscription forms
- **Toasts** — `useToast().add()` for success/error feedback (used in impulse check, subscription actions)
- **Empty states** — icon + text + subtle hint (transactions, savings)

### What's Missing

- No monthly debrief endpoint or UI
- No previous-month comparison logic
- No "biggest win" / "biggest concern" narrative generation
- No Dockerfile or docker-compose.yml
- No .dockerignore
- No `/api/health` endpoint
- No error boundary component
- No 404/error page
- No consistent loading patterns across all pages
- No graceful shutdown handling for cron timers

---

## 9.1 Monthly Debrief — Server API

### `GET /api/debrief/monthly` — Month-in-review summary

**File:** `server/api/debrief/monthly.get.ts`

Aggregates data from all financial domains into a single month-in-review response. Accepts an optional `month` query param (YYYY-MM format, defaults to the current month).

**Implementation:**
1. Auth via `requireUserSession(event)`
2. Parse `month` param (default: current month)
3. Fetch `dbUser` for `householdId`
4. Compute budget scope via `getBudgetScope(db, userId)`
5. Run queries in parallel (Promise.all):

**Query A — Budget summary for requested month:**
- Reuse logic from `budgets/summary.get.ts`: categories with spent/budget/remaining
- Also query the previous month for comparison

**Query B — Total spending by essential vs. discretionary:**
- Sum negative transactions in the month, grouped by `categories.isEssential`
- Calculate: `essentialSpend`, `discretionarySpend`, `totalSpend`

**Query C — Top spending categories:**
- Group expenses by categoryId, sum amounts
- Sort descending, take top 5
- Include category name and icon

**Query D — Uncategorized transactions:**
- Count and sum transactions where `categoryId IS NULL`

**Query E — Debt snapshot:**
- Current total debt from credit card accounts
- Compare to debt at start of month (approximation: use current balance + this month's credit card payments)
- Calculate: `debtChange` (positive = paid down, negative = increased)

**Query F — Savings progress:**
- Sum `savingsTransactions` deposits this month per bucket
- Count any buckets that hit `completed` status this month
- Calculate total contributed this month

**Query G — Subscription changes:**
- Count subscriptions created this month (new)
- Count subscriptions cancelled this month
- Calculate net monthly cost change

**Query H — Previous month comparison:**
- Total spent last month vs. this month
- Calculate `spendingChange` percentage

**Query I — Transaction volume:**
- Total transaction count this month
- Average transaction amount

6. Generate insights (see insight generation below)
7. Return response

**Response:**
```typescript
{
  month: string                           // YYYY-MM
  spending: {
    total: number                         // dollars
    essential: number                     // dollars
    discretionary: number                 // dollars
    uncategorizedTotal: number            // dollars
    uncategorizedCount: number
    previousMonthTotal: number            // dollars
    changePercent: number                 // negative = spent less (good), positive = spent more
    transactionCount: number
    averageTransaction: number            // dollars
  }
  topCategories: Array<{
    name: string
    icon: string | null
    spent: number                         // dollars
    budgetAmount: number                  // dollars (0 if unbudgeted)
    percentUsed: number                   // 0-100+
  }>
  budgetAccuracy: {
    totalBudgeted: number                 // dollars
    totalSpent: number                    // dollars
    percentUsed: number                   // 0-100
    overBudgetCategories: number          // count of categories >100%
    underBudgetCategories: number         // count of categories <80%
    onTrackCategories: number             // count of categories 80-100%
  }
  debt: {
    currentTotal: number                  // dollars
    changeThisMonth: number              // dollars (positive = paid down)
    monthlyInterest: number              // dollars
  } | null                                // null if no credit cards
  savings: {
    contributedThisMonth: number         // dollars
    bucketsCompleted: number             // count
    totalSaved: number                   // dollars
    totalTarget: number                  // dollars
  } | null                                // null if no savings buckets
  subscriptions: {
    monthlyTotal: number                 // dollars
    newThisMonth: number                 // count
    cancelledThisMonth: number           // count
  } | null                                // null if no subscriptions
  insights: Array<{
    type: 'win' | 'heads_up' | 'neutral'
    message: string
  }>
}
```

**Insight generation:**

Insights are short, warm observations generated from the data. Each insight is typed as `win` (celebrate), `heads_up` (gentle flag), or `neutral` (informational).

```typescript
function generateInsights(data): Insight[] {
  const insights: Insight[] = []

  // Spending comparison
  if (data.spending.changePercent < -5) {
    insights.push({
      type: 'win',
      message: `You spent ${Math.abs(data.spending.changePercent).toFixed(0)}% less than last month. Nice work.`
    })
  } else if (data.spending.changePercent > 15) {
    insights.push({
      type: 'heads_up',
      message: `Spending was up ${data.spending.changePercent.toFixed(0)}% compared to last month.`
    })
  }

  // Budget accuracy
  if (data.budgetAccuracy.overBudgetCategories === 0 && data.budgetAccuracy.totalBudgeted > 0) {
    insights.push({
      type: 'win',
      message: 'Every budget category stayed within limits this month.'
    })
  } else if (data.budgetAccuracy.overBudgetCategories >= 3) {
    insights.push({
      type: 'heads_up',
      message: `${data.budgetAccuracy.overBudgetCategories} categories went over budget. Might be worth adjusting limits.`
    })
  }

  // Debt progress
  if (data.debt && data.debt.changeThisMonth > 0) {
    insights.push({
      type: 'win',
      message: `Paid down ${formatDollars(data.debt.changeThisMonth)} in debt this month.`
    })
  }

  // Savings milestones
  if (data.savings && data.savings.bucketsCompleted > 0) {
    insights.push({
      type: 'win',
      message: `${data.savings.bucketsCompleted} savings goal${data.savings.bucketsCompleted > 1 ? 's' : ''} completed!`
    })
  }

  // Uncategorized transactions
  if (data.spending.uncategorizedCount > 5) {
    insights.push({
      type: 'heads_up',
      message: `${data.spending.uncategorizedCount} transactions still uncategorized — budgets work better when everything's sorted.`
    })
  }

  // Discretionary ratio
  const discretionaryRatio = data.spending.total > 0
    ? data.spending.discretionary / data.spending.total
    : 0
  if (discretionaryRatio > 0.6) {
    insights.push({
      type: 'neutral',
      message: `${(discretionaryRatio * 100).toFixed(0)}% of spending this month was discretionary.`
    })
  }

  return insights.slice(0, 5) // Cap at 5 insights
}
```

**Import paths** (from `server/api/debrief/monthly.get.ts`):
- `../../utils/db` → `useDB`
- `../../utils/budgets` → `getBudgetScope, getMonthRange, centsToDollars, parseMonthParam`
- `../../database/schema` → `users, categories, transactions, accounts, savingsBuckets, savingsTransactions, subscriptions`

**Checklist:**
- [ ] Create `server/api/debrief/monthly.get.ts`
- [ ] Parse and validate `month` query param
- [ ] Query budget summary for requested and previous month
- [ ] Query essential vs. discretionary spending split
- [ ] Query top 5 spending categories
- [ ] Query uncategorized transaction count + total
- [ ] Query debt change this month
- [ ] Query savings contributions and completions this month
- [ ] Query subscription additions/cancellations this month
- [ ] Calculate spending change vs. previous month
- [ ] Generate insights array (wins, heads-ups, neutral)
- [ ] Return full response with cents→dollars conversion
- [ ] Handle edge cases: no transactions, no budgets, no debt, no savings

---

## 9.2 Monthly Debrief — UI

### `useDebrief()` Composable

**File:** `app/composables/useDebrief.ts`

```typescript
export function useDebrief() {
  const open = ref(false)
  const selectedMonth = ref(getCurrentMonth()) // YYYY-MM

  const { data, pending, refresh } = useFetch('/api/debrief/monthly', {
    params: computed(() => ({ month: selectedMonth.value })),
    immediate: false,
  })

  function openModal(month?: string) {
    if (month) selectedMonth.value = month
    open.value = true
    refresh()
  }

  function closeModal() {
    open.value = false
  }

  function previousMonth() {
    selectedMonth.value = shiftMonth(selectedMonth.value, -1)
    refresh()
  }

  function nextMonth() {
    const next = shiftMonth(selectedMonth.value, 1)
    if (next <= getCurrentMonth()) {
      selectedMonth.value = next
      refresh()
    }
  }

  return { open, selectedMonth, data, pending, openModal, closeModal, previousMonth, nextMonth }
}
```

**Helper functions (inline or in utils):**
```typescript
function getCurrentMonth(): string {
  return new Date().toISOString().slice(0, 7)
}

function shiftMonth(month: string, delta: number): string {
  const [year, mon] = month.split('-').map(Number)
  const date = new Date(Date.UTC(year, mon - 1 + delta, 1))
  return date.toISOString().slice(0, 7)
}

function formatMonthLabel(month: string): string {
  const [year, mon] = month.split('-').map(Number)
  return new Date(Date.UTC(year, mon - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}
```

### `MonthlyDebrief.vue` Component

**File:** `app/components/MonthlyDebrief.vue`

A full-screen modal or large modal (UModal with `fullscreen` on mobile) presenting the month-in-review as a narrative flow, not a data dump.

**Modal layout:**

```
┌─────────────────────────────────────────────────────────┐
│  [←]  March 2026  [→]                              [×]  │
│                                                         │
│  ┌─────────────────────────────────────────────────────┐│
│  │ ✦  You spent 8% less than last month. Nice work.   ││
│  │ ✦  Every budget category stayed within limits.     ││
│  │ ◈  12 transactions still uncategorized.            ││
│  └─────────────────────────────────────────────────────┘│
│                                                         │
│  Spending Overview                                      │
│  ──────────────────────────────────                     │
│  Total spent        $2,340     (-8% vs. Feb)            │
│  Essential          $1,560      67%                     │
│  Discretionary      $780        33%                     │
│                                                         │
│  Top Categories                                         │
│  ──────────────────────────────────                     │
│  🛒 Groceries         $620 / $700   89%  ████████░░     │
│  🍽️ Dining Out        $340 / $400   85%  ████████░░     │
│  ⛽ Gas                $180 / $200   90%  █████████░     │
│  👕 Clothing           $140 / $150   93%  █████████░     │
│  🎮 Entertainment      $120 / $100  120%  ██████████▓   │
│                                                         │
│  Budget Accuracy                                        │
│  ──────────────────────────────────                     │
│  8 on track · 1 over · 3 under budget                   │
│  Overall: $2,340 of $2,800 budgeted (84%)               │
│                                                         │
│  Debt Progress                                          │
│  ──────────────────────────────────                     │
│  Paid down $280 this month                              │
│  Remaining: $4,200 · Interest: $52/mo                   │
│                                                         │
│  Savings                                                │
│  ──────────────────────────────────                     │
│  Contributed $450 across 3 goals                        │
│  1 goal completed! 🎉                                   │
│                                                         │
│  Subscriptions                                          │
│  ──────────────────────────────────                     │
│  $89.50/mo across 6 active subscriptions                │
│  1 new · 0 cancelled                                    │
│                                                         │
└─────────────────────────────────────────────────────────┘
```

**Component details:**
- **Month navigation:** Left/right arrows to browse previous months. Cannot go past current month. Month label shows "March 2026" format.
- **Insights section:** Top of modal, rendered as a warm card with accent rail. Each insight uses icon based on type: ✦ (win/green), ◈ (heads_up/amber), ○ (neutral/gray).
- **Spending overview:** Metric chips showing total, essential, discretionary. Change vs. last month shown as colored badge (green if negative/good, amber if positive/high).
- **Top categories:** List with name, icon, spent/budget, percent, progress bar. Over-budget categories get amber/red bar fill.
- **Budget accuracy:** Summary counts (on-track, over, under) with overall percent.
- **Debt/Savings/Subscriptions:** Conditional sections — only rendered if the user has data in that domain.
- **Loading state:** Skeleton loader matching the layout while `pending` is true.
- **Empty month:** If no transactions exist for the selected month, show a warm empty state: "Nothing to review for this month yet."

**Styling notes:**
- Uses same warm dark aesthetic as rest of app
- Section headers use subtle uppercase kicker style (like mobile sheet headings)
- Progress bars match budget page style
- Insights card uses accent rail pattern with warm caramel left border
- Metric values use the same font weight/size as dashboard metric chips

**Checklist:**
- [ ] Create `app/composables/useDebrief.ts`
- [ ] Create `app/components/MonthlyDebrief.vue`
- [ ] Month navigation (previous/next with boundary check)
- [ ] Insights section with typed icons and colors
- [ ] Spending overview: total, essential, discretionary, change vs. last month
- [ ] Top categories with progress bars
- [ ] Budget accuracy summary (on-track / over / under counts)
- [ ] Debt progress section (conditional)
- [ ] Savings contributions section (conditional)
- [ ] Subscriptions summary section (conditional)
- [ ] Loading skeleton
- [ ] Empty month state
- [ ] Responsive layout (full-width on mobile)

---

## 9.3 Monthly Debrief — Dashboard + Nav Integration

### Dashboard (`app/pages/index.vue`)

Add a "Monthly Debrief" trigger to the dashboard, below the budget snapshot section.

**Layout:**
```
┌──────────────────────────────────────────────────────┐
│  📊  See how March is going — Monthly Debrief →       │
└──────────────────────────────────────────────────────┘
```

**Implementation:**
- Render as a `bp-snapshot-panel` with accent rail
- Clicking opens the debrief modal for the current month
- Uses same warm styling as other dashboard panels

### Navigation (`app/layouts/default.vue`)

**Desktop secondary nav:** Add "Monthly Debrief" as an action button in the finance sub-nav bar, similar to "Impulse Check":

```typescript
// In the secondary nav, after Impulse Check
<button class="bp-secondary-link bp-secondary-action" @click="openDebrief">
  <UIcon name="i-heroicons-chart-bar" class="h-3.5 w-3.5" />
  Monthly Debrief
</button>
```

**Mobile "More" sheet:** Add "Monthly Debrief" to the mobile more links.

**Implementation notes:**
- `MonthlyDebrief.vue` rendered once in `default.vue` layout (global modal, same pattern as ImpulseCheck)
- `useDebrief()` called in `default.vue`, shared via composable

**Checklist:**
- [ ] Add debrief trigger panel to dashboard in `app/pages/index.vue`
- [ ] Render `MonthlyDebrief.vue` in `app/layouts/default.vue` (global modal)
- [ ] Add "Monthly Debrief" action to desktop finance sub-nav
- [ ] Add "Monthly Debrief" to mobile "More" sheet
- [ ] Wire all entry points to `useDebrief().openModal()`

---

## 9.4 Polish Pass — Error Handling & Loading States

### Health Check Endpoint

**File:** `server/api/health.get.ts`

A lightweight endpoint for Docker health checks and uptime monitoring.

**Implementation:**
```typescript
export default defineEventHandler(async () => {
  const db = useDB()

  // Quick DB connectivity check
  const result = db.get<{ ok: number }>(sql`SELECT 1 as ok`)

  return {
    status: 'ok',
    timestamp: new Date().toISOString(),
    database: result?.ok === 1 ? 'connected' : 'error',
  }
})
```

**Notes:**
- No auth required — this is for infrastructure probes
- Keep it fast: single SELECT 1 query
- Returns HTTP 200 on success, 500 on DB failure

**Checklist:**
- [ ] Create `server/api/health.get.ts`
- [ ] Test DB connectivity with `SELECT 1`
- [ ] Return status + timestamp + database state
- [ ] No auth required

### Error Page

**File:** `app/error.vue`

A warm, branded error page for 404s and unhandled errors. Nuxt renders this automatically for route misses and server errors.

**Layout:**
```
┌──────────────────────────────────────────┐
│                                          │
│          BudgetPulse                     │
│                                          │
│     Something went sideways.             │
│                                          │
│     404 — This page doesn't exist.       │
│     (or)                                 │
│     500 — Something broke on our end.    │
│                                          │
│          [Back to Dashboard]             │
│                                          │
└──────────────────────────────────────────┘
```

**Implementation:**
- Uses `useError()` composable to get error details
- Shows different copy for 404 vs. 500
- "Back to Dashboard" button calls `clearError({ redirect: '/' })`
- Matches the warm dark aesthetic (not a jarring white page)
- Centered layout, minimal

**Checklist:**
- [ ] Create `app/error.vue`
- [ ] Handle 404 with "Page not found" messaging
- [ ] Handle 500 with "Something went wrong" messaging
- [ ] "Back to Dashboard" action with `clearError`
- [ ] Warm dark styling matching app aesthetic

### Consistent Loading Skeletons

Audit all pages and ensure consistent loading patterns. Currently some pages use skeletons, some use spinners, some show nothing.

**Standard pattern to apply across all pages:**

```vue
<!-- Loading skeleton for metric chips -->
<div v-if="pending" class="bp-skeleton-chip" />

<!-- Loading skeleton for list sections -->
<div v-if="pending" class="space-y-2">
  <div v-for="i in 3" :key="i" class="bp-skeleton-row" />
</div>
```

**Add to `app/assets/css/main.css`:**
```css
.bp-skeleton-chip {
  height: 2.5rem;
  border-radius: 0.7rem;
  background: color-mix(in oklch, var(--color-gray-800) 80%, var(--color-primary-900) 12%);
  animation: pulse 1.5s cubic-bezier(0.4, 0, 0.6, 1) infinite;
}

.bp-skeleton-row {
  height: 3.5rem;
  border-radius: 0.7rem;
  background: color-mix(in oklch, var(--color-gray-800) 80%, var(--color-primary-900) 12%);
  animation: pulse 1.5s cubic-bezier(0.4, 0, 0.6, 1) infinite;
}
```

**Pages to audit:**
- `index.vue` — already has good skeletons ✓
- `budget.vue` — has metric skeletons, verify list sections
- `transactions.vue` — verify loading state
- `subscriptions.vue` — verify loading state
- `savings.vue` — verify loading state
- `debt.vue` — verify loading state
- `settings.vue` — verify loading state
- `household.vue` — verify loading state

**Checklist:**
- [ ] Add skeleton CSS classes to `main.css`
- [ ] Audit and fix loading states on `budget.vue`
- [ ] Audit and fix loading states on `transactions.vue`
- [ ] Audit and fix loading states on `subscriptions.vue`
- [ ] Audit and fix loading states on `savings.vue`
- [ ] Audit and fix loading states on `debt.vue`
- [ ] Audit and fix loading states on `settings.vue`
- [ ] Audit and fix loading states on `household.vue`

### Toast Notifications for Fetch Errors

Add consistent error feedback when API calls fail. Currently only the impulse check composable shows error toasts.

**Pattern to apply:**
```typescript
// On failed mutation (POST/PUT/DELETE)
catch (err) {
  useToast().add({ title: 'Could not save changes', color: 'red' })
}
```

**Pages/actions to audit:**
- Transaction creation/update/deletion
- Category creation/update/deletion
- Account creation/update/deletion
- Budget amount updates
- Savings bucket operations
- Subscription operations
- Household operations
- Sync operations

**Checklist:**
- [ ] Add error toasts to transaction mutations
- [ ] Add error toasts to category mutations
- [ ] Add error toasts to account mutations
- [ ] Add error toasts to savings mutations
- [ ] Add error toasts to subscription mutations
- [ ] Add error toasts to household mutations
- [ ] Add error toasts to sync operations
- [ ] Add success toasts where appropriate (delete confirmations, etc.)

---

## 9.5 Docker Finalization

### Dockerfile

**File:** `Dockerfile`

Multi-stage build for a minimal production image.

```dockerfile
# Stage 1: Install dependencies and build
FROM node:22-alpine AS builder

RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

# Install dependencies
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# Copy source and build
COPY . .
RUN pnpm run build

# Stage 2: Production image
FROM node:22-alpine AS runner

RUN apk add --no-cache tini

WORKDIR /app

# Copy built output
COPY --from=builder /app/.output .output

# Create data directory for SQLite
RUN mkdir -p /data && chown -R node:node /data

USER node

ENV NODE_ENV=production
ENV DATABASE_PATH=/data/budget.db
ENV HOST=0.0.0.0
ENV PORT=3000

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:3000/api/health || exit 1

ENTRYPOINT ["tini", "--"]
CMD ["node", ".output/server/index.mjs"]
```

**Key decisions:**
- **Node 22 Alpine** — small image, LTS support
- **pnpm** — matches project lockfile
- **tini** — proper PID 1 signal handling for graceful shutdown
- **Non-root user** — runs as `node` user for security
- **SQLite volume** — `/data` directory for persistent database
- **HEALTHCHECK** — uses the `/api/health` endpoint

### docker-compose.yml

**File:** `docker-compose.yml`

```yaml
services:
  budgetpulse:
    build: .
    ports:
      - "3000:3000"
    volumes:
      - budget-data:/data
    environment:
      - DATABASE_PATH=/data/budget.db
      - NUXT_SESSION_PASSWORD=${NUXT_SESSION_PASSWORD:?Session password required}
      - NUXT_ENCRYPTION_KEY=${NUXT_ENCRYPTION_KEY:-}
    restart: unless-stopped

volumes:
  budget-data:
```

**Usage:**
```bash
# First run — set required env vars
echo "NUXT_SESSION_PASSWORD=$(openssl rand -hex 32)" > .env

# Start
docker compose up -d

# View logs
docker compose logs -f

# Stop
docker compose down

# Backup database
docker compose cp budgetpulse:/data/budget.db ./backup-budget.db
```

### .dockerignore

**File:** `.dockerignore`

```
node_modules
.output
.nuxt
.git
.env
data/
*.db
*.db-shm
*.db-wal
tests/
docs/
.claude/
*.md
```

### .env.example

**File:** `.env.example`

```bash
# Required — session encryption (generate with: openssl rand -hex 32)
NUXT_SESSION_PASSWORD=

# Required for SimpleFIN bank sync — encryption key for stored credentials
NUXT_ENCRYPTION_KEY=

# Optional — database location (default: /data/budget.db in Docker, ./data/budget.db locally)
# DATABASE_PATH=./data/budget.db
```

**Checklist:**
- [ ] Create `Dockerfile` with multi-stage build
- [ ] Create `docker-compose.yml` with volume mount
- [ ] Create `.dockerignore`
- [ ] Create `.env.example` with documented vars
- [ ] Test `docker compose build` succeeds
- [ ] Test `docker compose up` starts and serves on port 3000
- [ ] Verify `/api/health` returns OK inside container
- [ ] Verify SQLite database persists across container restarts
- [ ] Verify auto-migrations run on first start
- [ ] Verify sync cron runs inside container
- [ ] Test database backup via `docker compose cp`

---

## Build Order

Steps ordered for incremental delivery and testability.

### Step 1: Health Check Endpoint (9.4 partial)
Create `/api/health` — needed by Docker and useful independently.

**Files created:**
- `server/api/health.get.ts`

**Verify:** `GET /api/health` returns `{ status: 'ok', database: 'connected' }`

### Step 2: Monthly Debrief API (9.1)
Build the debrief aggregation endpoint.

**Files created:**
- `server/api/debrief/monthly.get.ts`

**Verify:** `GET /api/debrief/monthly` returns spending, categories, insights for current month. `GET /api/debrief/monthly?month=2026-02` returns previous month data.

### Step 3: Monthly Debrief UI (9.2 + 9.3)
Build the modal component, composable, and wire into dashboard + nav.

**Files created:**
- `app/composables/useDebrief.ts`
- `app/components/MonthlyDebrief.vue`

**Files modified:**
- `app/pages/index.vue` — add debrief trigger panel
- `app/layouts/default.vue` — render global modal + add nav entries

### Step 4: Error Page + Loading Polish (9.4)
Create error page, standardize loading skeletons, add error toasts.

**Files created:**
- `app/error.vue`

**Files modified:**
- `app/assets/css/main.css` — add skeleton classes
- `app/pages/budget.vue` — audit loading states
- `app/pages/transactions.vue` — audit loading states
- `app/pages/subscriptions.vue` — audit loading states
- `app/pages/savings.vue` — audit loading states
- `app/pages/debt.vue` — audit loading states
- `app/pages/settings.vue` — audit loading states
- Various pages — add error toast handling to mutations

### Step 5: Docker (9.5)
Create Docker configuration and verify containerized deployment.

**Files created:**
- `Dockerfile`
- `docker-compose.yml`
- `.dockerignore`
- `.env.example`

**Verify:** Full build → run → health check → database persistence → sync cron.

### Step 6: Testing + Polish
- [ ] Monthly debrief shows correct spending totals for current month
- [ ] Monthly debrief shows correct spending totals for previous months
- [ ] Month navigation works (previous/next) with boundary at current month
- [ ] Insights generated correctly: spending down = win, over-budget = heads_up
- [ ] Debt section hidden when user has no credit cards
- [ ] Savings section hidden when user has no buckets
- [ ] Subscriptions section hidden when user has none
- [ ] Empty month state shown when no transactions exist
- [ ] Debrief modal accessible from dashboard trigger
- [ ] Debrief modal accessible from desktop finance nav
- [ ] Debrief modal accessible from mobile "More" sheet
- [ ] `/api/health` returns 200 with database connected
- [ ] Error page renders for 404 routes
- [ ] Error page renders for 500 errors
- [ ] Error page "Back to Dashboard" works
- [ ] Loading skeletons consistent across all pages
- [ ] Error toasts appear on failed mutations
- [ ] Docker image builds successfully
- [ ] Container starts and serves on port 3000
- [ ] SQLite database persists across container restarts
- [ ] Auto-migrations run on first container start
- [ ] Sync cron runs inside container
- [ ] Health check passes in Docker
- [ ] Responsive layout check (debrief modal on mobile)
- [ ] All existing functionality unaffected

---

## Definition of Done (Phase 9)

- [ ] `GET /api/debrief/monthly` returns full month-in-review with spending, categories, insights
- [ ] Month navigation (previous/next) works with correct data per month
- [ ] Insights generated automatically: wins celebrated, concerns flagged gently, neutrals noted
- [ ] Monthly debrief modal accessible from dashboard, finance nav, and mobile nav
- [ ] Modal shows spending overview, top categories, budget accuracy, debt/savings/subscriptions (conditional)
- [ ] Empty month and loading states handled gracefully
- [ ] `GET /api/health` endpoint created for container readiness
- [ ] `app/error.vue` handles 404 and 500 with warm, branded messaging
- [ ] Loading skeletons consistent across all pages
- [ ] Error toasts on failed mutations across all pages
- [ ] `Dockerfile` with multi-stage build, non-root user, health check
- [ ] `docker-compose.yml` with persistent volume for SQLite
- [ ] `.dockerignore` and `.env.example` created
- [ ] Container builds, starts, serves, and persists data across restarts
- [ ] Auto-migrations and sync cron work inside container
- [ ] All existing functionality (Pulse, impulse check, budgets, debt, savings, subscriptions, household) unaffected
