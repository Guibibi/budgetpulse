import { integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

// ─── Users ───────────────────────────────────────────────────────────────────

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: text('created_at').notNull(),
})

// ─── Lunch Money Connection ──────────────────────────────────────────────────

export const lmConnections = sqliteTable('lm_connections', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  apiKeyEncrypted: text('api_key_encrypted').notNull(),
  lmUserName: text('lm_user_name'),
  lmUserEmail: text('lm_user_email'),
  lastSyncedAt: text('last_synced_at'),
  syncStatus: text('sync_status', { enum: ['idle', 'syncing', 'error'] }).notNull().default('idle'),
  errorMessage: text('error_message'),
  createdAt: text('created_at').notNull(),
}, table => ({
  userUnique: uniqueIndex('lm_connections_user_unique').on(table.userId),
}))

// ─── Lunch Money Accounts Cache ─────────────────────────────────────────────

export const lmAccountsCache = sqliteTable('lm_accounts_cache', {
  lmAccountId: integer('lm_account_id').notNull(),
  userId: text('user_id').notNull().references(() => users.id),
  name: text('name').notNull(),
  type: text('type').notNull(),
  balance: integer('balance').notNull(),
  currency: text('currency').notNull().default('usd'),
  institutionName: text('institution_name'),
  creditLimit: integer('credit_limit'),
  isPlaid: integer('is_plaid', { mode: 'boolean' }).notNull().default(true),
  lastUpdated: text('last_updated').notNull(),
}, table => ({
  userAccountUnique: uniqueIndex('lm_accounts_cache_user_account_unique').on(table.userId, table.lmAccountId),
}))

// ─── Lunch Money Account Extras ─────────────────────────────────────────────

export const lmAccountExtras = sqliteTable('lm_account_extras', {
  lmAccountId: integer('lm_account_id').notNull(),
  userId: text('user_id').notNull().references(() => users.id),
  interestRate: real('interest_rate'),
  peakBalance: integer('peak_balance'),
  lastUpdated: text('last_updated').notNull(),
}, table => ({
  userAccountUnique: uniqueIndex('lm_account_extras_user_account_unique').on(table.userId, table.lmAccountId),
}))

// ─── Lunch Money Recurring Cache ────────────────────────────────────────────

export const lmRecurringCache = sqliteTable('lm_recurring_cache', {
  lmRecurringId: integer('lm_recurring_id').notNull(),
  userId: text('user_id').notNull().references(() => users.id),
  payee: text('payee').notNull(),
  amount: integer('amount').notNull(),
  currency: text('currency').notNull().default('usd'),
  cadence: text('cadence').notNull(),
  nextDate: text('next_date'),
  categoryId: integer('category_id'),
  lastUpdated: text('last_updated').notNull(),
}, table => ({
  userRecurringUnique: uniqueIndex('lm_recurring_cache_user_recurring_unique').on(table.userId, table.lmRecurringId),
}))

// ─── Lunch Money Categories Cache ───────────────────────────────────────────

export const lmCategoriesCache = sqliteTable('lm_categories_cache', {
  lmCategoryId: integer('lm_category_id').notNull(),
  userId: text('user_id').notNull().references(() => users.id),
  name: text('name').notNull(),
  isIncome: integer('is_income', { mode: 'boolean' }).notNull().default(false),
  isGroup: integer('is_group', { mode: 'boolean' }).notNull().default(false),
  groupId: integer('group_id'),
  lastUpdated: text('last_updated').notNull(),
}, table => ({
  userCategoryUnique: uniqueIndex('lm_categories_cache_user_category_unique').on(table.userId, table.lmCategoryId),
}))

// ─── Savings Buckets ────────────────────────────────────────────────────────

export const savingsBuckets = sqliteTable('savings_buckets', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  name: text('name').notNull(),
  icon: text('icon'),
  color: text('color'),
  targetAmount: integer('target_amount').notNull(),
  currentAmount: integer('current_amount').notNull().default(0),
  monthlyContribution: integer('monthly_contribution').notNull().default(0),
  targetDate: text('target_date'),
  priority: integer('priority').notNull().default(1),
  status: text('status', { enum: ['active', 'paused', 'completed'] }).notNull().default('active'),
  createdAt: text('created_at').notNull(),
  completedAt: text('completed_at'),
})

// ─── Savings Transactions ───────────────────────────────────────────────────

export const savingsTransactions = sqliteTable('savings_transactions', {
  id: text('id').primaryKey(),
  bucketId: text('bucket_id').notNull().references(() => savingsBuckets.id),
  amount: integer('amount').notNull(),
  note: text('note'),
  date: text('date').notNull(),
  createdAt: text('created_at').notNull(),
})

// ─── Type Exports ───────────────────────────────────────────────────────────

export type User = typeof users.$inferSelect
export type NewUser = typeof users.$inferInsert
export type LMConnection = typeof lmConnections.$inferSelect
export type LMAccountCache = typeof lmAccountsCache.$inferSelect
export type LMAccountExtra = typeof lmAccountExtras.$inferSelect
export type LMRecurringCache = typeof lmRecurringCache.$inferSelect
export type LMCategoryCache = typeof lmCategoriesCache.$inferSelect
export type SavingsBucket = typeof savingsBuckets.$inferSelect
export type SavingsTransaction = typeof savingsTransactions.$inferSelect
