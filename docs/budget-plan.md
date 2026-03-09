# BudgetPulse - Phase 3 Implementation Plan

Last updated: 2026-03-09

---

## Prior Phase Status

- **Phase 1**: Complete — auth, accounts, transactions, categories, pulse number dashboard
- **Phase 2**: Complete — SimpleFIN bank sync, encryption, connection management, account mapping, sync engine, auto-categorization, cron job, settings UI, transaction indicators

---

## Phase 3 Goal

**Budget categories, monthly budget view, and budget workflows on top of synced + manual transactions.**

The categories table already has `budgetAmount` (cents/month) and `isEssential` fields. Auto-categorization rules are fully operational. Phase 3 is about surfacing budget-vs-actual data, giving users a monthly budget view, and making budget management actionable.

---

## What Already Exists (No Work Needed)

- `categories.budgetAmount` column in schema (integer, cents, default 0)
- `categories.isEssential` column (boolean — essential vs discretionary)
- Category CRUD API (`GET/POST/PUT/DELETE /api/categories`)
- Transaction → category assignment (manual + auto via rules)
- Auto-categorization on sync (sync engine calls `categorize()` for new transactions)
- Rule learning flow (suggest pattern → save rule → retroactive apply)
- `chart.js` and `vue-chartjs` installed
- Empty `/server/api/budgets/` directory reserved for this phase

---

## 3.1 Budget Summary API

**File:** `server/api/budgets/summary.get.ts`

Returns per-category budget vs actual spending for a given month.

**Query params:**
- `month` — ISO month string, e.g. `2026-03` (defaults to current month)

**Response shape:**
```typescript
{
  month: string                    // "2026-03"
  totalBudgeted: number            // sum of all budgetAmounts (dollars)
  totalSpent: number               // sum of all categorized spending (dollars)
  totalUncategorized: number       // uncategorized spending (dollars)
  uncategorizedCount: number       // number of uncategorized transactions
  categories: Array<{
    id: string
    name: string
    icon: string | null
    color: string | null
    isEssential: boolean
    budgetAmount: number           // dollars
    spent: number                  // dollars (absolute value of negative txns)
    remaining: number              // budgetAmount - spent (can be negative)
    percentUsed: number            // 0-100+ (can exceed 100)
    transactionCount: number
  }>
}
```

**Implementation notes:**
- Join `categories` with `transactions` filtered by month date range and user's accounts
- Group by `categoryId`, sum negative amounts as spending
- Also query uncategorized transactions (where `categoryId IS NULL` and amount < 0)
- Categories with `budgetAmount = 0` are included (unbudgeted but tracked)
- All monetary values returned in dollars (cents / 100)

**Checklist:**
- [ ] Create `server/api/budgets/summary.get.ts`
- [ ] Auth via `requireUserSession(event)`
- [ ] Parse and validate `month` query param (default to current)
- [ ] Query: get user's account IDs, then aggregate transactions by category for the month
- [ ] Include uncategorized transaction totals
- [ ] Return shape above

---

## 3.2 Category Detail API

**File:** `server/api/budgets/[categoryId].get.ts`

Returns detailed spending for a single category in a given month — the transactions that make up that category's spend.

**Query params:**
- `month` — ISO month string (defaults to current month)

**Response shape:**
```typescript
{
  category: {
    id: string
    name: string
    icon: string | null
    color: string | null
    budgetAmount: number           // dollars
    isEssential: boolean
  }
  month: string
  spent: number                    // dollars
  remaining: number
  percentUsed: number
  transactions: Array<{
    id: string
    description: string
    amount: number                 // dollars
    date: string
    accountName: string
    isPending: boolean
    isSimplefinSynced: boolean     // has simplefinId
  }>
}
```

