import { isValidElement, type ReactNode } from 'react'

// The plain text of some JSX (what the browser's textContent would give), for searching it on the
// server. Plain function components are called to read their text; nothing here may use hooks.
export function nodeText(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(nodeText).join(' ')
  if (isValidElement<{ children?: ReactNode }>(node)) {
    if (typeof node.type === 'function') {
      try {
        return nodeText((node.type as (p: unknown) => ReactNode)(node.props))
      } catch {
        return ''
      }
    }
    return nodeText(node.props.children)
  }
  return ''
}

// Text with the spaces evened out
export const flatText = (node: ReactNode) => nodeText(node).replace(/\s+/g, ' ').trim()
