# BudgetPulse - Phase 7 Implementation Plan

Last updated: 2026-03-09

---

## Prior Phase Status

- **Phase 1**: Complete — auth, accounts, transactions, categories, pulse number dashboard
- **Phase 2**: Complete — SimpleFIN bank sync, encryption, connection management, account mapping, sync engine, auto-categorization, cron job, settings UI, transaction indicators
- **Phase 3**: Complete — budget categories, monthly budget view, smart suggestions, budget setup flow, trend chart, dashboard integration, pulse budget status
- **Phase 4**: Complete — credit card debt command center, payoff simulator, strategy comparison, interest ticker, milestone tracking, dashboard debt snapshot
- **Phase 5**: Complete — savings buckets, allocation flow, progress tracking, milestone celebrations, dashboard integration
- **Phase 6**: Complete — subscription tracker, auto-detection, dashboard, annual cost view, zombie detection

---

## Phase 7 Goal

**Household/partner budgeting — invite flow, shared accounts, expense split rules, combined Pulse, and a dedicated household dashboard.**

Two users link into a household. Each keeps their own bank connections, personal accounts, and private spending. Shared accounts, categories, and savings buckets are visible to both. Transactions on shared accounts can be split (equal, custom %, mine, theirs). The Pulse number aggregates household data when applicable. No merging, no IOUs — just connected visibility.

---

## What Already Exists (No Schema Work Needed)

The database schema is **fully prepared** for households:

| Table | Household columns |
|---|---|
| `households` | Full table: `id`, `name`, `createdAt` |
| `users` | `householdId` FK, `role` enum (`owner` \| `partner`) |
| `accounts` | `householdId` FK, `visibility` enum (`shared` \| `private` \| `balance_only`) |
| `transactions` | `assignedTo` FK → users, `splitType` enum (`equal` \| `custom` \| `mine` \| `theirs`) |
| `categories` | `householdId` FK |
| `subscriptions` | `householdId` FK |
| `savingsBuckets` | `householdId` FK |

**No migrations needed.** All columns already exist from the initial schema.

### What's Missing

- `household_invitations` table (new migration needed for invite tokens)
- All household management API endpoints
- Household split rule defaults (new table or convention)
- Auth session does not include `householdId` or `role`
- `/api/auth/me` does not return household context
- Pulse calculation only queries the user's own accounts (not shared household accounts)
- No `/household` page
- No household section in settings
- No `useHousehold()` composable
- No `HouseholdSplit.vue` component
- No expense split UI on transactions
- Navigation has no household link

---

## 7.1 Database Migration — Invitation Tokens

**New table:** `household_invitations`

```typescript
// server/database/schema.ts — add after households table
export const householdInvitations = sqliteTable('household_invitations', {
  id: text('id').primaryKey(),
  householdId: text('household_id').notNull().references(() => households.id),
  invitedBy: text('invited_by').notNull().references(() => users.id),
  email: text('email').notNull(),           // email of the person being invited
  token: text('token').notNull().unique(),   // random token for the invite link
  status: text('status', { enum: ['pending', 'accepted', 'expired', 'revoked'] }).notNull().default('pending'),
  expiresAt: text('expires_at').notNull(),   // ISO datetime, 7 days from creation
  createdAt: text('created_at').notNull(),
})

export type HouseholdInvitation = typeof householdInvitations.$inferSelect
```

**New table:** `household_split_defaults`

```typescript
// Default split rules per category for the household
export const householdSplitDefaults = sqliteTable('household_split_defaults', {
  id: text('id').primaryKey(),
  householdId: text('household_id').notNull().references(() => households.id),
  categoryId: text('category_id').references(() => categories.id), // null = global default
  splitType: text('split_type', { enum: ['equal', 'custom', 'mine', 'theirs'] }).notNull().default('equal'),
  customPercentage: real('custom_percentage'), // owner's percentage when splitType = 'custom' (e.g. 0.6 = 60/40)
})

export type HouseholdSplitDefault = typeof householdSplitDefaults.$inferSelect
```

**Checklist:**
- [ ] Add `householdInvitations` table to schema
- [ ] Add `householdSplitDefaults` table to schema
- [ ] Export new types
- [ ] Run `npx drizzle-kit generate` to create migration
- [ ] Verify migration auto-runs on startup

---

## 7.2 Auth Session Extension

The auth session currently returns `{ id, name, email }`. Phase 7 needs household context.

### Update `AuthUser` interface

**File:** `app/composables/useAuth.ts`

```typescript
interface AuthUser {
  id: string
  name: string
  email: string
  householdId: string | null       // NEW
  householdName: string | null     // NEW
  role: 'owner' | 'partner'       // NEW
}
```

### Update auth endpoints to include household context

**Files to update:**
- `server/api/auth/register.post.ts` — on register, create a household for the user automatically
- `server/api/auth/login.post.ts` — include household fields in session and response
- `server/api/auth/me.get.ts` — include household fields in response

**Register flow change:**
1. Create user
2. Create household: `{ id: nanoid(), name: "${name}'s Budget", createdAt: now }`
3. Update user: set `householdId` and `role = 'owner'`
4. Set session with household context

**Login/me flow change:**
1. Query user with joined household name
2. Return `householdId`, `householdName`, `role` in response and session

**Checklist:**
- [ ] Extend `AuthUser` interface in `useAuth.ts`
- [ ] Update `register.post.ts` — create household on signup, set role to `owner`
- [ ] Update `login.post.ts` — join household name, include in session/response
- [ ] Update `me.get.ts` — join household name, include in response
- [ ] Existing users without a household: handle gracefully (null values)

---

## 7.3 Server Utilities

**File:** `server/utils/household.ts`

Shared helpers for household access control and data resolution, following the pattern from `server/utils/subscriptions.ts`.

**Exports:**

```typescript
// Fetch user's household with member list
async function getHouseholdWithMembers(db, householdId: string): Promise<{
  household: Household
  members: Array<{ id: string; name: string; email: string; role: string; createdAt: string }>
}>

// Get all account IDs accessible to a user (own + shared household accounts)
async function getAccessibleAccountIds(db, userId: string, householdId: string | null): Promise<string[]>

// Get accessible checking accounts for Pulse calculation
async function getAccessibleCheckingAccounts(db, userId: string, householdId: string | null): Promise<Account[]>

// Check if user can access a specific account (owns it, or household shared/balance_only)
async function canAccessAccount(db, userId: string, accountId: string): Promise<{ canView: boolean; canViewTransactions: boolean; isOwner: boolean }>

// Validate that a user is the household owner (for admin operations)
async function requireHouseholdOwner(db, userId: string, householdId: string): Promise<void>

// Serialize household for API response
function serializeHousehold(household: Household, members: Member[]): HouseholdResponse
```

