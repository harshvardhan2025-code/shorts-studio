/**
 * Copies text to the clipboard. The Clipboard API exists only on secure pages (https or localhost), so on the LAN
 * address (http://192.168.x.x:3100) it is missing; then a hidden text box is selected and copied the old way. The box
 * goes inside the open dialog, because a modal dialog makes the rest of the page inert and its text cannot be selected.
 * Resolves true when the text was copied.
 */
export async function copyText(text: string, w: { navigator?: Navigator; document?: Document; isSecureContext?: boolean } = globalThis as never): Promise<boolean> {
  if (w.isSecureContext && w.navigator?.clipboard?.writeText) {
    try { await w.navigator.clipboard.writeText(text); return true } catch { /* blocked: try the old way */ }
  }
  const doc = w.document
  if (!doc) return false
  const host = [...doc.querySelectorAll('dialog[open]')].at(-1) ?? doc.body
  const box = doc.createElement('textarea')
  box.value = text
  box.setAttribute('readonly', '')
  box.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0'
  host.append(box)
  box.select()
  let ok = false
  try { ok = doc.execCommand('copy') } catch { ok = false }
  box.remove()
  return ok
}
