import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readConfig, validateConfig } from '../src/core/config-reader'
import { MESSAGES } from '../src/constants'

const fullConfig = {
  clientId: 'my-client',
  scope: 'OR.Execution',
  orgName: 'my-org',
  tenantName: 'my-tenant',
  baseUrl: 'https://cloud.uipath.com',
  redirectUri: 'http://localhost:5173',
}

describe('validateConfig', () => {
  describe('valid configs', () => {
    it('passes with all keys in dev mode', () => {
      const result = validateConfig(fullConfig, true)
      expect(result.isValid).toBe(true)
      expect(result.errors).toEqual([])
      expect(result.warnings).toEqual([])
    })

    it('passes with all keys in prod mode', () => {
      const result = validateConfig(fullConfig, false)
      expect(result.isValid).toBe(true)
      expect(result.errors).toEqual([])
      expect(result.warnings).toEqual([])
    })
  })

  describe('missing dev keys', () => {
    it('warns in dev mode when keys are missing', () => {
      const { orgName: _orgName, ...config } = fullConfig
      const result = validateConfig(config, true)
      expect(result.isValid).toBe(true)
      expect(result.warnings.some(w => w.includes('orgName'))).toBe(true)
    })

    it('warns in dev mode when multiple keys are missing', () => {
      const config = { scope: 'OR.Execution', clientId: 'my-client' }
      const result = validateConfig(config, true)
      expect(result.isValid).toBe(true)
      expect(result.warnings.some(w => w.includes('orgName'))).toBe(true)
      expect(result.warnings.some(w => w.includes('baseUrl'))).toBe(true)
    })

    it('does not warn in prod mode for missing keys', () => {
      const config = { scope: 'OR.Execution', clientId: 'my-client' }
      const result = validateConfig(config, false)
      expect(result.isValid).toBe(true)
      expect(result.warnings).toEqual([])
    })
  })

  describe('key format validation', () => {
    it('errors on snake_case keys with camelCase suggestion', () => {
      const config = { ...fullConfig, client_id: 'my-client' }
      delete (config as Record<string, unknown>).clientId
      const result = validateConfig(config, false)
      expect(result.errors.some(e => e.includes('client_id') && e.includes('clientId'))).toBe(true)
    })

    it('errors on kebab-case keys', () => {
      const config = { ...fullConfig, 'base-url': 'https://example.com' }
      delete (config as Record<string, unknown>).baseUrl
      const result = validateConfig(config, false)
      expect(result.errors.some(e => e.includes('base-url') && e.includes('baseUrl'))).toBe(true)
    })

    it('accepts unknown keys without warnings (they are injected as meta tags)', () => {
      const config = { ...fullConfig, folderKey: 'abc-123', customField: 'value' }
      const result = validateConfig(config, false)
      expect(result.isValid).toBe(true)
      expect(result.warnings).toEqual([])
      expect(result.errors).toEqual([])
    })
  })
})

describe('readConfig in dev mode, by the SDK dependency', () => {
  let dir: string

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coded-apps-config-'))
    vi.spyOn(process, 'cwd').mockReturnValue(dir)
    fs.writeFileSync(path.join(dir, 'uipath.json'), JSON.stringify(fullConfig))
  })
  afterEach(() => {
    vi.restoreAllMocks()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  const writePackageJson = (pkg: unknown): void => {
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg))
  }

  it('warns and still reads the config when package.json does not list the SDK', () => {
    writePackageJson({ dependencies: { react: '19.0.0' } })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
    expect(readConfig({ isDev: true })).toEqual(fullConfig)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(MESSAGES.SDK_NOT_INSTALLED))
  })

  it('does not warn when the SDK is a dependency or a dev dependency', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
    writePackageJson({ dependencies: { '@uipath/uipath-typescript': '1.3.10' } })
    readConfig({ isDev: true })
    writePackageJson({ devDependencies: { '@uipath/uipath-typescript': '1.3.10' } })
    readConfig({ isDev: true })
    expect(warn).not.toHaveBeenCalled()
  })

  it('still fails when package.json cannot be parsed', () => {
    fs.writeFileSync(path.join(dir, 'package.json'), '{ not json')
    expect(() => readConfig({ isDev: true })).toThrow(/Failed to read package.json/)
  })

  it('does not look at package.json outside dev mode', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    readConfig({ isDev: false })
    expect(warn).not.toHaveBeenCalled()
  })
})