**Response types:**

```typescript
interface HouseholdResponse {
  id: string
  name: string
  members: Array<{
    id: string
    name: string
    email: string
    role: 'owner' | 'partner'
    createdAt: string
  }>
  createdAt: string
}

interface HouseholdMemberResponse {
  id: string
  name: string
  email: string
  role: 'owner' | 'partner'
  createdAt: string
}
```

**Checklist:**
- [ ] Create `server/utils/household.ts`
- [ ] `getHouseholdWithMembers()` — query household + users where householdId matches
- [ ] `getAccessibleAccountIds()` — user's accounts + household shared/balance_only accounts
- [ ] `getAccessibleCheckingAccounts()` — for Pulse, only checking accounts the user can see
- [ ] `canAccessAccount()` — ownership or household visibility check
- [ ] `requireHouseholdOwner()` — throws 403 if user is not owner
- [ ] `serializeHousehold()` — format for API response

---

## 7.4 Household Management API

### `GET /api/household` — Get current household

**File:** `server/api/household/index.get.ts`

Returns the user's household with member list. Returns `null` if user has no household.

**Response:**
```typescript
{
  household: HouseholdResponse | null
  splitDefaults: Array<{
    categoryId: string | null
    categoryName: string | null
    splitType: 'equal' | 'custom' | 'mine' | 'theirs'
    customPercentage: number | null
  }>
}
```

**Checklist:**
- [ ] Create `server/api/household/index.get.ts`
- [ ] Auth via `requireUserSession(event)`
- [ ] Fetch user's household and members
- [ ] Fetch split defaults
- [ ] Return null if no household

---

### `PUT /api/household` — Update household name

**File:** `server/api/household/index.put.ts`

Owner-only. Updates the household name.

**Request body:** `{ name: string }`

**Checklist:**
- [ ] Create `server/api/household/index.put.ts`
- [ ] Verify user is household owner
- [ ] Validate name non-empty
- [ ] Update household name
- [ ] Return updated household

---

### `POST /api/household/invite` — Invite a partner

**File:** `server/api/household/invite.post.ts`

Owner-only. Creates an invitation for an email address.

**Request body:** `{ email: string }`

**Implementation notes:**
- Validate email format
- Check that the invited email is not already in the household
- Check that the household doesn't already have 2 members (max 2 for now)
- Generate a secure random token (`nanoid(32)`)
- Set expiration to 7 days from now
- Insert into `householdInvitations`
- Return the invite token/link (the frontend will display it — no email sending for self-hosted)

**Response:**
```typescript
{
  invitation: {
    id: string
    email: string
    token: string
    expiresAt: string
    inviteUrl: string  // e.g., "/join?token=abc123"
  }
}
```

**Checklist:**
- [ ] Create `server/api/household/invite.post.ts`
- [ ] Verify user is household owner
- [ ] Validate email, check household member count
- [ ] Check no pending invite for same email
- [ ] Generate token, set expiry
- [ ] Insert invitation record
- [ ] Return invite details with URL

---

### `GET /api/household/invitations` — List pending invitations

**File:** `server/api/household/invitations.get.ts`

Owner-only. Returns all pending invitations for the household.

**Checklist:**
- [ ] Create `server/api/household/invitations.get.ts`
- [ ] Verify user is household owner
- [ ] Return pending invitations with status

---

### `DELETE /api/household/invitations/[id]` — Revoke an invitation

**File:** `server/api/household/invitations/[id].delete.ts`

Owner-only. Revokes a pending invitation.

**Checklist:**
- [ ] Create `server/api/household/invitations/[id].delete.ts`
- [ ] Verify ownership
- [ ] Set status to `revoked`

---

### `POST /api/household/join` — Accept an invitation

**File:** `server/api/household/join.post.ts`

Any authenticated user. Joins a household via invite token.

**Request body:** `{ token: string }`

**Implementation notes:**
- Look up invitation by token
- Verify `status = 'pending'` and not expired
- Verify the authenticated user's email matches the invitation email
- If user already has a different household, reject (must leave first)
- Update user: set `householdId`, `role = 'partner'`
- Update invitation: set `status = 'accepted'`
- Update session with new household context

**Checklist:**
- [ ] Create `server/api/household/join.post.ts`
- [ ] Validate token, check expiry
- [ ] Verify email match
- [ ] Check user not already in another household
- [ ] Update user with householdId + role
- [ ] Mark invitation as accepted
- [ ] Update session
- [ ] Return household details

---

### `POST /api/household/leave` — Leave household

**File:** `server/api/household/leave.post.ts`

Partner-only. Leaves the current household.

**Implementation notes:**
- Only partners can leave (owner must transfer ownership or dissolve)
- Set user's `householdId = null`, `role = 'owner'`
- Create a new personal household for the leaving user
- Move personal accounts (visibility = private) to new household or keep them unlinked
- Shared categories/subscriptions/savings remain with the household

**Checklist:**
- [ ] Create `server/api/household/leave.post.ts`
- [ ] Verify user is a partner (not owner)
- [ ] Remove user from household
- [ ] Create new personal household for the user
- [ ] Update user's householdId and role
- [ ] Update session
- [ ] Return success

---

### `DELETE /api/household/members/[userId]` — Remove a member

**File:** `server/api/household/members/[userId].delete.ts`

Owner-only. Removes a partner from the household.

**Implementation notes:**
- Same logic as leave but initiated by owner
- Cannot remove self (owner)

**Checklist:**
- [ ] Create `server/api/household/members/[userId].delete.ts`
- [ ] Verify requester is owner
- [ ] Verify target is partner (not owner)
- [ ] Remove partner from household
- [ ] Create new personal household for removed user

---

## 7.5 Split Default Rules API

### `GET /api/household/splits` — Get split defaults

**File:** `server/api/household/splits/index.get.ts`

Returns split default rules for the household, with category names joined.

**Checklist:**
- [ ] Create endpoint
- [ ] Return global default + per-category overrides

---

### `PUT /api/household/splits` — Update split defaults

**File:** `server/api/household/splits/index.put.ts`

Owner-only. Sets the global default split and/or per-category split rules.