**Checklist:**
- [ ] Create `server/api/budgets/[categoryId].get.ts`
- [ ] Validate category belongs to user (or user's household)
- [ ] Fetch all transactions for that category + month, joined with account name
- [ ] Sort transactions by date descending

---

## 3.3 Budget History API

**File:** `server/api/budgets/history.get.ts`

Returns monthly budget vs actual totals for the last N months — powers the trend chart.

**Query params:**
- `months` — number of months to look back (default 6, max 12)

**Response shape:**
```typescript
{
  months: Array<{
    month: string                  // "2026-03"
    totalBudgeted: number
    totalSpent: number
  }>
}
```

**Checklist:**
- [ ] Create `server/api/budgets/history.get.ts`
- [ ] Loop over last N months, aggregate per month
- [ ] Return chronologically ordered array

---

## 3.4 Budget Page

**File:** `app/pages/budget.vue`

The main monthly budget view. This is the primary deliverable of Phase 3.

**Layout (top to bottom):**

1. **Month Selector** — prev/next arrows + current month label (e.g. "March 2026"). Defaults to current month.

2. **Summary Bar** — total budgeted vs total spent with a progress bar
   - "Spent $1,240 of $2,000 budget (62%)"
   - Color: green (<75%), yellow (75-100%), red (>100%)

3. **Uncategorized Alert** — if `uncategorizedCount > 0`, show a dismissible banner:
   - "12 uncategorized transactions ($345.20) — these aren't tracked against any budget"
   - Link to transactions page filtered to uncategorized

4. **Category Budget Cards** — grid/list of all categories with budgets set (`budgetAmount > 0`)
   - Each card shows: icon + name, progress bar (spent / budget), dollar amounts, % used
   - Color-coded progress: green (<75%), yellow (75-100%), red (>100%)
   - Essential categories grouped separately from discretionary (using `isEssential` flag)
   - Click card → opens category detail slide-over/modal

5. **Unbudgeted Categories Section** — categories with `budgetAmount = 0` that have spending
   - Collapsed by default, expandable
   - Shows: name + amount spent this month
   - Prompt: "Set a budget for this category?"

6. **Budget vs Actual Trend Chart** — bar chart using `vue-chartjs`
   - Last 6 months, grouped bars: budgeted (outline) vs spent (filled)
   - Uses data from `/api/budgets/history`

**Checklist:**
- [ ] Create `app/pages/budget.vue`
- [ ] Month navigation (prev/next) updating a reactive `currentMonth` ref
- [ ] Fetch from `/api/budgets/summary?month=YYYY-MM` on month change
- [ ] Summary bar component with progress indicator
- [ ] Uncategorized alert banner with link to transactions
- [ ] Category card grid — essential vs discretionary sections
- [ ] Unbudgeted categories collapsible section
- [ ] Trend chart using `vue-chartjs` bar chart
- [ ] Add route to app navigation/layout

---

## 3.5 Category Detail Slide-Over

**File:** `app/components/BudgetCategoryDetail.vue`

Opened when clicking a category card on the budget page. Shows the transactions driving that category's spend.

**Content:**
- Category name, icon, budget amount, spent, remaining
- Progress bar (same color coding as cards)
- Transaction list for this category + month (from `/api/budgets/[categoryId]`)
- Each transaction row: date, description, amount, account name
- "Edit Budget" button → inline edit of `budgetAmount` (calls `PUT /api/categories/[id]`)

**Checklist:**
- [ ] Create `app/components/BudgetCategoryDetail.vue`
- [ ] Accept `categoryId` and `month` as props
- [ ] Fetch from `/api/budgets/[categoryId]?month=YYYY-MM`
- [ ] Render transaction list
- [ ] Inline budget amount edit with save (calls PUT on categories API)
- [ ] Use `USlideover` from Nuxt UI

---

## 3.6 Budget Setup Flow

**File:** `app/components/BudgetSetup.vue`

For users who haven't set budget amounts yet. Shown when all categories have `budgetAmount = 0`.

**Flow:**
1. List all user's categories
2. For each, show a number input for monthly budget
3. Toggle essential vs discretionary per category
4. "Save All" button — batch update via sequential `PUT /api/categories/[id]` calls
5. After save, redirect to budget page

**Also accessible from:** budget page via "Edit Budgets" button (always available, not just first-time).

**Checklist:**
- [ ] Create `app/components/BudgetSetup.vue`
- [ ] Fetch categories, render editable list
- [ ] Batch save budgetAmount + isEssential for each modified category
- [ ] Show total budgeted as user fills in amounts
- [ ] Emit `complete` event when done

---

## 3.7 Smart Budget Suggestions

**File:** `server/api/budgets/suggestions.get.ts`

Suggests budget amounts based on actual spending history. Referenced in `budget.md` section 4 (Smart Budget Suggestions).

**Logic:**
- Look at the last 3 months of categorized spending
- For each category, compute average monthly spend
- Return a "realistic" suggestion (average) and a "stretch" suggestion (average - 10%)
- Only suggest for categories with `budgetAmount = 0` OR where current budget differs significantly from actuals

**Response shape:**
```typescript
{
  suggestions: Array<{
    categoryId: string
    categoryName: string
    avgMonthlySpend: number        // dollars, last 3 months
    realisticBudget: number        // dollars (rounded to nearest $5)
    stretchBudget: number          // dollars (realistic - 10%, rounded)
    currentBudget: number          // dollars (existing budgetAmount)
    monthsOfData: number           // how many months had data (1-3)
  }>
}
```

**Checklist:**
- [ ] Create `server/api/budgets/suggestions.get.ts`
- [ ] Aggregate spending by category for last 3 months
- [ ] Compute averages, round to nearest $5
- [ ] Return suggestions array
- [ ] Skip categories with < 1 month of data

---

## 3.8 Suggestions UI Integration

Add suggestion prompts to the budget setup flow and budget page.

**In BudgetSetup.vue:**
- Fetch suggestions on mount
- Pre-fill budget inputs with realistic suggestion values
- Show "Based on your last 3 months" helper text
- Toggle between realistic and stretch with a single button

**On budget page (monthly):**
- If a category is consistently over budget for 2+ months, show a nudge:
  - "Dining has been over budget 3 months in a row. Adjust to $X?"
- If a category is consistently under budget, show:
  - "You averaged $X on Transit (budget: $Y). Lower it and free up $Z?"

**Checklist:**
- [ ] Wire suggestions API into BudgetSetup component
- [ ] Add suggestion badges/nudges to budget page category cards
- [ ] Over-budget nudge: compare last 2-3 months of spending vs budget
- [ ] Under-budget nudge: same comparison, opposite direction

---

## 3.9 Navigation and Layout Updates

- [ ] Add "Budget" link to main app navigation (between Dashboard and Transactions)
- [ ] Dashboard (`index.vue`): add a "Budget snapshot" section below the Pulse number
  - Top 3 categories closest to budget limit (sorted by % used descending)
  - "View full budget →" link
- [ ] Transactions page: add a subtle budget context indicator when a category filter is active
  - e.g. "Groceries: $180 of $300 used this month"

---

## 3.10 Pulse Integration

Update the Pulse calculation to optionally factor in budget overages.

**Not changing the Pulse formula** for Phase 3 — the Pulse already subtracts upcoming bills, debt payments, and savings contributions. Budget overages are informational, not deducted from Pulse.

However, the Pulse breakdown on the dashboard should show a new line:
- "Budget status: 62% used ($1,240 / $2,000)" — informational only
- This requires adding a `budgetStatus` field to the `/api/pulse` response

**Checklist:**
- [ ] Add `budgetStatus` to pulse API response: `{ totalBudgeted, totalSpent, percentUsed }`
- [ ] Display in PulseNumber breakdown section

---

## Build Order

Steps are ordered to deliver value incrementally and allow testing at each stage.

### Step 1: Backend APIs (3.1, 3.2, 3.3, 3.7)
Create all four API routes. These have no frontend dependencies and can be tested with curl/httpie.

**Files created:**
- `server/api/budgets/summary.get.ts`
- `server/api/budgets/[categoryId].get.ts`
- `server/api/budgets/history.get.ts`
- `server/api/budgets/suggestions.get.ts`

### Step 2: Budget Page — Core View (3.4)
Build the budget page with month selector, summary bar, category cards, and uncategorized alert. No chart yet.

**Files created:**
- `app/pages/budget.vue`

### Step 3: Category Detail (3.5)
Add the slide-over component for drilling into a category's transactions.

**Files created:**
- `app/components/BudgetCategoryDetail.vue`

### Step 4: Budget Setup + Suggestions (3.6, 3.7, 3.8)
Build the budget setup flow with smart suggestions pre-filling.

**Files created:**
- `app/components/BudgetSetup.vue`

### Step 5: Trend Chart (3.4 chart portion)
Add the budget vs actual trend chart to the budget page.

**Updated:**
- `app/pages/budget.vue` (add chart section)

### Step 6: Navigation + Dashboard Integration (3.9, 3.10)
Wire budget into nav, add dashboard snapshot, update Pulse breakdown.

**Updated:**
- App layout/navigation
- `app/pages/index.vue`
- `server/api/pulse.get.ts`
- `app/components/PulseNumber.vue`

### Step 7: Testing + Polish
- [ ] Verify budget summary with mixed synced + manual transactions
- [ ] Verify month navigation across months with varying data
- [ ] Verify uncategorized count accuracy
- [ ] Verify suggestions with < 3 months of data
- [ ] Verify essential vs discretionary grouping
- [ ] Verify category detail shows correct transactions
- [ ] Verify budget edit from detail slide-over updates summary
- [ ] Verify trend chart renders correctly with sparse data
- [ ] Responsive layout check (mobile + desktop)

---

## Definition of Done (Phase 3)

- [ ] User can view monthly budget vs actual spending for all categories
- [ ] User can navigate between months
- [ ] User can drill into a category to see contributing transactions
- [ ] User can set/edit budget amounts per category
- [ ] User can distinguish essential from discretionary categories
- [ ] Smart suggestions pre-fill budgets based on spending history
- [ ] Uncategorized spending is surfaced with a clear call to action
- [ ] Trend chart shows budget vs actual over last 6 months
- [ ] Dashboard shows budget snapshot (top categories near limit)
- [ ] Pulse breakdown includes budget status
- [ ] All API endpoints are auth-protected
- [ ] Works with both synced and manually-entered transactions

---

## Remaining MVP Roadmap

### Phase 4
- Credit card debt page with payoff simulator

### Phase 5
- Savings buckets, allocation flow, and progress tracking

### Phase 6
- Subscription tracker with detection and annualized cost views

### Phase 7
- Household/partner features (shared accounts, split rules, combined pulse)

### Phase 8
- Impulse check widget and recurring detection polish

### Phase 9
- Monthly debrief, polish pass, and Docker finalization
