import { read, utils, type CellObject, type WorkSheet } from 'xlsx'
import { decodeBytes } from '~/lib/encoding'
import { MAX_COLS, MAX_ROWS, type Cell, type Sheet } from './SheetTable'
import { checkUnpacked } from './zip'

function toSheet(name: string, ws: WorkSheet | undefined): Sheet {
  const data = ws?.['!data'] as (CellObject | undefined)[][] | undefined
  if (!ws || !data) return { name, cols: [], rows: [], cut: false }
  // The declared range is often far larger than what is filled in (whole formatted columns): go by the cells.
  let lastRow = -1
  let lastCol = -1
  data.forEach((row, r) =>
    row?.forEach((c, i) => {
      if (c && c.t !== 'z') [lastRow, lastCol] = [Math.max(lastRow, r), Math.max(lastCol, i)]
    }),
  )
  const cut = lastRow >= MAX_ROWS || lastCol >= MAX_COLS
  const nRows = Math.min(lastRow + 1, MAX_ROWS)
  const nCols = Math.min(lastCol + 1, MAX_COLS)
  const rows: (Cell | null)[][] = Array.from({ length: nRows }, (_, r) =>
    Array.from({ length: nCols }, (_, c) => {
      const cell = data[r]?.[c]
      return { text: cell && cell.t !== 'z' ? utils.format_cell(cell) : '', num: cell?.t === 'n' || cell?.t === 'd' }
    }),
  )
  for (const m of ws['!merges'] ?? []) {
    const head = rows[m.s.r]?.[m.s.c]
    if (!head || head.rowSpan) continue // covered, or merged already (a file can repeat one merge endlessly)
    const [toR, toC] = [Math.min(m.e.r, nRows - 1), Math.min(m.e.c, nCols - 1)]
    for (let r = m.s.r; r <= toR; r++) for (let c = m.s.c; c <= toC; c++) if (r !== m.s.r || c !== m.s.c) rows[r]![c] = null
    head.rowSpan = toR - m.s.r + 1
    head.colSpan = toC - m.s.c + 1
  }
  return { name, cols: Array.from({ length: nCols }, (_, c) => utils.encode_col(c)), rows, cut }
}

/**
 * Many systems export "Excel" files that are really a web page or tab-separated text. True for those: not a ZIP (XLSX),
 * an OLE file (XLS), an older bare BIFF stream, or UTF-16, which SheetJS tells by its mark.
 */
function isText(bytes: ArrayBuffer): boolean {
  const [a, b] = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength))
  const mark = ((a ?? 0) << 8) | (b ?? 0)
  return !(mark === 0x504b || mark === 0xd0cf || a === 0x09 && (b === 0 || b === 2 || b === 4 || b === 8) || mark === 0xfffe || mark === 0xfeff)
}

/** The visible sheets of an XLSX / XLSM / XLS workbook as plain text cells, formatted the way the workbook says. */
export function readSheets(bytes: ArrayBuffer): Sheet[] {
  // One row more than shown tells whether anything was left out. Formulas and macros are not even read.
  const opts = { dense: true, sheetRows: MAX_ROWS + 1, cellFormula: false, cellHTML: false, bookVBA: false }
  checkUnpacked(bytes)
  // Text is decoded as in the text viewer (UTF-8, else GB18030) and kept as written: long numbers there are often IDs.
  const wb = isText(bytes) ? read(decodeBytes(bytes).text, { ...opts, type: 'string', raw: true }) : read(bytes, opts)
  const hidden = wb.Workbook?.Sheets ?? []
  return wb.SheetNames.filter((_, i) => !hidden[i]?.Hidden).map((n) => toSheet(n, wb.Sheets[n]))
}