**Request body:**
```typescript
{
  globalDefault: {
    splitType: 'equal' | 'custom' | 'mine' | 'theirs'
    customPercentage?: number  // 0-1, owner's share
  }
  categoryOverrides: Array<{
    categoryId: string
    splitType: 'equal' | 'custom' | 'mine' | 'theirs'
    customPercentage?: number
  }>
}
```

**Checklist:**
- [ ] Create endpoint
- [ ] Verify user is household owner
- [ ] Upsert global default (categoryId = null)
- [ ] Upsert per-category overrides
- [ ] Return updated split defaults

---

## 7.6 Account Visibility API

### `PUT /api/accounts/[id]/visibility` — Change account visibility

**File:** `server/api/accounts/[id]/visibility.put.ts`

Owner of the account. Changes visibility between `private`, `shared`, and `balance_only`.

**Request body:** `{ visibility: 'shared' | 'private' | 'balance_only' }`

**Implementation notes:**
- Only the account owner can change visibility
- When changing to `shared`, set `householdId` on the account to the user's householdId
- When changing to `private`, set `householdId` to null
- When changing to `balance_only`, set `householdId` to user's householdId

**Checklist:**
- [ ] Create `server/api/accounts/[id]/visibility.put.ts`
- [ ] Verify account ownership
- [ ] Validate visibility value
- [ ] Update visibility + householdId accordingly
- [ ] Return updated account

---

## 7.7 Transaction Split Assignment

### `PUT /api/transactions/[id]/split` — Set split on a transaction

**File:** `server/api/transactions/[id]/split.put.ts`

Sets the split type and assignment for a transaction on a shared account.

**Request body:**
```typescript
{
  splitType: 'equal' | 'custom' | 'mine' | 'theirs'
  assignedTo?: string   // userId, required when splitType is 'mine' or 'theirs'
}
```

**Implementation notes:**
- Verify transaction is on a shared account
- `equal` — both share equally (no assignedTo needed)
- `custom` — uses household split default percentage for the category
- `mine` — the authenticated user bears the full cost
- `theirs` — the partner bears the full cost
- `assignedTo` is set based on splitType and who's making the request

**Checklist:**
- [ ] Create `server/api/transactions/[id]/split.put.ts`
- [ ] Verify user has access to the transaction's account
- [ ] Validate splitType
- [ ] Set assignedTo appropriately
- [ ] Return updated transaction

---

## 7.8 Household Summary API

### `GET /api/household/summary` — Dashboard summary

**File:** `server/api/household/summary.get.ts`

Returns aggregate household data for the dashboard.

**Response:**
```typescript
{
  combinedPulse: number             // aggregate pulse across shared accounts
  members: Array<{
    id: string
    name: string
    personalPulse: number           // individual pulse
  }>
  sharedAccountCount: number
  sharedExpensesThisMonth: {
    total: number                   // total shared expenses
    byMember: Array<{
      userId: string
      name: string
      amount: number                // what this member covered
    }>
    difference: number              // positive = owner paid more
  }
  sharedBudgetStatus: {
    totalBudgeted: number
    totalSpent: number
    percentUsed: number
  }
}
```

**Checklist:**
- [ ] Create `server/api/household/summary.get.ts`
- [ ] Calculate combined pulse from shared checking accounts
- [ ] Calculate per-member personal pulse
- [ ] Sum shared expenses this month by member
- [ ] Calculate shared budget spending
- [ ] Return formatted response

---

## 7.9 Pulse Calculation Update

**File:** `server/api/pulse.get.ts`

The Pulse currently only queries the user's own accounts. For household members, it should include shared checking account balances.

**Changes:**
1. Fetch `dbUser` to get `householdId`
2. If `householdId` exists, query checking accounts where:
   - `userId = dbUser.id` (own accounts), OR
   - `householdId = dbUser.householdId AND visibility IN ('shared', 'balance_only')`
3. Same for credit cards, pending transactions, recurring expenses — include shared account data
4. Savings buckets: include household shared buckets
5. Add a `householdContext` flag to the response indicating shared data is included

**Updated response (additions):**
```typescript
{
  pulse: number,
  isHousehold: boolean,       // NEW — true if household data is included
  breakdown: {
    // ... existing fields ...
    sharedCheckingBalance: number,  // NEW — portion from shared accounts
  }
}
```

**Checklist:**
- [ ] Update checking accounts query to include shared household accounts
- [ ] Update credit cards query to include shared household cards
- [ ] Update recurring expenses query to include shared account bills
- [ ] Update pending transactions query to include shared account pending
- [ ] Update savings buckets query to include household shared buckets
- [ ] Add `isHousehold` flag to response
- [ ] Add `sharedCheckingBalance` to breakdown

---

## 7.10 Update Existing Endpoints for Household Awareness

Several existing endpoints need to be updated to respect household context.

### Accounts (`server/api/accounts/index.get.ts`)

Already partially household-aware. Verify it:
- Returns shared/balance_only accounts from household partners
- Does NOT return private accounts from partners
- For `balance_only` accounts, transactions should be excluded (handle on frontend or add flag)

**Checklist:**
- [ ] Verify accounts GET includes household shared + balance_only
- [ ] Add `ownerName` to account response for household accounts
- [ ] Add `isOwn` boolean to response (true if user owns the account)

### Transactions (`server/api/transactions/index.get.ts`)

- Include transactions from shared household accounts
- Exclude transactions from `balance_only` accounts (partner can see balance, not transactions)
- Include `assignedTo` user name in response
- Include `splitType` in response

**Checklist:**
- [ ] Update transactions GET to include shared account transactions
- [ ] Exclude `balance_only` account transactions for non-owners
- [ ] Add `assignedToName` to response
- [ ] Add `splitType` to response

### Categories (`server/api/categories/`)

Already household-aware. Verify:
- User sees own categories + household shared categories
- Household categories show for both members

**Checklist:**
- [ ] Verify categories include household categories
- [ ] Allow owner to set `householdId` when creating/editing categories
- [ ] Add `isHousehold` flag to category response

### Subscriptions + Savings

- Show household-shared subscriptions/savings to both members
- Allow creating shared subscriptions/savings (with `householdId`)

**Checklist:**
- [ ] Update subscriptions GET to include household shared
- [ ] Update savings GET to include household shared
- [ ] Allow setting `householdId` on create/edit for shared items

---

## 7.11 `useHousehold()` Composable

**File:** `app/composables/useHousehold.ts`

