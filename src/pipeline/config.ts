import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { z } from 'zod'

import { parseJsonFile } from './json-file'
import { CompanySchema, FilterSchema, type Company, type Filter } from './schema'

export { parseJsonFile }

export interface IngestConfig {
  companies: Company[]
  filters: Filter[]
}

/** Parses companies.json and checks slugs are unique. */
export function parseCompanies(label: string, text: string): Company[] {
  const companies = parseJsonFile(label, text, z.array(CompanySchema))
  const seen = new Set<string>()
  for (const c of companies) {
    if (seen.has(c.slug)) throw new Error(`Duplicate company slug "${c.slug}" in companies.json`)
    seen.add(c.slug)
  }
  return companies
}

/** The filters file, and the name it had before (still read when there's no filters.json). */
export const FILTERS_FILE = 'filters.json'
export const LEGACY_FILTERS_FILE = 'profiles.json'

/** Parses and checks companies.json and filters.json, wherever they were read from. */
export function parseConfig(files: {
  companies: { label: string; text: string }
  filters: { label: string; text: string }
}): IngestConfig {
  const companies = parseCompanies(files.companies.label, files.companies.text)
  const filters = parseJsonFile(files.filters.label, files.filters.text, z.array(FilterSchema))
  if (!filters.some((p) => p.enabled)) {
    throw new Error(
      `${files.filters.label} has no enabled filter, so every job would be filtered out`,
    )
  }
  return { companies, filters }
}

async function readText(path: string): Promise<string> {
  try {
    return await readFile(path, 'utf8')
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err)
    throw new Error(`Could not read ${path}: ${reason}`, { cause: err })
  }
}

/** filters.json, or profiles.json when there's no filters.json yet. */
export async function filtersPath(dir: string): Promise<string> {
  const current = join(dir, FILTERS_FILE)
  try {
    await access(current)
    return current
  } catch {
    return join(dir, LEGACY_FILTERS_FILE)
  }
}

export async function loadConfig(dir: string): Promise<IngestConfig> {
  const companiesPath = join(dir, 'companies.json')
  const filtersFile = await filtersPath(dir)
  return parseConfig({
    companies: { label: companiesPath, text: await readText(companiesPath) },
    filters: { label: filtersFile, text: await readText(filtersFile) },
  })
}

function companyLine(c: Company): string {
  const fields = [
    `"name": ${JSON.stringify(c.name)}`,
    `"ats": ${JSON.stringify(c.ats)}`,
    `"slug": ${JSON.stringify(c.slug)}`,
  ]
  if (c.workday) {
    const w = c.workday
    fields.push(
      `"workday": { "tenant": ${JSON.stringify(w.tenant)}, "host": ${JSON.stringify(w.host)}, "site": ${JSON.stringify(w.site)} }`,
    )
  }
  if (c.region) fields.push(`"region": ${JSON.stringify(c.region)}`)
  return `  { ${fields.join(', ')} }`
}

/** companies.json in its hand-edited style: one company per line. */
export function formatCompanies(companies: Company[]): string {
  return `[\n${companies.map(companyLine).join(',\n')}\n]\n`
}
