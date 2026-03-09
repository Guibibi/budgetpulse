export default defineNuxtRouteMiddleware(async () => {
  const { isLoggedIn, fetchMe } = useAuth()
  if (!isLoggedIn.value) {
    await fetchMe()
  }
  if (!isLoggedIn.value) {
    return navigateTo('/login')
  }
})