```typescript
export function useHousehold() {
  const household = ref<HouseholdResponse | null>(null)
  const members = ref<HouseholdMemberResponse[]>([])
  const splitDefaults = ref<SplitDefault[]>([])
  const pending = ref(false)

  async function fetchHousehold()
  async function updateName(name: string)
  async function invitePartner(email: string): Promise<{ token: string; inviteUrl: string }>
  async function revokeInvitation(id: string)
  async function removeMember(userId: string)
  async function leaveHousehold()
  async function updateSplitDefaults(defaults: SplitDefaultInput)

  const isOwner = computed(() => /* check auth user role */)
  const hasPartner = computed(() => members.value.length > 1)
  const partner = computed(() => /* find the other member */)

  return {
    household, members, splitDefaults, pending,
    fetchHousehold, updateName, invitePartner, revokeInvitation,
    removeMember, leaveHousehold, updateSplitDefaults,
    isOwner, hasPartner, partner,
  }
}
```

**Checklist:**
- [ ] Create `app/composables/useHousehold.ts`
- [ ] Implement all CRUD operations via `$fetch`
- [ ] Computed properties for isOwner, hasPartner, partner
- [ ] Error handling with toast notifications

---

## 7.12 Household Settings Section

**File:** `app/pages/settings.vue` (add section)

Add a "Household" section to the existing settings page.

### Layout:

```
┌──────────────────────────────────────────────────────┐
│  Household                                            │
│                                                       │
│  Household Name: [Guillaume's Budget] [Save]          │
│  Your Role: Owner                                     │
│                                                       │
│  Members                                              │
│  ┌─────────────────────────────────────────────────┐  │
│  │ Guillaume (you)    owner    Mar 2026            │  │
│  │ Sarah              partner  Mar 2026  [Remove]  │  │
│  └─────────────────────────────────────────────────┘  │
│                                                       │
│  [Invite Partner]                                     │
│                                                       │
│  Pending Invitations                                  │
│  ┌─────────────────────────────────────────────────┐  │
│  │ sarah@email.com   Pending   Expires Mar 16      │  │
│  │                              [Copy Link] [Revoke]│  │
│  └─────────────────────────────────────────────────┘  │
│                                                       │
│  Account Visibility                                   │
│  ┌─────────────────────────────────────────────────┐  │
│  │ Tangerine Chequing    [Shared ▾]               │  │
│  │ CIBC Visa             [Private ▾]              │  │
│  │ Savings Account       [Balance Only ▾]         │  │
│  └─────────────────────────────────────────────────┘  │
│                                                       │
│  Split Defaults                                       │
│  ┌─────────────────────────────────────────────────┐  │
│  │ Default:     [Equal ▾]                         │  │
│  │ Groceries:   [60/40 ▾]  Owner: 60%            │  │
│  │ Rent:        [Custom ▾] Owner: 70%            │  │
│  └─────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────┘
```

**Interactions:**
- Edit household name → PUT `/api/household`
- Invite partner → modal with email input → POST `/api/household/invite` → show invite link to copy
- Remove member → confirmation dialog → DELETE `/api/household/members/[userId]`
- Change account visibility → dropdown → PUT `/api/accounts/[id]/visibility`
- Update split defaults → dropdowns + percentage inputs → PUT `/api/household/splits`
- Revoke invitation → DELETE `/api/household/invitations/[id]`

**Checklist:**
- [ ] Add household section to `settings.vue`
- [ ] Household name edit (owner only)
- [ ] Members table with remove action (owner only)
- [ ] Invite partner modal with email input
- [ ] Display invite link/token for copying (self-hosted, no email)
- [ ] Pending invitations list with copy link + revoke
- [ ] Account visibility dropdown per account
- [ ] Split defaults section with global default + per-category overrides
- [ ] Conditionally show remove/invite only to owner
- [ ] Partner sees "Leave Household" button instead

---

## 7.13 Join Household Page

**File:** `app/pages/join.vue`

A page at `/join?token=xxx` where a user accepts a household invitation.

**Flow:**
1. User receives invite link from partner (copy/paste, not email)
2. Opens `/join?token=xxx`
3. If not logged in → redirect to `/login?redirect=/join?token=xxx`
4. If logged in → show invitation details: "Guillaume invited you to join **Guillaume's Budget**"
5. "Accept Invitation" button → POST `/api/household/join`
6. On success → redirect to `/` with toast "You've joined Guillaume's Budget!"
7. If token is expired/invalid → show error state

**Checklist:**
- [ ] Create `app/pages/join.vue`
- [ ] Read token from query params
- [ ] Show invitation details (fetch from a validate endpoint or show after accept attempt)
- [ ] Accept button → POST join
- [ ] Handle expired/invalid tokens gracefully
- [ ] Redirect to dashboard on success
- [ ] Handle already-in-household case

---

## 7.14 Household Dashboard Page

**File:** `app/pages/household.vue`

A dedicated page showing the combined household financial picture.

### Layout (top to bottom):

#### 1. Household Header
- Household name
- Member avatars/names side by side

#### 2. Combined Pulse
- Large number: "Together you can spend **$1,240**"
- Side-by-side individual pulses: "Guillaume: $820" | "Sarah: $420"

#### 3. Shared Expense Summary (This Month)
- Total shared expenses this month
- Per-member contribution bar chart:
  ```
  Guillaume  ████████████████░░░░  $1,450 (55%)
  Sarah      ████████████░░░░░░░░  $1,200 (45%)
  ```
- Difference callout: "Guillaume covered $250 more in shared expenses"
- Note: This is informational, not a debt tracker

#### 4. Shared Budget Categories
- Grid of shared (household) budget categories
- Each shows: category name, spent / budgeted, progress bar
- Combined spending from both members

#### 5. Shared Accounts Overview
- Cards for each shared account with balances
- `balance_only` accounts show balance but no transaction details

#### 6. Shared Savings Goals
- Household savings buckets both members are contributing to
- Progress bars, ETAs

**Checklist:**
- [ ] Create `app/pages/household.vue`
- [ ] Fetch from `/api/household/summary`
- [ ] Combined pulse display
- [ ] Individual pulse side-by-side
- [ ] Shared expense contribution breakdown
- [ ] Shared budget category grid
- [ ] Shared accounts overview
- [ ] Shared savings goals
- [ ] Empty state if no partner yet (CTA to invite)
- [ ] Empty state if no shared accounts (CTA to share accounts in settings)

---

## 7.15 HouseholdSplit Component

**File:** `app/components/HouseholdSplit.vue`

A compact component shown on transaction rows for shared account transactions. Allows quick split assignment.

**Props:**
```typescript
{
  transactionId: string
  currentSplitType: 'equal' | 'custom' | 'mine' | 'theirs' | null
  amount: number  // dollars, for display
}
```

