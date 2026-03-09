import { nanoid } from 'nanoid'
import { categories } from '../database/schema'
import { useDB } from './db'

const DEFAULT_CATEGORIES = [
  { name: 'Groceries', icon: '🛒', color: '#4CAF50', budgetAmount: 40000, isEssential: true },
  { name: 'Dining', icon: '🍽️', color: '#FF9800', budgetAmount: 20000, isEssential: false },
  { name: 'Transport', icon: '🚗', color: '#2196F3', budgetAmount: 15000, isEssential: true },
  { name: 'Gas', icon: '⛽', color: '#795548', budgetAmount: 10000, isEssential: true },
  { name: 'Utilities', icon: '💡', color: '#9C27B0', budgetAmount: 20000, isEssential: true },
  { name: 'Health', icon: '🏥', color: '#F44336', budgetAmount: 10000, isEssential: true },
  { name: 'Entertainment', icon: '🎬', color: '#E91E63', budgetAmount: 10000, isEssential: false },
  { name: 'Shopping', icon: '🛍️', color: '#FF5722', budgetAmount: 20000, isEssential: false },
  { name: 'Personal Care', icon: '💇', color: '#00BCD4', budgetAmount: 5000, isEssential: false },
  { name: 'Education', icon: '📚', color: '#3F51B5', budgetAmount: 5000, isEssential: false },
  { name: 'Travel', icon: '✈️', color: '#009688', budgetAmount: 0, isEssential: false },
  { name: 'Other', icon: '📦', color: '#607D8B', budgetAmount: 0, isEssential: false },
]

export async function seedDefaultCategories(userId: string, db: ReturnType<typeof useDB>) {
  const now = new Date().toISOString()
  const rows = DEFAULT_CATEGORIES.map((cat) => ({
    id: nanoid(),
    userId,
    householdId: null,
    name: cat.name,
    icon: cat.icon,
    color: cat.color,
    budgetAmount: cat.budgetAmount,
    isEssential: cat.isEssential,
  }))

  await db.insert(categories).values(rows)
}
