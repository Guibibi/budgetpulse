import { sqliteTable, text, integer, real, uniqueIndex, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core'

// ─── Users ───────────────────────────────────────────────────────────────────

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  householdId: text('household_id').references(() => households.id),
  role: text('role', { enum: ['owner', 'partner'] }).notNull().default('owner'),
  createdAt: text('created_at').notNull(),
})

// ─── Households ───────────────────────────────────────────────────────────────

export const households = sqliteTable('households', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  createdAt: text('created_at').notNull(),
})

export const householdInvitations = sqliteTable('household_invitations', {
  id: text('id').primaryKey(),
  householdId: text('household_id').notNull().references(() => households.id),
  invitedBy: text('invited_by').notNull().references(() => users.id),
  email: text('email').notNull(),
  token: text('token').notNull().unique(),
  status: text('status', { enum: ['pending', 'accepted', 'expired', 'revoked'] }).notNull().default('pending'),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull(),
})

export const householdSplitDefaults = sqliteTable('household_split_defaults', {
  id: text('id').primaryKey(),
  householdId: text('household_id').notNull().references(() => households.id),
  categoryId: text('category_id').references(() => categories.id),
  splitType: text('split_type', { enum: ['equal', 'custom', 'mine', 'theirs'] }).notNull().default('equal'),
  customPercentage: real('custom_percentage'),
})

// ─── Accounts ────────────────────────────────────────────────────────────────

export const accounts = sqliteTable('accounts', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  householdId: text('household_id').references(() => households.id),
  name: text('name').notNull(),
  type: text('type', { enum: ['checking', 'savings', 'credit_card'] }).notNull(),
  balance: integer('balance').notNull().default(0), // cents
  peakBalance: integer('peak_balance'), // cents, highest recorded debt balance for credit cards
  creditLimit: integer('credit_limit'), // cents, credit cards only
  interestRate: real('interest_rate'), // APR e.g. 0.1999
  simplefinId: text('simplefin_id'),
  visibility: text('visibility', { enum: ['shared', 'private', 'balance_only'] }).notNull().default('private'),
  createdAt: text('created_at').notNull(),
})

// ─── SimpleFIN Connections ────────────────────────────────────────────────────

export const simplefinConnections = sqliteTable('simplefin_connections', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  accessUrl: text('access_url').notNull(), // encrypted
  lastSyncedAt: text('last_synced_at'),
  syncStatus: text('sync_status', { enum: ['idle', 'syncing', 'error'] }).notNull().default('idle'),
  errorMessage: text('error_message'),
  createdAt: text('created_at').notNull(),
})

export const simplefinRequestLog = sqliteTable('simplefin_request_log', {
  id: text('id').primaryKey(),
  connectionId: text('connection_id').notNull().references(() => simplefinConnections.id),
  endpoint: text('endpoint', { enum: ['accounts', 'account'] }).notNull(),
  accountId: text('account_id'),
  requestedAt: text('requested_at').notNull(),
})

// ─── Categories ───────────────────────────────────────────────────────────────

export const categories = sqliteTable('categories', {
  id: text('id').primaryKey(),
  userId: text('user_id').references(() => users.id),
  householdId: text('household_id').references(() => households.id),
  parentId: text('parent_id').references((): AnySQLiteColumn => categories.id),
  name: text('name').notNull(),
  icon: text('icon'),
  color: text('color'),
  budgetAmount: integer('budget_amount').notNull().default(0), // cents/month
  isEssential: integer('is_essential', { mode: 'boolean' }).notNull().default(false),
})

// ─── Transactions ─────────────────────────────────────────────────────────────

export const transactions = sqliteTable('transactions', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull().references(() => accounts.id),
  categoryId: text('category_id').references(() => categories.id),
  amount: integer('amount').notNull(), // cents, negative = expense
  description: text('description').notNull(),
  date: text('date').notNull(), // ISO date string
  isRecurring: integer('is_recurring', { mode: 'boolean' }).notNull().default(false),
  recurringId: text('recurring_id'),
  note: text('note'),
  isVerified: integer('is_verified', { mode: 'boolean' }).notNull().default(false),
  simplefinId: text('simplefin_id'), // for dedup
  isPending: integer('is_pending', { mode: 'boolean' }).notNull().default(false),
  assignedTo: text('assigned_to').references(() => users.id),
  splitType: text('split_type', { enum: ['equal', 'custom', 'mine', 'theirs'] }),
  createdAt: text('created_at').notNull(),
})

// ─── Recurring Expenses ───────────────────────────────────────────────────────

export const recurringExpenses = sqliteTable('recurring_expenses', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull().references(() => accounts.id),
  categoryId: text('category_id').references(() => categories.id),
  amount: integer('amount').notNull(), // cents
  description: text('description').notNull(),
  frequency: text('frequency', { enum: ['monthly', 'biweekly', 'weekly', 'yearly'] }).notNull(),
  nextDue: text('next_due').notNull(), // ISO date string
  autoDetected: integer('auto_detected', { mode: 'boolean' }).notNull().default(false),
})

