# BudgetPulse - Phase 4 Implementation Plan

Last updated: 2026-03-09

---

## Prior Phase Status

- **Phase 1**: Complete — auth, accounts, transactions, categories, pulse number dashboard
- **Phase 2**: Complete — SimpleFIN bank sync, encryption, connection management, account mapping, sync engine, auto-categorization, cron job, settings UI, transaction indicators
- **Phase 3**: Complete — budget categories, monthly budget view, smart suggestions, budget setup flow, trend chart, dashboard integration, pulse budget status

---

## Phase 4 Goal

**Credit card debt command center with payoff simulator, strategy comparison, and interest visualization.**

A dedicated `/debt` page that treats credit card debt seriously — showing per-card details, a payoff simulator with sliders, snowball vs avalanche strategy comparison, a visceral interest ticker, and milestone tracking.

---

## What Already Exists (No Work Needed)

- `accounts` table with `type = 'credit_card'`, `balance` (cents), `creditLimit` (cents), `interestRate` (real, APR decimal e.g. 0.1999)
- Accounts CRUD API (`GET/POST/PUT/DELETE /api/accounts`) — already converts interest rate to percentage and balance to dollars for client
- Pulse API already calculates minimum debt payments: `max(2% of balance, $10)` per card
- SimpleFIN sync already detects credit card accounts and syncs balances
- Balance stored as negative when customer owes (absolute value = amount owed)

---

## 4.1 Debt Overview API

**File:** `server/api/debt/overview.get.ts`

Returns all credit card accounts with calculated debt metrics.

**Response shape:**
```typescript
{
  totalDebt: number                  // dollars, sum of all CC balances owed
  totalMinPayment: number            // dollars, sum of all minimum payments
  totalCreditLimit: number           // dollars, sum of all credit limits
  totalUtilization: number           // percentage (0-100)
  monthlyInterestEstimate: number    // dollars, total interest accruing this month
  cards: Array<{
    id: string
    name: string
    balance: number                  // dollars (positive = owed)
    creditLimit: number | null       // dollars
    utilization: number | null       // percentage (0-100), null if no limit set
    interestRate: number             // APR percentage (e.g. 19.99)
    minimumPayment: number           // dollars, max(2% of balance, $10)
    monthlyInterest: number          // dollars, (balance × APR) / 12
    dailyInterest: number            // dollars, (balance × APR) / 365
  }>
}
```

**Implementation notes:**
- Query accounts where `type = 'credit_card'` and `userId = session user`
- Balance is stored negative for amounts owed — use `Math.abs()` for display
- Cards with zero balance still appear (paid off but not deleted)
- Minimum payment: `max(2% of balance, $10)`, consistent with pulse API formula
- Monthly interest: `(balance × APR) / 12`
- Daily interest: `(balance × APR) / 365`

**Checklist:**
- [ ] Create `server/api/debt/overview.get.ts`
- [ ] Auth via `requireUserSession(event)`
- [ ] Query credit card accounts for user
- [ ] Calculate per-card metrics (min payment, monthly/daily interest, utilization)
- [ ] Calculate aggregate totals
- [ ] Return shape above

---

## 4.2 Payoff Simulator API

**File:** `server/api/debt/simulate.post.ts`

Calculates payoff timeline given a monthly payment amount and optional strategy.

**Request body:**
```typescript
{
  monthlyPayment: number             // dollars, total monthly amount to put toward debt
  strategy: 'avalanche' | 'snowball' // default: 'avalanche'
}
```

**Response shape:**
```typescript
{
  strategy: string
  monthlyPayment: number             // dollars (echo back)
  totalMonths: number                // months to debt-free
  payoffDate: string                 // ISO date "2027-06"
  totalInterestPaid: number          // dollars over entire payoff period
  totalPaid: number                  // dollars (principal + interest)
  timeline: Array<{
    month: string                    // "2026-04"
    totalBalance: number             // dollars, remaining total debt at end of month
    payments: Array<{
      cardId: string
      cardName: string
      payment: number                // dollars paid to this card this month
      interestCharged: number        // dollars of interest this month
      principalPaid: number          // dollars that went to principal
      remainingBalance: number       // dollars left on this card
    }>
  }>
}
```

**Simulation logic:**

1. Fetch all credit card accounts with balance > 0
2. Sort by strategy:
   - **Avalanche**: highest APR first (mathematically optimal)
   - **Snowball**: lowest balance first (psychologically motivating)
