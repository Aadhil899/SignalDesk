import { afterEach, describe, expect, it, vi } from 'vitest'
import { POST as filingPost } from '@/app/api/filing/route'
import { extractPdfText } from '@/lib/data/pdf'

function makePdf(text: string, pageCount = 1): Uint8Array {
  const stream = `BT /F1 14 Tf 50 700 Td (${text}) Tj ET`
  const fontId = pageCount + 3
  const contentStartId = fontId + 1
  const pageIds = Array.from({ length: pageCount }, (_, index) => index + 3)
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>\nendobj\n`,
    ...pageIds.map(
      (pageId, index) =>
        `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentStartId + index} 0 R >>\nendobj\n`,
    ),
    `${fontId} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`,
    ...pageIds.map((_, index) => `${contentStartId + index} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`),
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  for (const object of objects) {
    offsets.push(pdf.length)
    pdf += object
  }
  const xrefOffset = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  pdf += offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
    .join('')
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return new TextEncoder().encode(pdf)
}

describe('PDF text extraction', () => {
  afterEach(() => vi.restoreAllMocks())

  it('extracts searchable text from a valid PDF', async () => {
    const extracted = await extractPdfText(makePdf('TCS revenue grew 12 percent.'))
    expect(extracted).toMatchObject({
      text: 'TCS revenue grew 12 percent.',
      pagesExtracted: 1,
      totalPages: 1,
      truncated: false,
    })
  })

  it('returns an explicit error for non-PDF bytes', async () => {
    await expect(extractPdfText(new TextEncoder().encode('not a PDF'))).rejects.toThrow(/not a valid PDF/)
  })

  it('rejects image-only PDFs and caps extraction at the configured page limit', async () => {
    await expect(extractPdfText(makePdf(''))).rejects.toThrow(/No searchable text/)
    const extracted = await extractPdfText(makePdf('Quarterly revenue improved.', 81))
    expect(extracted).toMatchObject({ pagesExtracted: 80, totalPages: 81, truncated: true })
  })

  it('accepts a bounded PDF upload and returns extraction metadata', async () => {
    const response = await filingPost(
      new Request('http://localhost/api/filing', {
        method: 'POST',
        headers: {
          'content-type': 'application/pdf',
          'x-document-name': 'tcs-results.pdf',
          'x-real-ip': '10.0.0.1',
        },
        body: makePdf('TCS revenue grew 12 percent.'),
      }),
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toMatchObject({
      name: 'tcs-results.pdf',
      text: 'TCS revenue grew 12 percent.',
      pagesExtracted: 1,
      totalPages: 1,
      truncated: false,
    })
  })

  it('rejects unsupported content types before parsing', async () => {
    const response = await filingPost(
      new Request('http://localhost/api/filing', {
        method: 'POST',
        headers: { 'content-type': 'text/plain', 'x-real-ip': '10.0.0.2' },
        body: 'text',
      }),
    )
    expect(response.status).toBe(415)
  })

  it('rejects empty and oversized bodies and returns a clear error for invalid PDF bytes', async () => {
    const empty = await filingPost(
      new Request('http://localhost/api/filing', {
        method: 'POST',
        headers: { 'content-type': 'application/pdf', 'x-real-ip': '10.0.0.3' },
      }),
    )
    expect(empty.status).toBe(400)

    const oversized = await filingPost(
      new Request('http://localhost/api/filing', {
        method: 'POST',
        headers: { 'content-type': 'application/pdf', 'content-length': '4000001', 'x-real-ip': '10.0.0.4' },
        body: new Uint8Array([37]),
      }),
    )
    expect(oversized.status).toBe(413)

    vi.spyOn(console, 'error').mockImplementation(() => {})
    const invalid = await filingPost(
      new Request('http://localhost/api/filing', {
        method: 'POST',
        headers: { 'content-type': 'application/pdf', 'x-real-ip': '10.0.0.5' },
        body: new TextEncoder().encode('not a PDF'),
      }),
    )
    expect(invalid.status).toBe(422)
    expect(await invalid.json()).toMatchObject({ error: 'The uploaded file is not a valid PDF.' })
  })
})