**Display:**
```
[50/50] [Mine] [Theirs] [Custom]  — toggle buttons, selected state highlighted
```

Or for compact view on transaction list:
```
Split: 50/50 ▾  — dropdown
```

**Emits:** `update:splitType` with the new split value

**Checklist:**
- [ ] Create `app/components/HouseholdSplit.vue`
- [ ] Toggle buttons or dropdown for split type
- [ ] Emit update on selection
- [ ] Visual indicator of current selection
- [ ] Only show when transaction is on a shared account

---

## 7.16 Transaction List Update

**File:** `app/pages/transactions.vue`

Update the transactions page to show household context.

**Changes:**
- Add split indicator column/badge for shared account transactions
- Show which member the transaction is assigned to
- Add `HouseholdSplit` component for quick split changes
- Filter: add "Shared" / "Personal" / "All" toggle
- Show account owner name for partner's shared accounts

**Checklist:**
- [ ] Add split type badge/indicator to transaction rows
- [ ] Add assignedTo name display
- [ ] Integrate `HouseholdSplit` component
- [ ] Add shared/personal filter toggle
- [ ] Show account owner name for non-own shared accounts

---

## 7.17 Navigation + Dashboard Integration

### Navigation

**File:** `app/layouts/default.vue`

Add "Household" link to nav, positioned after Subscriptions:
```typescript
{ label: 'Household', to: '/household', icon: 'i-heroicons-user-group' }
```

Only show when user has a household with a partner (or always show with an empty state).

**Optional enhancement:** Show partner's avatar/initial in the sidebar user section.

### Dashboard Integration

**File:** `app/pages/index.vue`

Add a household snapshot section when user has a partner:

- "Household" header with link to `/household`
- Combined pulse number (smaller, below main pulse)
- Shared expense summary: "Shared expenses: $2,650 this month"
- Quick stat: "Guillaume covered 55% of shared expenses"
- Link: "View household details →"

**Checklist:**
- [ ] Add "Household" nav link to `default.vue`
- [ ] Conditionally show based on `hasPartner` from `useAuth`
- [ ] Add household snapshot to dashboard `index.vue`
- [ ] Show combined pulse
- [ ] Show shared expense split summary
- [ ] Link to household page

---

## Build Order

Steps ordered for incremental delivery and testability.

### Step 1: Schema + Migration (7.1)
Add invitation and split default tables. Generate migration.

**Files created/modified:**
- `server/database/schema.ts`
- `server/database/migrations/` (new migration)

### Step 2: Auth Extension (7.2)
Update session to include household context. Create household on registration.

**Files modified:**
- `app/composables/useAuth.ts`
- `server/api/auth/register.post.ts`
- `server/api/auth/login.post.ts`
- `server/api/auth/me.get.ts`

### Step 3: Server Utilities (7.3)
Create household helper functions.

**Files created:**
- `server/utils/household.ts`

### Step 4: Household Management APIs (7.4)
Create all household CRUD + invite/join endpoints.

**Files created:**
- `server/api/household/index.get.ts`
- `server/api/household/index.put.ts`
- `server/api/household/invite.post.ts`
- `server/api/household/invitations.get.ts`
- `server/api/household/invitations/[id].delete.ts`
- `server/api/household/join.post.ts`
- `server/api/household/leave.post.ts`
- `server/api/household/members/[userId].delete.ts`

### Step 5: Split + Visibility APIs (7.5, 7.6, 7.7)
Create split defaults, account visibility, and transaction split endpoints.

**Files created:**
- `server/api/household/splits/index.get.ts`
- `server/api/household/splits/index.put.ts`
- `server/api/accounts/[id]/visibility.put.ts`
- `server/api/transactions/[id]/split.put.ts`

### Step 6: Household Summary API (7.8)
Create the aggregate summary endpoint for the dashboard.

**Files created:**
- `server/api/household/summary.get.ts`

### Step 7: Pulse Update (7.9)
Update pulse calculation to include shared household accounts.

**Files modified:**
- `server/api/pulse.get.ts`

### Step 8: Update Existing Endpoints (7.10)
Make accounts, transactions, categories, subscriptions, and savings household-aware.

**Files modified:**
- `server/api/accounts/index.get.ts`
- `server/api/transactions/index.get.ts`
- `server/api/categories/` (verify)
- `server/api/subscriptions/` (verify)
- `server/api/savings/` (verify)

### Step 9: Composable (7.11)
Create `useHousehold()` composable.

**Files created:**
- `app/composables/useHousehold.ts`

### Step 10: Settings UI (7.12)
Add household section to settings page.

**Files modified:**
- `app/pages/settings.vue`

### Step 11: Join Page (7.13)
Create the invite acceptance page.

**Files created:**
- `app/pages/join.vue`

### Step 12: Household Page (7.14)
Build the dedicated household dashboard.

**Files created:**
- `app/pages/household.vue`

### Step 13: Split Component + Transaction Updates (7.15, 7.16)
Build the split component and update transactions page.

**Files created:**
- `app/components/HouseholdSplit.vue`

**Files modified:**
- `app/pages/transactions.vue`

### Step 14: Navigation + Dashboard (7.17)
Wire everything into nav and dashboard.

**Files modified:**
- `app/layouts/default.vue`
- `app/pages/index.vue`

### Step 15: Testing + Polish
- [ ] Register a new user → verify household auto-created
- [ ] Create invite → verify token generated and link works
- [ ] Register second user → accept invite → verify they join the household
- [ ] Set account visibility to shared → verify partner sees it
- [ ] Set account visibility to balance_only → verify partner sees balance but not transactions
- [ ] Set account visibility to private → verify partner cannot see it
- [ ] Set split defaults (global + per-category) → verify they apply
- [ ] Split a transaction (equal/mine/theirs/custom) → verify assignment updates
- [ ] Verify combined pulse includes shared accounts
- [ ] Verify individual pulse only includes own + shared accounts
- [ ] Verify household page shows combined data
- [ ] Verify shared expense contribution breakdown is accurate
- [ ] Verify shared budget categories show combined spending
- [ ] Verify household nav link appears only when partner exists
- [ ] Verify dashboard household snapshot shows correctly
- [ ] Test partner leaving household → verify clean separation
- [ ] Test owner removing partner → verify clean separation
- [ ] Verify revoke invitation works
- [ ] Verify expired invitation cannot be accepted
- [ ] Verify household name can be updated by owner only
- [ ] Responsive layout check (mobile + desktop)
- [ ] Verify existing functionality (solo user) still works without household partner

---