// ─── Subscriptions ────────────────────────────────────────────────────────────

export const subscriptions = sqliteTable('subscriptions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  householdId: text('household_id').references(() => households.id),
  name: text('name').notNull(),
  amount: integer('amount').notNull(), // cents per billing cycle
  frequency: text('frequency', { enum: ['monthly', 'yearly', 'weekly'] }).notNull(),
  annualCost: integer('annual_cost').notNull(), // cents, normalized to yearly
  categoryId: text('category_id').references(() => categories.id),
  accountId: text('account_id').references(() => accounts.id),
  nextBilling: text('next_billing'), // ISO date string
  lastSeen: text('last_seen'), // ISO date string
  status: text('status', { enum: ['active', 'cancelled', 'flagged', 'stale'] }).notNull().default('active'),
  autoDetected: integer('auto_detected', { mode: 'boolean' }).notNull().default(false),
  notes: text('notes'),
  createdAt: text('created_at').notNull(),
})

// ─── Dismissed Recurring Patterns ────────────────────────────────────────────

export const dismissedPatterns = sqliteTable('dismissed_patterns', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  merchantName: text('merchant_name').notNull(),
  createdAt: text('created_at').notNull(),
}, table => ({
  userMerchantUnique: uniqueIndex('dismissed_patterns_user_merchant_unique').on(table.userId, table.merchantName),
}))

// ─── Savings Buckets ──────────────────────────────────────────────────────────

export const savingsBuckets = sqliteTable('savings_buckets', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  householdId: text('household_id').references(() => households.id),
  name: text('name').notNull(),
  icon: text('icon'),
  color: text('color'),
  targetAmount: integer('target_amount').notNull(), // cents
  currentAmount: integer('current_amount').notNull().default(0), // cents
  monthlyContribution: integer('monthly_contribution').notNull().default(0), // cents
  targetDate: text('target_date'), // ISO date string
  priority: integer('priority').notNull().default(1),
  status: text('status', { enum: ['active', 'paused', 'completed'] }).notNull().default('active'),
  createdAt: text('created_at').notNull(),
  completedAt: text('completed_at'),
})

// ─── Savings Transactions ─────────────────────────────────────────────────────

export const savingsTransactions = sqliteTable('savings_transactions', {
  id: text('id').primaryKey(),
  bucketId: text('bucket_id').notNull().references(() => savingsBuckets.id),
  amount: integer('amount').notNull(), // cents, positive = deposit, negative = withdrawal
  note: text('note'),
  date: text('date').notNull(), // ISO date string
  createdAt: text('created_at').notNull(),
})

// ─── Allocation Rules ─────────────────────────────────────────────────────────

export const allocationRules = sqliteTable('allocation_rules', {
  id: text('id').primaryKey(),
  bucketId: text('bucket_id').notNull().references(() => savingsBuckets.id),
  trigger: text('trigger', { enum: ['income', 'manual', 'scheduled'] }).notNull(),
  amount: integer('amount').notNull(), // cents
  percentage: real('percentage'), // alternative: allocate X% of income
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
})

// ─── Categorization Rules ─────────────────────────────────────────────────────

export const categorizationRules = sqliteTable('categorization_rules', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  pattern: text('pattern').notNull(), // e.g. "UBER EATS", "SPOTIFY"
  categoryId: text('category_id').notNull().references(() => categories.id),
  createdAt: text('created_at').notNull(),
})

export type CategorizationRule = typeof categorizationRules.$inferSelect
export type NewCategorizationRule = typeof categorizationRules.$inferInsert

// ─── Type Exports ─────────────────────────────────────────────────────────────

export type User = typeof users.$inferSelect
export type NewUser = typeof users.$inferInsert
export type Household = typeof households.$inferSelect
export type HouseholdInvitation = typeof householdInvitations.$inferSelect
export type HouseholdSplitDefault = typeof householdSplitDefaults.$inferSelect
export type Account = typeof accounts.$inferSelect
export type NewAccount = typeof accounts.$inferInsert
export type Transaction = typeof transactions.$inferSelect
export type NewTransaction = typeof transactions.$inferInsert
export type Category = typeof categories.$inferSelect
export type NewCategory = typeof categories.$inferInsert
export type RecurringExpense = typeof recurringExpenses.$inferSelect
export type Subscription = typeof subscriptions.$inferSelect
export type DismissedPattern = typeof dismissedPatterns.$inferSelect
export type SavingsBucket = typeof savingsBuckets.$inferSelect
export type SavingsTransaction = typeof savingsTransactions.$inferSelect
export type AllocationRule = typeof allocationRules.$inferSelect
