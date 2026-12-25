import { describe, expect, it, vi } from 'vitest'
import { copyText } from './copy'

/** A tiny fake page: records what the hidden box held when "copy" ran, and where the box was put. */
function page(opts: { copyWorks?: boolean; dialogOpen?: boolean } = {}) {
  const log: { copied?: string; host?: string; removed?: boolean } = {}
  const node = (name: string) => ({ name, append: (b: { host?: string }) => { b.host = name } })
  const body = node('body'), dialog = node('dialog')
  let box: { value: string; style: { cssText: string }; host?: string; setAttribute: () => void; select: () => void; remove: () => void }
  const document = {
    body,
    querySelectorAll: () => (opts.dialogOpen ? [dialog] : []),
    createElement: () => (box = { value: '', style: { cssText: '' }, setAttribute: () => {}, select: () => {}, remove: () => { log.removed = true } }),
    execCommand: () => { log.copied = box.value; log.host = box.host; return opts.copyWorks ?? true },
  } as unknown as Document
  return { document, log }
}

describe('copyText', () => {
  it('uses the Clipboard API on a secure page (https or localhost)', async () => {
    const writeText = vi.fn(async () => {})
    expect(await copyText('hello', { isSecureContext: true, navigator: { clipboard: { writeText } } as unknown as Navigator })).toBe(true)
    expect(writeText).toHaveBeenCalledWith('hello')
  })
  it('copies through a hidden box inside the open dialog on the LAN address, where the Clipboard API is missing', async () => {
    const { document, log } = page({ dialogOpen: true })
    expect(await copyText('scene 1', { isSecureContext: false, navigator: {} as Navigator, document })).toBe(true)
    expect(log).toEqual({ copied: 'scene 1', host: 'dialog', removed: true })
  })
  it('falls back when the Clipboard API refuses, and says false when nothing works', async () => {
    const refuse = { clipboard: { writeText: async () => { throw new Error('denied') } } } as unknown as Navigator
    const ok = page()
    expect(await copyText('a', { isSecureContext: true, navigator: refuse, document: ok.document })).toBe(true)
    expect(ok.log.host).toBe('body')
    const broken = page({ copyWorks: false })
    expect(await copyText('a', { isSecureContext: false, document: broken.document })).toBe(false)
  })
})
