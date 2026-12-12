export async function clickWorkspaceLink(page, name) {
  const navigation = page.getByRole('navigation', { name: 'Разделы организации', exact: true })
  const link = navigation.getByRole('link', { name, exact: true })
  const more = navigation.getByLabel('Ещё', { exact: true })
  if (!await link.isVisible() && await more.isVisible()) await more.click()
  await link.click()
}
