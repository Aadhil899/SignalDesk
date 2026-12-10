import 'server-only'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { INPUT_LIMITS } from '@/lib/config'

export interface PdfTextExtraction {
  text: string
  pagesExtracted: number
  totalPages: number
  truncated: boolean
}

export async function extractPdfText(bytes: Uint8Array): Promise<PdfTextExtraction> {
  if (bytes.byteLength < 5 || new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') {
    throw new Error('The uploaded file is not a valid PDF.')
  }

  const task = getDocument({ data: bytes, useSystemFonts: true })
  const pdf = await task.promise
  try {
    const pageLimit = Math.min(pdf.numPages, INPUT_LIMITS.documentPdfMaxPages)
    const pages: string[] = []
    let textLength = 0
    let pagesExtracted = 0

    for (let pageNumber = 1; pageNumber <= pageLimit && textLength < INPUT_LIMITS.documentMaxChars; pageNumber++) {
      const page = await pdf.getPage(pageNumber)
      const content = await page.getTextContent()
      const pageText = content.items
        .flatMap((item) => ('str' in item ? [`${item.str}${item.hasEOL ? '\n' : ' '}`] : []))
        .join('')
        .trim()

      pagesExtracted++
      if (pageText) {
        pages.push(pageText)
        textLength += pageText.length + 2
      }
    }

    const text = pages.join('\n\n').slice(0, INPUT_LIMITS.documentMaxChars).trim()
    if (!text) throw new Error('No searchable text was found. Scanned PDFs require OCR before upload.')

    return {
      text,
      pagesExtracted,
      totalPages: pdf.numPages,
      truncated: pagesExtracted < pdf.numPages || textLength > INPUT_LIMITS.documentMaxChars,
    }
  } finally {
    await task.destroy()
  }
}
