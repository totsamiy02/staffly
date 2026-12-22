// Exercise the same visible controls as a user, including the compact selector.
export async function selectSection(scope, label, name) {
  const nav = scope.getByRole('navigation', { name: label, exact: true })
  const target = nav.getByRole('button', { name, exact: true })
  await nav.waitFor()
  if (await nav.locator(':scope > [data-overflow]').count() && !await target.isVisible()) {
    await nav.locator('[data-nav-more]').click()
    await nav.locator('.staffly-tab-options').getByRole('button', { name, exact: true }).click()
  } else if (await nav.getAttribute('data-single') === null) {
    await target.click()
  }
  await target.waitFor()
}