3. Month-by-month simulation loop:
   a. Charge monthly interest on each card: `balance × (APR / 12)`
   b. Pay minimum payment on each card first
   c. Apply remaining budget to the priority card (per strategy sort)
   d. When a card hits $0, redirect its payment to the next card
   e. Record month's state in timeline
4. Cap simulation at 360 months (30 years) to prevent infinite loops
5. If `monthlyPayment` is less than total minimum payments, return error

**Checklist:**
- [ ] Create `server/api/debt/simulate.post.ts`
- [ ] Auth via `requireUserSession(event)`
- [ ] Validate `monthlyPayment >= total minimum payments`
- [ ] Implement avalanche sort (highest APR first)
- [ ] Implement snowball sort (lowest balance first)
- [ ] Month-by-month simulation loop with interest accrual
- [ ] Return timeline with per-card breakdown per month
- [ ] Cap at 360 months with appropriate message

---

## 4.3 Strategy Comparison API

**File:** `server/api/debt/compare.get.ts`

Returns side-by-side comparison of snowball vs avalanche for a given monthly payment.

**Query params:**
- `monthlyPayment` — dollars (required)

**Response shape:**
```typescript
{
  monthlyPayment: number
  avalanche: {
    totalMonths: number
    payoffDate: string
    totalInterestPaid: number
    totalPaid: number
  }
  snowball: {
    totalMonths: number
    payoffDate: string
    totalInterestPaid: number
    totalPaid: number
  }
  interestSaved: number              // dollars saved by using avalanche over snowball
  timeDifference: number             // months difference
  recommendation: 'avalanche' | 'snowball'  // always avalanche unless identical
}
```

**Implementation notes:**
- Internally calls the same simulation logic as 4.2 for both strategies
- Extract the simulation logic into a shared utility (`server/utils/debt-simulator.ts`)

**Checklist:**
- [ ] Create `server/utils/debt-simulator.ts` with shared simulation function
- [ ] Create `server/api/debt/compare.get.ts`
- [ ] Run simulation for both strategies
- [ ] Calculate deltas and recommendation
- [ ] Return comparison shape

---

## 4.4 Debt Page

**File:** `app/pages/debt.vue`

The credit card debt command center. This is the primary deliverable of Phase 4.

**Layout (top to bottom):**

1. **Debt Summary Header** — total debt, total minimum payment, total monthly interest
   - "You owe $4,230 across 2 cards"
   - "Minimum payments: $85/mo • Interest accruing: $67/mo"
   - Total credit utilization bar if limits are set

2. **Per-Card Breakdown** — card grid/list showing each credit card
   - Card name, balance, APR, credit limit
   - Utilization bar (balance / limit)
   - Monthly interest accruing on this card
   - Minimum payment for this card
   - Click to expand for more details or edit card settings

3. **Interest Ticker** — a real-time counter showing interest accumulating
   - Calculates per-second interest rate from daily interest
   - Subtle animation, always ticking up
   - "Interest accruing right now: $0.18/hour • $4.38/day • $67.12/month"
   - Makes the cost of debt visceral and motivating

4. **Payoff Simulator** — the interactive heart of the page
   - Slider (or number input) for monthly payment amount
     - Min: total minimum payments, Max: 3× total minimum payments (or total debt if small)
     - Default: current minimum payments
   - Strategy toggle: Avalanche vs Snowball (default avalanche)
   - Results display:
     - "Debt-free by: July 2027 (16 months)"
     - "Total interest paid: $804"
     - "Total paid: $5,034"
   - Side-by-side comparison view:
     - "Avalanche saves you $47 in interest and 1 month vs Snowball"
   - Payment order visualization: which cards get paid first under chosen strategy

5. **Payoff Timeline Chart** — line chart using `vue-chartjs`
   - X-axis: months, Y-axis: total remaining debt
   - Two lines if comparing: avalanche (solid) vs snowball (dashed)
   - Hover to see per-month breakdown

6. **Milestone Tracker** — debt payoff milestones
   - "10% paid off ✓" / "25% paid off — 3 months away"
   - Based on starting balance vs current balance
   - Celebratory styling for achieved milestones

7. **Empty State** — if no credit card accounts exist
   - "No credit cards tracked yet"
   - "Add a credit card account to start tracking debt"
   - Button to add account (links to account creation)