## Definition of Done (Phase 7)

- [ ] Owner can invite a partner via email + shareable link
- [ ] Partner can accept invitation and join the household
- [ ] Both members see shared accounts (respecting visibility settings)
- [ ] Account visibility can be set to shared / private / balance_only
- [ ] Transactions on shared accounts can be split (equal / custom / mine / theirs)
- [ ] Split defaults can be set globally and per-category
- [ ] Combined Pulse aggregates shared account data
- [ ] Individual Pulse still reflects personal finances
- [ ] Household page shows combined financial picture
- [ ] Shared expense contribution breakdown is visible (informational, no IOUs)
- [ ] Shared budget categories show combined spending
- [ ] Owner can remove partner; partner can leave
- [ ] Household context visible in dashboard snapshot
- [ ] Navigation includes household link when partner exists
- [ ] Settings page includes household management section
- [ ] All API endpoints are auth-protected with proper access control
- [ ] Solo users (no partner) experience no regressions

---

## Remaining MVP Roadmap

### Phase 8
- LLM-powered transaction categorization (see below)

### Phase 9
- Impulse check widget and recurring detection polish

### Phase 10
- Monthly debrief, polish pass, and Docker finalization

---

# Phase 8 — LLM-Powered Transaction Categorization

**Goal:** Use a local or self-hosted LLM (Ollama by default, any OpenAI-compatible API as fallback) to propose categories for uncategorized transactions. The user reviews suggestions and accepts or rejects them in bulk.

The server makes the HTTP call to the LLM — no client-side API keys, no CORS issues, and Ollama on the local network is reachable from the server.

---

## 8.1 LLM Provider Abstraction

A single configurable provider supports both Ollama and any OpenAI-compatible API by sharing the same chat completions interface. Configuration lives in `runtimeConfig` (env vars), not the database.

### Environment variables

```env
# LLM provider endpoint — defaults to local Ollama
NUXT_LLM_BASE_URL=http://localhost:11434   # Ollama | https://api.openai.com | any compatible
NUXT_LLM_MODEL=llama3.2                   # any model name available on the endpoint
NUXT_LLM_API_KEY=                          # optional, leave empty for Ollama
NUXT_LLM_ENABLED=true                     # feature flag — disable to hide UI entirely
```

### `nuxt.config.ts` additions

```typescript
runtimeConfig: {
  llmBaseUrl: process.env.NUXT_LLM_BASE_URL ?? 'http://localhost:11434',
  llmModel: process.env.NUXT_LLM_MODEL ?? 'llama3.2',
  llmApiKey: process.env.NUXT_LLM_API_KEY ?? '',
  public: {
    llmEnabled: process.env.NUXT_LLM_ENABLED !== 'false',
  }
}
```

### `server/utils/llm.ts`

Thin wrapper that normalises Ollama and OpenAI-compatible endpoints into one `chatCompletion()` call.

```typescript
interface LLMMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

interface LLMResponse {
  content: string           // raw text response from the model
  model: string
  finishReason: string
}

// Detects whether baseUrl points to Ollama (/api/chat) or an OpenAI-compatible
// endpoint (/v1/chat/completions) and calls accordingly.
export async function chatCompletion(messages: LLMMessage[]): Promise<LLMResponse>

// Convenience: call chatCompletion and JSON.parse the response,
// retrying once if the model returns malformed JSON.
export async function jsonCompletion<T>(messages: LLMMessage[]): Promise<T>
```

**Detection logic:**
- If `llmBaseUrl` contains `11434` or ends in a path without `/v1` → treat as Ollama → POST to `{baseUrl}/api/chat`
- Otherwise → treat as OpenAI-compatible → POST to `{baseUrl}/v1/chat/completions`
- Both use the same `messages` array; the wrapper handles response shape differences

**Checklist:**
- [ ] Create `server/utils/llm.ts`
- [ ] `chatCompletion()` — auto-detect Ollama vs OpenAI-compatible, call with `$fetch`
- [ ] Map Ollama `{ message: { content } }` and OpenAI `{ choices[0].message.content }` to unified `LLMResponse`
- [ ] `jsonCompletion()` — parse JSON, retry once on parse failure with an "output JSON only" reminder
- [ ] Throw a meaningful error if the endpoint is unreachable (e.g. `LLM_UNAVAILABLE`)

---

## 8.2 Categorization Prompt Design

The LLM receives the user's category list plus a batch of uncategorized transactions and returns a JSON array of suggestions.

### System prompt

```
You are a personal finance assistant. Your job is to assign categories to bank transactions.

You will receive:
1. A list of available categories (id and name)
2. A list of transactions (id, description, amount in cents, date)

Respond with a JSON array only — no explanation, no markdown, no extra text.
Each element: { "transactionId": "...", "categoryId": "...", "confidence": 0.0–1.0, "reason": "one short sentence" }

Rules:
- Only use categoryId values from the provided list.
- If no category fits, omit that transaction from the output.
- confidence: 0.9+ = very sure, 0.6–0.9 = likely, below 0.6 = uncertain.
```

### User prompt

```
Categories:
{{categories as JSON array}}

Transactions:
{{transactions as JSON array}}
```

### Batch size

Send at most **25 transactions per request** to stay within typical context windows and keep latency reasonable.

---

## 8.3 Database — Suggestion Storage

Suggestions are stored temporarily so the user can review them without the LLM being called again. Accepted suggestions become real category assignments. Rejected or ignored suggestions are cleaned up.

### New table: `category_suggestions`

```typescript
// server/database/schema.ts
export const categorySuggestions = sqliteTable('category_suggestions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  transactionId: text('transaction_id').notNull().references(() => transactions.id),
  categoryId: text('category_id').notNull().references(() => categories.id),
  confidence: real('confidence').notNull(),     // 0.0 – 1.0
  reason: text('reason'),                       // short explanation from the LLM
  status: text('status', {
    enum: ['pending', 'accepted', 'rejected'],
  }).notNull().default('pending'),
  model: text('model').notNull(),               // e.g. "llama3.2" — for auditing
  createdAt: text('created_at').notNull(),
})

export type CategorySuggestion = typeof categorySuggestions.$inferSelect
```

**Checklist:**
- [ ] Add `categorySuggestions` table to schema
- [ ] Export `CategorySuggestion` type
- [ ] Run `npx drizzle-kit generate` + verify auto-migration

---

## 8.4 Server API Endpoints

### `POST /api/categorize/suggest` — Generate suggestions

**File:** `server/api/categorize/suggest.post.ts`

