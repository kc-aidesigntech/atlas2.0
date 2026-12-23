import { existsSync, readdirSync, statSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = fileURLToPath(new URL('../', import.meta.url))
const ALLOWED_ROOT_MARKDOWN = new Set(['README.md', 'PILOT.md'])

const ALLOWED_LEGACY_ROOT_ASSETS = new Set([
  'ATLAS_LOGO_final_white_bkg.png',
  'CONCEPT.svg',
  'Kolbi Christianson-lt.png',
  'portraits/elena-rodriguez.jpeg'
])

const GENERIC_ASSET_NAME = /^(?:\d+|line \d+|ellipse \d+)\.(?:svg|png|jpe?g|webp)$/i

function walkFiles(directory) {
  const results = []
  if (!existsSync(directory)) return results

  for (const entry of readdirSync(directory)) {
    const fullPath = path.join(directory, entry)
    const stats = statSync(fullPath)
    if (stats.isDirectory()) {
      results.push(...walkFiles(fullPath))
    } else {
      results.push(fullPath)
    }
  }
  return results
}

function checkRootMarkdown(violations) {
  const rootFiles = readdirSync(repoRoot)
  for (const fileName of rootFiles) {
    if (!fileName.endsWith('.md')) continue
    if (!ALLOWED_ROOT_MARKDOWN.has(fileName)) {
      violations.push(`Root markdown file is not allowed: ${fileName}`)
    }
  }
}

function checkLegacyRootAssets(violations) {
  const rootAssetsDir = path.join(repoRoot, 'assets')
  const files = walkFiles(rootAssetsDir)
  for (const filePath of files) {
    const relativePath = path.relative(rootAssetsDir, filePath).replaceAll(path.sep, '/')
    if (relativePath.startsWith('.')) continue
    if (!ALLOWED_LEGACY_ROOT_ASSETS.has(relativePath)) {
      violations.push(`New root asset detected outside canonical product paths: assets/${relativePath}`)
    }
  }
}

function checkGenericAssetNames(violations) {
  const candidateDirs = [
    path.join(repoRoot, 'src/features/atlas2026/assets'),
    path.join(repoRoot, 'src/features/atlas2026/singlepane/assets'),
    path.join(repoRoot, 'src/features/atlas2026/wallet/assets'),
    path.join(repoRoot, 'src/features/atlas2026/calendar/assets')
  ]
  for (const directory of candidateDirs) {
    const files = walkFiles(directory)
    for (const filePath of files) {
      const fileName = path.basename(filePath)
      if (GENERIC_ASSET_NAME.test(fileName)) {
        const relativePath = path.relative(repoRoot, filePath).replaceAll(path.sep, '/')
        violations.push(`Generic asset filename is blocked: ${relativePath}`)
      }
    }
  }
}

const FEATURE_MODULE_DIRS = [
  'wallet',
  'calendar',
  'leads',
  'cohorts',
  'sponsorships',
  'competency-cards',
  'respite',
  'secondment',
  'enrollee-journey',
  'partner-station',
  'referral',
  'team-burden',
  'admin'
]

const FEATURE_IMPORT_EXCEPTIONS = new Set([
  // Wallet hosts the calendar notebook.
  'wallet->calendar',
  // Coordinator admin edits wallet card-aging and form-schedule settings.
  'admin->wallet',
  // Tier feature panels reuse the admin Field and RecordTable motifs.
  'leads->admin',
  'cohorts->admin',
  'sponsorships->admin',
  'competency-cards->admin',
  'respite->admin',
  'partner-station->admin'
])

function featureOwner(relativePath) {
  const match = relativePath.match(/^src\/features\/atlas2026\/([^/]+)\//)
  if (!match) return null
  return FEATURE_MODULE_DIRS.includes(match[1]) ? match[1] : null
}

function checkFeatureImportBoundaries(violations) {
  const srcDir = path.join(repoRoot, 'src/features/atlas2026')
  const files = walkFiles(srcDir)
  for (const filePath of files) {
    if (!/\.(?:ts|tsx|js|jsx)$/.test(filePath)) continue
    const relativePath = path.relative(repoRoot, filePath).replaceAll(path.sep, '/')
    const owner = featureOwner(relativePath)
    if (!owner) continue
    const content = readFileSync(filePath, 'utf8')
    for (const other of FEATURE_MODULE_DIRS) {
      if (other === owner) continue
      if (FEATURE_IMPORT_EXCEPTIONS.has(`${owner}->${other}`)) continue
      const blocked = [
        `@/features/atlas2026/${other}/`,
        `features/atlas2026/${other}/`
      ]
      for (const token of blocked) {
        if (content.includes(token)) {
          violations.push(`Feature ${owner} imports ${other} internals in ${relativePath}`)
        }
      }
    }
  }
}

function checkSharedImportBoundaries(violations) {
  const srcDir = path.join(repoRoot, 'src')
  const files = walkFiles(srcDir)
  const blockedImports = [
    "@/features/atlas2026/singlepane/theme",
    "@/features/atlas2026/singlepane/types",
    "@/features/atlas2026/singlepane/roleCapabilityPolicy"
  ]
  const compatibilityFiles = new Set([
    'src/features/atlas2026/singlepane/theme.ts',
    'src/features/atlas2026/singlepane/types.ts',
    'src/features/atlas2026/singlepane/roleCapabilityPolicy.ts'
  ])

  for (const filePath of files) {
    if (!/\.(?:ts|tsx|js|jsx)$/.test(filePath)) continue
    const relativePath = path.relative(repoRoot, filePath).replaceAll(path.sep, '/')
    if (compatibilityFiles.has(relativePath)) continue
    const content = readFileSync(filePath, 'utf8')
    for (const blockedImport of blockedImports) {
      if (content.includes(blockedImport)) {
        violations.push(`Blocked shared import in ${relativePath}: ${blockedImport}`)
      }
    }
  }
}

function main() {
  const violations = []

  checkRootMarkdown(violations)
  checkLegacyRootAssets(violations)
  checkGenericAssetNames(violations)
  checkSharedImportBoundaries(violations)
  checkFeatureImportBoundaries(violations)

  if (!violations.length) {
    console.log('Repository organization validation passed.')
    return
  }

  console.error('Repository organization validation failed:')
  for (const violation of violations) {
    console.error(`- ${violation}`)
  }
  process.exitCode = 1
}

main()
