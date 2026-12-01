export function resolveTemplateByCode<T extends { code: string }>(code: string, templates: T[]): T | undefined {
  const text = (code || '').trim()
  if (!text) return undefined
  const exact = templates.find((template) => template.code === text)
  if (exact) return exact
  return templates
    .filter((template) => text.startsWith(`${template.code}-`) || text.startsWith(`${template.code}_`))
    .sort((a, b) => b.code.length - a.code.length)[0]
}

export function instanceCodePrefix(templateCode: string, date = new Date()): string {
  const beijing = new Date(date.getTime() + 8 * 3600 * 1000)
  const stamp = `${beijing.getUTCFullYear()}${String(beijing.getUTCMonth() + 1).padStart(2, '0')}${String(
    beijing.getUTCDate(),
  ).padStart(2, '0')}`
  return `${templateCode}-${stamp}-`
}