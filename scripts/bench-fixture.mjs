// Independent furniture regression case. All dimensions in mm.
export function entryBench() {
  const parts = []
  function add(id, name, size, move, color = '#cba16a', options = {}) {
    const { shape, ...meta } = options
    parts.push({ id, name, color, material: 'Oak', shape: shape ?? { op: 'box', size }, move, ...meta })
  }
  for (let i = 0; i < 3; i++)
    add(
      'seat' + i,
      'Seat board ' + (i + 1),
      ['width', '(depth-2*gap)/3', 'stock'],
      [0, i - 1 + '*(depth+gap)/3', 'height-stock/2'],
      ['#c59c6c', '#d4ad7b', '#cba16a'][i],
    )
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'Left' : 'Right',
      at = s + '*(width/2-55-stock/2)'
    const arch = Array.from({ length: 17 }, (_, i) => [
      -135 + (270 * i) / 16,
      Math.round(27 * Math.sin((i * Math.PI) / 16) * 100) / 100,
    ])
    const shape = {
      op: 'extrude',
      label: 'Arched end panel',
      height: 'stock',
      points: [
        ['-depth/2+12', 0],
        ...arch,
        ['depth/2-12', 0],
        ['depth/2-12', 'height-stock'],
        ['-depth/2+12', 'height-stock'],
      ],
      rotate: [90, 0, 90],
    }
    add('end' + parts.length, side + ' end panel', null, [at, 0, 0], '#b78d5b', { shape })
    const x = s + '*(width/2-55-stock-15)'
    add(
      'support' + parts.length,
      side + ' shelf cleat',
      [30, 'depth-46', 32],
      [x, 0, 'level-stock-16'],
      '#a87b4b',
    )
  }
  for (const s of [-1, 1]) {
    const front = s === -1 ? 'Front' : 'Back'
    add(
      'rail' + parts.length,
      front + ' seat rail',
      ['width-110-stock*2', 23, 62],
      [0, s + '*(depth/2-40)', 'height-stock-31'],
      '#bb905b',
    )
  }
  add('cross', 'Cross piece', [26, 'depth-103', 62], [0, 0, 'height-stock-31'], '#c39261')
  for (let i = 0; i < 4; i++)
    add(
      'shelf' + i,
      'Shelf slat ' + (i + 1),
      ['width-112-stock*2', '(depth-48-gap*3)/4', 'stock'],
      [0, i - 1.5 + '*(depth-48+gap)/4', 'level-stock/2'],
      '#c59762',
    )
  add('tie', 'Shelf tie', [35, 'depth-48', 24], [0, 0, 'level-stock-12'], '#be8b54')
  const params = Object.fromEntries(
    Object.entries({ width: 1040, depth: 385, height: 455, stock: 24, level: 166, gap: 7 }).map(
      ([key, value]) => [key, { value, unit: 'mm' }],
    ),
  )
  return { version: 1, name: 'Entryway shoe bench', params, parts, scene: 'bench', process: 'wood' }
}
