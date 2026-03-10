import { and, eq, isNull, or } from 'drizzle-orm'
import { nanoid } from 'nanoid'
import { categories, householdSplitDefaults, users } from '../../../database/schema'
import { hasChildCategories } from '../../../utils/categories'
import { useDB } from '../../../utils/db'
import { requireHouseholdOwner } from '../../../utils/household'

type SplitType = 'equal' | 'custom' | 'mine' | 'theirs'

interface SplitDefaultInput {
  splitType: SplitType
  customPercentage?: number
}

interface CategoryOverrideInput extends SplitDefaultInput {
  categoryId: string
}

const VALID_SPLITS: SplitType[] = ['equal', 'custom', 'mine', 'theirs']

function validateSplitInput(split: SplitDefaultInput, context: string) {
  if (!VALID_SPLITS.includes(split.splitType)) {
    throw createError({ statusCode: 400, statusMessage: `${context} splitType is invalid` })
  }

  if (split.splitType === 'custom') {
    if (typeof split.customPercentage !== 'number' || split.customPercentage < 0 || split.customPercentage > 1) {
      throw createError({ statusCode: 400, statusMessage: `${context} customPercentage must be between 0 and 1` })
    }
  }
}

async function upsertSplitDefault(
  db: ReturnType<typeof useDB>,
  householdId: string,
  splitType: SplitType,
  customPercentage: number | undefined,
  categoryId: string | null,
) {
  const existing = await db
    .select({ id: householdSplitDefaults.id })
    .from(householdSplitDefaults)
    .where(
      categoryId === null
        ? and(
            eq(householdSplitDefaults.householdId, householdId),
            isNull(householdSplitDefaults.categoryId),
          )
        : and(
            eq(householdSplitDefaults.householdId, householdId),
            eq(householdSplitDefaults.categoryId, categoryId),
          ),
    )
    .get()

  if (existing) {
    await db
      .update(householdSplitDefaults)
      .set({
        splitType,
        customPercentage: splitType === 'custom' ? customPercentage : null,
      })
      .where(eq(householdSplitDefaults.id, existing.id))
    return
  }

  await db.insert(householdSplitDefaults).values({
    id: nanoid(),
    householdId,
    categoryId,
    splitType,
    customPercentage: splitType === 'custom' ? customPercentage : null,
  })
}

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const body = await readBody(event)

  const globalDefault = (body?.globalDefault ?? null) as SplitDefaultInput | null
  const categoryOverrides = (body?.categoryOverrides ?? []) as CategoryOverrideInput[]

  if (globalDefault !== null && (typeof globalDefault !== 'object' || !globalDefault.splitType)) {
    throw createError({ statusCode: 400, statusMessage: 'globalDefault is invalid' })
  }

  if (!Array.isArray(categoryOverrides)) {
    throw createError({ statusCode: 400, statusMessage: 'categoryOverrides must be an array' })
  }

  const db = useDB()
  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  if (!dbUser?.householdId) {
    throw createError({ statusCode: 400, statusMessage: 'User does not belong to a household' })
  }

  await requireHouseholdOwner(db, sessionUser.id, dbUser.householdId)

  if (globalDefault) {
    validateSplitInput(globalDefault, 'Global default')
    await upsertSplitDefault(
      db,
      dbUser.householdId,
      globalDefault.splitType,
      globalDefault.customPercentage,
      null,
    )
  }

  for (const override of categoryOverrides) {
    if (typeof override?.categoryId !== 'string' || !override.categoryId.trim()) {
      throw createError({ statusCode: 400, statusMessage: 'categoryOverride categoryId is required' })
    }
    validateSplitInput(override, `Category ${override.categoryId}`)

    const category = await db
      .select({ id: categories.id })
      .from(categories)
      .where(
        and(
          eq(categories.id, override.categoryId),
          or(
            eq(categories.householdId, dbUser.householdId),
            eq(categories.userId, sessionUser.id),
          ),
        ),
      )
      .get()

    if (!category) {
      throw createError({ statusCode: 404, statusMessage: `Category ${override.categoryId} not found` })
    }

    if (await hasChildCategories(db, override.categoryId)) {
      throw createError({
        statusCode: 400,
        statusMessage: `Category ${override.categoryId} is a group. Choose a sub-category.`,
      })
    }

    await upsertSplitDefault(
      db,
      dbUser.householdId,
      override.splitType,
      override.customPercentage,
      override.categoryId,
    )
  }

  const updated = await db
    .select({
      id: householdSplitDefaults.id,
      categoryId: householdSplitDefaults.categoryId,
      categoryName: categories.name,
      splitType: householdSplitDefaults.splitType,
      customPercentage: householdSplitDefaults.customPercentage,
    })
    .from(householdSplitDefaults)
    .leftJoin(categories, eq(categories.id, householdSplitDefaults.categoryId))
    .where(eq(householdSplitDefaults.householdId, dbUser.householdId))

  return { splitDefaults: updated }
})
