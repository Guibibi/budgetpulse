import { eq, or } from 'drizzle-orm'
import { savingsBuckets, users } from '../../database/schema'
import { useDB } from '../../utils/db'
import { calculateBucketProgress, savingsCentsToDollars } from '../../utils/savings'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const db = useDB()
  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  const buckets = await db
    .select()
    .from(savingsBuckets)
    .where(
      dbUser?.householdId
        ? or(
            eq(savingsBuckets.userId, sessionUser.id),
            eq(savingsBuckets.householdId, dbUser.householdId),
          )
        : eq(savingsBuckets.userId, sessionUser.id),
    )

  const activeBuckets = buckets.filter(bucket => bucket.status === 'active')
  const completedBuckets = buckets.filter(bucket => bucket.status === 'completed')

  const totalSavedCents = buckets.reduce((sum, bucket) => sum + bucket.currentAmount, 0)
  const totalTargetCents = activeBuckets.reduce((sum, bucket) => sum + bucket.targetAmount, 0)
  const monthlyContributionsCents = activeBuckets.reduce(
    (sum, bucket) => sum + bucket.monthlyContribution,
    0,
  )

  const topBuckets = activeBuckets
    .slice()
    .sort((a, b) => a.priority - b.priority || a.createdAt.localeCompare(b.createdAt))
    .slice(0, 3)
    .map(bucket => ({
      id: bucket.id,
      name: bucket.name,
      icon: bucket.icon,
      progress: calculateBucketProgress(bucket.currentAmount, bucket.targetAmount),
      currentAmount: savingsCentsToDollars(bucket.currentAmount),
      targetAmount: savingsCentsToDollars(bucket.targetAmount),
    }))

  return {
    totalSaved: savingsCentsToDollars(totalSavedCents),
    totalTarget: savingsCentsToDollars(totalTargetCents),
    activeBuckets: activeBuckets.length,
    completedBuckets: completedBuckets.length,
    monthlyContributions: savingsCentsToDollars(monthlyContributionsCents),
    topBuckets,
  }
})
