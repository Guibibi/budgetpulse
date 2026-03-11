import { useDB } from '../../utils/db'
import { LMConnectionMissingError, getConnectedLunchMoneyClient, refreshLMCache } from '../../utils/lm-cache'
import { LunchMoneyAPIError } from '../../utils/lunchmoney'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const body = await readBody(event)
  const triggerPlaidSync = body?.triggerPlaidSync === true

  const db = useDB()
  let client
  try {
    const connected = await getConnectedLunchMoneyClient(db, sessionUser.id)
    client = connected.client
  } catch (error) {
    if (error instanceof LMConnectionMissingError) {
      throw createError({ statusCode: 400, statusMessage: 'Lunch Money is not connected' })
    }

    throw error
  }

  let plaidSyncWarning: string | null = null

  if (triggerPlaidSync) {
    try {
      await client.triggerPlaidSync()
    } catch (error: unknown) {
      if (error instanceof LunchMoneyAPIError && error.statusCode === 425) {
        plaidSyncWarning = 'Lunch Money fetch is cooling down. Please wait about a minute before triggering again.'
      } else {
        throw error
      }
    }
  }

  const refresh = await refreshLMCache(db, sessionUser.id, { force: true })

  return {
    ...refresh,
    plaidSyncTriggered: triggerPlaidSync,
    plaidSyncWarning,
  }
})