Fetches the user's uncategorized transactions (up to 25), calls the LLM, stores results.

**Request body:** `{ limit?: number }` (default 25, max 25)

**Implementation:**
1. Auth via `requireUserSession(event)`
2. Query transactions where `categoryId IS NULL` for the user's accounts, newest first, limited to `limit`
3. Query all user categories
4. If no uncategorized transactions → return `{ suggestions: [], skipped: 0 }`
5. Build system + user prompts, call `jsonCompletion()`
6. Validate each item: `transactionId` exists in the fetched set, `categoryId` exists in categories, `confidence` is a number
7. Delete any existing `pending` suggestions for those transaction IDs (fresh run)
8. Insert validated suggestions with `status = 'pending'`
9. Return the suggestions with transaction and category details joined

**Response:**
```typescript
{
  suggestions: Array<{
    id: string                  // suggestion id
    transactionId: string
    transactionDescription: string
    transactionAmount: number   // cents
    transactionDate: string
    categoryId: string
    categoryName: string
    confidence: number
    reason: string
    status: 'pending'
  }>
  uncategorizedRemaining: number  // how many are left after this batch
  model: string
}
```

**Error cases:**
- LLM unreachable → `503 { error: 'LLM_UNAVAILABLE', message: '...' }`
- LLM returns invalid JSON after retry → `502 { error: 'LLM_PARSE_ERROR' }`
- No categories configured → `400 { error: 'NO_CATEGORIES' }`

**Checklist:**
- [ ] Create `server/api/categorize/suggest.post.ts`
- [ ] Query uncategorized transactions with account join (to filter by userId)
- [ ] Query user categories
- [ ] Call `jsonCompletion()` from `server/utils/llm.ts`
- [ ] Validate LLM output (check IDs, confidence range, required fields)
- [ ] Upsert suggestions (delete pending for same txn IDs, insert new)
- [ ] Return enriched suggestion list + `uncategorizedRemaining`
- [ ] Return proper error codes for LLM failures

---

### `GET /api/categorize/suggestions` — List pending suggestions

**File:** `server/api/categorize/suggestions.get.ts`

Returns all `pending` suggestions for the current user, joined with transaction and category details.

**Response:** Same shape as the `suggestions` array above.

**Checklist:**
- [ ] Create `server/api/categorize/suggestions.get.ts`
- [ ] Query `categorySuggestions` where `userId = user.id AND status = 'pending'`
- [ ] Join `transactions` and `categories` for display fields
- [ ] Order by `confidence DESC`

---

### `POST /api/categorize/accept` — Accept suggestions in bulk

**File:** `server/api/categorize/accept.post.ts`

Accepts a list of suggestion IDs. Applies the category to the transaction and marks the suggestion as accepted.

**Request body:** `{ suggestionIds: string[] }`

**Implementation:**
1. Fetch suggestions where `id IN suggestionIds AND userId = user.id AND status = 'pending'`
2. For each: update `transactions.categoryId = suggestion.categoryId`
3. Mark suggestions as `accepted`
4. Return count of accepted

**Checklist:**
- [ ] Create `server/api/categorize/accept.post.ts`
- [ ] Validate suggestion ownership
- [ ] Bulk-update transaction categories
- [ ] Mark suggestions accepted
- [ ] Return `{ accepted: number }`

---

### `POST /api/categorize/reject` — Reject suggestions in bulk

**File:** `server/api/categorize/reject.post.ts`

Rejects a list of suggestion IDs without touching the transactions.

**Request body:** `{ suggestionIds: string[] }`

**Checklist:**
- [ ] Create `server/api/categorize/reject.post.ts`
- [ ] Validate ownership
- [ ] Set status to `rejected`
- [ ] Return `{ rejected: number }`

---

### `DELETE /api/categorize/suggestions` — Clear all pending suggestions

**File:** `server/api/categorize/suggestions.delete.ts`

Deletes all pending suggestions for the user (to start fresh).

**Checklist:**
- [ ] Create `server/api/categorize/suggestions.delete.ts`
- [ ] Delete where `userId = user.id AND status = 'pending'`

---

### `GET /api/categorize/status` — LLM health check

**File:** `server/api/categorize/status.get.ts`

Returns whether the configured LLM is reachable, for the settings UI.

**Response:**
```typescript
{
  enabled: boolean       // NUXT_LLM_ENABLED
  reachable: boolean     // ping succeeded
  model: string
  baseUrl: string        // masked — only show host, not API key
  uncategorizedCount: number  // how many transactions need categorization
  pendingSuggestions: number  // how many suggestions await review
}
```

**Implementation:** Make a lightweight call to the LLM endpoint (Ollama: `GET {baseUrl}/api/tags`; OpenAI-compatible: `GET {baseUrl}/v1/models`) with a short timeout (3s). If it responds 200, `reachable = true`.

**Checklist:**
- [ ] Create `server/api/categorize/status.get.ts`
- [ ] Ping endpoint with 3s timeout
- [ ] Count uncategorized transactions for user
- [ ] Count pending suggestions for user
- [ ] Mask API key in baseUrl response

---

## 8.5 LLM Settings Section

**File:** `app/pages/settings.vue`

Add an "AI Categorization" section to settings.

### Layout:

```
┌──────────────────────────────────────────────────────┐
│  AI Categorization                                    │
│                                                       │
│  Status:  ● Connected  llama3.2 on localhost:11434    │
│           ● Unreachable — check your Ollama server    │
│           ○ Disabled                                  │
│                                                       │
│  LLM Endpoint    [http://localhost:11434        ]     │
│  Model           [llama3.2                      ]     │
│  API Key         [•••••••••••  (optional)       ]     │
│                                    [Test Connection]  │
│                                                       │
│  Note: Set NUXT_LLM_BASE_URL / NUXT_LLM_MODEL in     │
│  your .env file. Restart the server after changes.    │
│                                                       │
│  25 transactions need categorization                  │
│  3 suggestions awaiting your review  [Review Now →]   │
└──────────────────────────────────────────────────────┘
```

**Notes:**
- The endpoint/model/key fields are read-only displays of current config — they cannot be saved from the UI (they are env vars). Show a note explaining this.
- "Test Connection" calls `GET /api/categorize/status` and shows the result inline.
- "Review Now →" links to the `/transactions` page with the suggestions panel open (or a query param).

**Checklist:**
- [ ] Add AI Categorization section to `settings.vue`
- [ ] Fetch status from `GET /api/categorize/status` on mount
- [ ] Display connection status with color indicator
- [ ] Show current config (read-only) with env var instructions
- [ ] "Test Connection" button → re-fetch status
- [ ] Show uncategorized count + pending suggestions count
- [ ] "Review Now" link

