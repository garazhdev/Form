import { strToU8, zipSync } from 'fflate'
const escapeXml = (s) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export function threeMF(parts) {
  const xml = '<?xml version="1.0" encoding="UTF-8"?>'
  const palette = parts
    .map((p) => '<base name="' + escapeXml(p.name) + '" displaycolor="' + p.color.toUpperCase() + '"/>')
    .join('')
  const objects = parts.map((p, i) => {
    // OCCT shares positions along face boundaries but splits normals. 3MF needs shared indices.
    const ids = new Map(),
      verts = [],
      tris = [],
      points = p.positions
    function index(j) {
      const xyz = points.slice(j * 3, j * 3 + 3).map((x) => Number(x.toFixed(6))),
        key = xyz.join(',')
      if (!ids.has(key)) {
        ids.set(key, ids.size)
        verts.push('<vertex x="' + xyz[0] + '" y="' + xyz[1] + '" z="' + xyz[2] + '"/>')
      }
      return ids.get(key)
    }
    const balance = new Map()
    for (let j = 0; j < p.indices.length; j += 3) {
      const [a, b, c] = p.indices.slice(j, j + 3).map(index)
      if (a === b || b === c || c === a) continue
      for (const [u, v] of [
        [a, b],
        [b, c],
        [c, a],
      ]) {
        const k = u + ',' + v
        if (balance.has(k)) throw Error(p.name + ' has a duplicate mesh edge. Check intersecting features.')
        balance.set(k, v + ',' + u)
      }
      tris.push('<triangle v1="' + a + '" v2="' + b + '" v3="' + c + '"/>')
    }
    for (const k of balance.values())
      if (!balance.has(k)) throw Error('Open mesh on ' + p.name + '. Inspect the model or use STEP.')
    return (
      '<object id="' +
      (i + 2) +
      '" type="model" name="' +
      escapeXml(p.name) +
      '" pid="1" pindex="' +
      i +
      '"><mesh><vertices>' +
      verts.join('') +
      '</vertices><triangles>' +
      tris.join('') +
      '</triangles></mesh></object>'
    )
  })
  const model =
    xml +
    '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><basematerials id="1">' +
    palette +
    '</basematerials>' +
    objects.join('') +
    '</resources><build>' +
    parts.map((p, i) => '<item objectid="' + (i + 2) + '"/>').join('') +
    '</build></model>'
  return Buffer.from(
    zipSync({
      '[Content_Types].xml': strToU8(
        xml +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
      ),
      '_rels/.rels': strToU8(
        xml +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
      ),
      '3D/3dmodel.model': strToU8(model),
    }),
  )
}
