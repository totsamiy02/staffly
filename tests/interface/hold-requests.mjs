export async function holdRequests(page, matchesUrl, shouldHold = () => true) {
  const { promise: waiting, resolve: release } = Promise.withResolvers()
  const pending = []
  const hold = route => {
    if (!shouldHold(route.request())) return route.fallback()
    const continued = waiting.then(() => route.continue())
    pending.push(continued)
    return continued
  }
  await page.route(matchesUrl, hold)
  return async () => {
    release()
    try {
      await Promise.all(pending)
    } finally {
      await page.unroute(matchesUrl, hold)
    }
  }
}