**Checklist:**
- [ ] Create `app/pages/debt.vue`
- [ ] Fetch from `/api/debt/overview` on mount
- [ ] Debt summary header with totals
- [ ] Per-card breakdown grid with utilization bars
- [ ] Interest ticker with per-second animation (requestAnimationFrame or setInterval)
- [ ] Payoff simulator with slider/input and strategy toggle
- [ ] Fetch from `/api/debt/simulate` on slider change (debounced, ~300ms)
- [ ] Strategy comparison section using `/api/debt/compare`
- [ ] Payoff timeline chart using `vue-chartjs` line chart
- [ ] Milestone tracker section
- [ ] Empty state for no credit cards
- [ ] Add route to app navigation/layout

---

## 4.5 Interest Ticker Component

**File:** `app/components/DebtInterestTicker.vue`

A standalone component for the real-time interest counter — extracted for reuse on dashboard.

**Props:**
- `dailyInterest: number` — total daily interest in dollars across all cards

**Behavior:**
- Calculates per-second rate: `dailyInterest / 86400`
- Uses `requestAnimationFrame` for smooth counter animation
- Displays running total since page load + rate breakdowns
- Format: shows cents accumulating in real-time
- Pauses when tab is not visible (use `document.hidden`)

**Display:**
```
Interest accumulating: $0.0023
$0.18/hour • $4.38/day • $67.12/month
```

**Checklist:**
- [ ] Create `app/components/DebtInterestTicker.vue`
- [ ] Accept `dailyInterest` prop
- [ ] requestAnimationFrame loop for smooth counter
- [ ] Pause on tab hidden, resume on visible
- [ ] Format with appropriate decimal places (4+ for real-time counter)
- [ ] Clean up animation frame on unmount

---

## 4.6 Debt Milestone Component

**File:** `app/components/DebtMilestones.vue`

Tracks and celebrates debt payoff progress.

**Props:**
- `totalDebt: number` — current total debt in dollars
- `highestEverDebt: number` — peak debt amount (for progress calculation)

**Implementation notes:**
- Since we don't track historical peak debt in the DB, we need a way to establish a baseline. Options:
  - **Option A (simpler):** Add `peakBalance` column to accounts table (set on first sync or manual entry, updated if balance increases)
  - **Option B (chosen):** Store peak debt as a user-level setting in a new `debtGoals` table

**For MVP, use Option A:** Add `peakBalance` integer column to accounts table.

**Schema change:**
```typescript
// Add to accounts table
peakBalance: integer('peak_balance')  // cents, highest recorded balance
```

**Milestone thresholds:** 10%, 25%, 50%, 75%, 90%, 100%

**Display:**
- Progress bar from peak to $0
- Completed milestones with checkmarks
- Next milestone with estimate: "25% paid off — ~2 months at current pace"
- Celebration animation/styling when a milestone is newly achieved

**Checklist:**
- [ ] Add `peakBalance` column to accounts schema
- [ ] Generate and apply migration
- [ ] Update account sync to set `peakBalance` if current balance exceeds it
- [ ] Update account creation to set `peakBalance` from initial balance
- [ ] Create `app/components/DebtMilestones.vue`
- [ ] Calculate progress: `(peakBalance - currentBalance) / peakBalance × 100`
- [ ] Render milestone steps with achieved/pending states
- [ ] Estimate time to next milestone based on recent payment velocity

---

## 4.7 Navigation and Dashboard Integration

**Updates to existing files.**

### Navigation
- Add "Debt" link to main app navigation (between Budget and Transactions, or after Budget)
- Only show if user has at least one credit card account (optional — could always show)

### Dashboard (`app/pages/index.vue`)
- Add a "Debt Snapshot" card below budget snapshot
- Shows: total debt, monthly interest, progress bar toward debt-free
- "View debt command center →" link
- Only renders if user has credit card debt > 0

### Pulse Number (`app/components/PulseNumber.vue`)
- Already shows `minDebtPayments` in breakdown
- Add a note under debt payments line: "across N cards" with link to debt page

**Checklist:**
- [ ] Add "Debt" to app layout navigation
- [ ] Add debt snapshot section to dashboard (conditional on CC accounts existing)
- [ ] Update PulseNumber breakdown to link debt payments to debt page

---

## 4.8 Debt Utilities

**File:** `server/utils/debt-simulator.ts`

