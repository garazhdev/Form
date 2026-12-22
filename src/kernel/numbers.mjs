/** Parse only scalar arithmetic. Parameter names are case sensitive. */
export function numbers(params = {}) {
  const values = new Map()
  function finite(x) {
    if (!Number.isFinite(x) || Math.abs(x) > 1e6)
      throw Error('Expected finite number between -1000000 and 1000000')
    return x
  }
  for (const [key, p] of Object.entries(params)) {
    if (!/^[a-zA-Z_]\w{0,63}$/.test(key)) throw Error('Invalid parameter name ' + key)
    const n = finite(p.value)
    if ((p.min !== undefined && n < finite(p.min)) || (p.max !== undefined && n > finite(p.max)))
      throw Error(key + ' outside its allowed range')
    values.set(key, n)
  }

  return function number(source) {
    if (typeof source === 'number') return finite(source)
    if (typeof source !== 'string' || !source.length || source.length > 160)
      throw Error('Expected number or expression of up to 160 characters')
    const tokens = source.match(/(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_]\w*|\S/g) || []
    let i = 0
    const invalid = () => {
      throw Error('Invalid expression: ' + source)
    }
    function unary() {
      const token = tokens[i++]
      if (token === '-') return -unary()
      if (token === '+') return unary()
      if (token === '(') {
        const result = sum()
        if (tokens[i++] !== ')') invalid()
        return result
      }
      if (values.has(token)) return values.get(token)
      if (token === 'pi') return Math.PI
      if (!token || !/^[.\d]/.test(token)) invalid()
      return finite(Number(token))
    }
    function product() {
      let n = unary()
      while (tokens[i] === '*' || tokens[i] === '/') {
        const op = tokens[i++],
          right = unary()
        if (op === '/' && !right) throw Error('Division by zero in ' + source)
        n = finite(op === '*' ? n * right : n / right)
      }
      return n
    }
    function sum() {
      let n = product()
      while (tokens[i] === '+' || tokens[i] === '-')
        n = finite(n + (tokens[i++] === '+' ? 1 : -1) * product())
      return n
    }
    const n = sum()
    if (i !== tokens.length) invalid()
    return n
  }
}
