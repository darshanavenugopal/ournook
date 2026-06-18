// Minimal RFC 5545 parser used by tests.

export type IcsProp = { name: string; params: Record<string, string>; value: string }
export type IcsComponent = {
  name: string
  props: IcsProp[]
  children: IcsComponent[]
}

function unfold(text: string): string[] {
  const raw = text.split(/\r\n/)
  const out: string[] = []
  for (const line of raw) {
    if (line.startsWith(' ') || line.startsWith('\t')) {
      out[out.length - 1] = (out[out.length - 1] ?? '') + line.slice(1)
    } else {
      out.push(line)
    }
  }
  return out.filter((l) => l.length > 0)
}

function parseProp(line: string): IcsProp {
  const colon = line.indexOf(':')
  const head = line.slice(0, colon)
  const value = line.slice(colon + 1)
  const segs = head.split(';')
  const name = segs[0]
  const params: Record<string, string> = {}
  for (let i = 1; i < segs.length; i++) {
    const eq = segs[i].indexOf('=')
    params[segs[i].slice(0, eq)] = segs[i].slice(eq + 1)
  }
  return { name, params, value }
}

export function parseIcs(text: string): IcsComponent {
  const lines = unfold(text)
  const stack: IcsComponent[] = []
  let root: IcsComponent | null = null
  for (const line of lines) {
    const prop = parseProp(line)
    if (prop.name === 'BEGIN') {
      const comp: IcsComponent = { name: prop.value, props: [], children: [] }
      if (stack.length > 0) stack[stack.length - 1].children.push(comp)
      else root = comp
      stack.push(comp)
    } else if (prop.name === 'END') {
      stack.pop()
    } else {
      stack[stack.length - 1].props.push(prop)
    }
  }
  if (!root) throw new Error('empty ICS')
  return root
}

export function getProp(c: IcsComponent, name: string): IcsProp | undefined {
  return c.props.find((p) => p.name === name)
}

export function getProps(c: IcsComponent, name: string): IcsProp[] {
  return c.props.filter((p) => p.name === name)
}

export function getChildren(c: IcsComponent, name: string): IcsComponent[] {
  return c.children.filter((ch) => ch.name === name)
}