Shared simulation logic used by both `/api/debt/simulate` and `/api/debt/compare`.

**Exported functions:**

```typescript
interface CardDebt {
  id: string
  name: string
  balance: number      // dollars (positive = owed)
  apr: number          // decimal (e.g. 0.1999)
  minimumPayment: number  // dollars
}

interface SimulationResult {
  totalMonths: number
  payoffDate: string
  totalInterestPaid: number
  totalPaid: number
  timeline: MonthSnapshot[]
}

function simulatePayoff(
  cards: CardDebt[],
  monthlyPayment: number,
  strategy: 'avalanche' | 'snowball'
): SimulationResult

function calculateMinimumPayment(balanceCents: number): number  // returns cents

function calculateMonthlyInterest(balanceDollars: number, apr: number): number
```

**Checklist:**
- [ ] Create `server/utils/debt-simulator.ts`
- [ ] Implement `simulatePayoff` with month-by-month loop
- [ ] Implement `calculateMinimumPayment` (reuse formula from pulse API)
- [ ] Implement `calculateMonthlyInterest`
- [ ] Handle edge cases: zero-balance cards, missing APR (treat as 0%), single card

---

## Build Order

Steps are ordered to deliver value incrementally and allow testing at each stage.

### Step 1: Schema Change + Debt Utilities (4.6 schema, 4.8)
Add `peakBalance` column, create shared simulation utilities. These are dependencies for everything else.

**Files created/modified:**
- `server/database/schema.ts` (add `peakBalance`)
- `server/utils/debt-simulator.ts`
- Migration generated and applied

### Step 2: Backend APIs (4.1, 4.2, 4.3)
Create all three API routes. Test with curl or the test suite.

**Files created:**
- `server/api/debt/overview.get.ts`
- `server/api/debt/simulate.post.ts`
- `server/api/debt/compare.get.ts`

### Step 3: Debt Page — Core View (4.4 sections 1-3)
Build the debt page with summary header, per-card breakdown, and interest ticker.

**Files created:**
- `app/pages/debt.vue`
- `app/components/DebtInterestTicker.vue`

### Step 4: Payoff Simulator UI (4.4 sections 4-5)
Add the interactive simulator with slider, strategy toggle, and timeline chart.

**Updated:**
- `app/pages/debt.vue` (add simulator section + chart)

### Step 5: Milestones (4.6)
Add milestone tracking component and wire peak balance updates.

**Files created:**
- `app/components/DebtMilestones.vue`

**Updated:**
- `server/utils/sync-engine.ts` (update peakBalance on sync)
- `app/pages/debt.vue` (add milestones section)

### Step 6: Navigation + Dashboard Integration (4.7)
Wire debt page into nav, add dashboard snapshot, update pulse breakdown.

**Updated:**
- App layout/navigation
- `app/pages/index.vue` (debt snapshot)
- `app/components/PulseNumber.vue` (link to debt page)

### Step 7: Testing + Polish
- [ ] Verify debt overview with mixed synced + manual credit card accounts
- [ ] Verify payoff simulation with single card (simple case)
- [ ] Verify payoff simulation with multiple cards (avalanche vs snowball ordering)
- [ ] Verify simulation with zero-APR card
- [ ] Verify strategy comparison deltas are correct
- [ ] Verify interest ticker animation and pause/resume on tab visibility
- [ ] Verify milestones calculate correctly from peakBalance
- [ ] Verify empty state when no credit cards exist
- [ ] Verify simulator handles edge case: payment < minimum payments (error)
- [ ] Verify simulator caps at 360 months
- [ ] Responsive layout check (mobile + desktop)

---

## Definition of Done (Phase 4)

- [ ] User can view all credit card debts with per-card metrics (balance, APR, interest, utilization)
- [ ] User can see real-time interest ticker making debt cost visceral
- [ ] User can simulate payoff timeline with adjustable monthly payment slider
- [ ] User can compare avalanche vs snowball strategies side-by-side
- [ ] User can see payoff timeline as a chart
- [ ] User can track debt payoff milestones (10%, 25%, 50%, 75%, 100%)
- [ ] Dashboard shows debt snapshot with progress
- [ ] Pulse breakdown links to debt page
- [ ] All API endpoints are auth-protected
- [ ] Works with both synced and manually-entered credit card accounts
- [ ] Empty state handles users with no credit cards gracefully

---

## Remaining MVP Roadmap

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