---

## 8.6 Categorization Review UI

The review experience lives on the transactions page. When pending suggestions exist, a dismissible banner appears at the top. Clicking it opens a full review panel.

### Banner (in `app/pages/transactions.vue`)

```
┌────────────────────────────────────────────────────────────┐
│  ✦  AI found categories for 18 transactions   [Review] [×] │
└────────────────────────────────────────────────────────────┘
```

### Review Panel / Modal

A slide-over or modal showing all pending suggestions:

```
AI Category Suggestions                    [Accept All] [Reject All] [×]

  ─────────────────────────────────────────────────────────────
  Starbucks #4821          $6.50   Nov 12     →  Coffee & Dining
  ●●●●○  High confidence  "Coffee shop based on merchant name"
                                              [✓ Accept]  [✗ Skip]

  Amazon Prime              $14.99  Nov 11    →  Subscriptions
  ●●●●● Very high          "Recurring Amazon Prime subscription"
                                              [✓ Accept]  [✗ Skip]

  LCBO #0234               $38.00  Nov 10    →  Groceries
  ●●○○○  Uncertain         "Liquor store — could be groceries"
                                              [✓ Accept]  [✗ Skip]
  ─────────────────────────────────────────────────────────────

  [Accept Selected (12)]   [Generate More]
```

**Interactions:**
- "Accept All" → `POST /api/categorize/accept` with all pending IDs
- "Reject All" → `POST /api/categorize/reject` with all pending IDs
- Individual accept/reject → same endpoints with single ID
- "Generate More" → `POST /api/categorize/suggest` to get the next batch
- After all accepted/rejected, panel closes and transaction list refreshes

**Composable:** `app/composables/useCategorize.ts`

```typescript
export function useCategorize() {
  const suggestions = ref<CategorySuggestion[]>([])
  const status = ref<CategorizeStatus | null>(null)
  const generating = ref(false)

  async function fetchSuggestions()
  async function generateSuggestions()
  async function acceptSuggestions(ids: string[])
  async function rejectSuggestions(ids: string[])
  async function acceptAll()
  async function rejectAll()
  async function clearAll()

  const hasPending = computed(() => suggestions.value.length > 0)
  const highConfidence = computed(() => suggestions.value.filter(s => s.confidence >= 0.85))

  return { suggestions, status, generating, hasPending, highConfidence,
           fetchSuggestions, generateSuggestions, acceptSuggestions,
           rejectSuggestions, acceptAll, rejectAll, clearAll }
}
```

**Checklist:**
- [ ] Create `app/composables/useCategorize.ts`
- [ ] Create suggestion banner component (conditional, dismissible)
- [ ] Create review panel/modal with suggestion list
- [ ] Confidence indicator (dots or bar)
- [ ] Individual accept/reject per suggestion
- [ ] "Accept All" / "Reject All" bulk actions
- [ ] "Generate More" triggers new batch
- [ ] Panel closes and list refreshes after all suggestions resolved
- [ ] Wire banner to `app/pages/transactions.vue`
- [ ] Show suggestion count in banner
- [ ] Handle empty state (no more uncategorized transactions)
- [ ] Handle LLM error state with friendly message

---

## 8.7 Auto-Suggest on Sync

After a SimpleFIN sync completes, if new uncategorized transactions were added and an LLM is configured, automatically trigger a suggestion run in the background.

**File:** `server/api/sync/` (wherever the sync endpoint completes)

Add a non-blocking call after sync:

```typescript
// After sync completes — fire and forget
if (config.llmEnabled) {
  triggerSuggestionsForUser(userId).catch(() => {}) // non-blocking
}
```

**`triggerSuggestionsForUser(userId)`** is a shared server utility that runs the same logic as `suggest.post.ts` but is callable internally.

**Checklist:**
- [ ] Extract suggestion logic into `server/utils/categorize.ts` (shared between API and auto-trigger)
- [ ] Call `triggerSuggestionsForUser()` at end of sync (fire and forget)
- [ ] Only trigger if `llmEnabled` config is true
- [ ] Add 30s timeout guard so a slow LLM doesn't hang the sync response

---

## Build Order (Phase 8)

### Step 1: Schema + Migration (8.3)
- Add `categorySuggestions` table
- Generate migration

### Step 2: LLM Utility (8.1)
- Create `server/utils/llm.ts`
- Test Ollama locally with a simple prompt

### Step 3: Core API Endpoints (8.4)
- `suggest.post.ts`, `suggestions.get.ts`, `accept.post.ts`, `reject.post.ts`
- `suggestions.delete.ts`, `status.get.ts`

### Step 4: Composable (8.6)
- Create `useCategorize.ts`

### Step 5: Review UI (8.6)
- Suggestion banner on transactions page
- Review panel/modal

### Step 6: Settings Section (8.5)
- Add AI Categorization section to settings

### Step 7: Auto-Suggest on Sync (8.7)
- Extract `server/utils/categorize.ts`
- Wire into sync endpoint

### Step 8: Polish + Testing
- [ ] Start Ollama locally with `llama3.2` → verify status shows "Connected"
- [ ] Import a batch of uncategorized transactions → trigger suggest → verify JSON response
- [ ] Verify malformed LLM response triggers retry and graceful error
- [ ] Accept all suggestions → verify transactions have categories applied
- [ ] Reject suggestions → verify transactions unchanged
- [ ] Run sync → verify auto-suggest triggers
- [ ] Test with no categories configured → verify `NO_CATEGORIES` error shown
- [ ] Test with Ollama unreachable → verify banner shows graceful error
- [ ] Test with an OpenAI-compatible endpoint (e.g., set `NUXT_LLM_BASE_URL=https://api.openai.com`) → verify same flow works
- [ ] Responsive check for review panel on mobile

---

## Definition of Done (Phase 8)

- [ ] LLM provider configured via env vars; supports Ollama and any OpenAI-compatible API
- [ ] Server fetches uncategorized transactions and calls LLM for suggestions
- [ ] Suggestions stored in DB with confidence + reason
- [ ] User can review, accept, and reject suggestions in a focused review panel
- [ ] "Accept All" applies categories to all transactions in one action
- [ ] Auto-suggest triggers silently after bank sync
- [ ] Settings page shows LLM status and uncategorized count
- [ ] LLM unreachable shows graceful error, no crashes
- [ ] All existing functionality unaffected when LLM is disabled or unconfigured
