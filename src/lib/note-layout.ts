import type { InlineSpan, NoteBlock, NoteDocument } from './note-model'

type DrawItem =
  | {
      kind: 'textLine'
      x: number
      y: number
      lineHeight: number
      segments: StyledSegment[]
      prefix?: string
      prefixGap?: number
      prefixFont?: string
      prefixColor?: string
      quoteBar?: boolean
    }
  | {
      kind: 'rule'
      y: number
    }
  | {
      kind: 'codeBlock'
      x: number
      y: number
      width: number
      height: number
      lines: string[]
      lang: string | null
    }
  | {
      kind: 'tableHeader'
      y: number
      columns: TableColumn[]
      row: TableRowLayout
    }
  | {
      kind: 'tableRow'
      y: number
      columns: TableColumn[]
      row: TableRowLayout
      zebra: boolean
    }

interface StyledSegment {
  text: string
  font: string
  color: string
  strike: boolean
  inlineCode: boolean
}

interface TableColumn {
  x: number
  width: number
  align: CanvasTextAlign
}

interface TableRowLayout {
  height: number
  cells: Array<{
    lines: StyledSegment[][]
    lineHeight: number
  }>
}

export interface NotePage {
  index: number
  width: number
  height: number
  items: DrawItem[]
}

interface LayoutConfig {
  pageWidth: number
  pageHeight: number
  paddingX: number
  paddingTop: number
  paddingBottom: number
  contentWidth: number
}

const typography = {
  title: {
    fontSize: 28,
    lineHeight: 42,
    font: '700 28px "Noto Sans SC", "Microsoft YaHei", sans-serif',
  },
  heading2: {
    fontSize: 24,
    lineHeight: 36,
    font: '700 24px "Noto Sans SC", "Microsoft YaHei", sans-serif',
  },
  heading3: {
    fontSize: 20,
    lineHeight: 31,
    font: '700 20px "Noto Sans SC", "Microsoft YaHei", sans-serif',
  },
  body: {
    fontSize: 18,
    lineHeight: 31,
    font: '400 18px "Noto Sans SC", "Microsoft YaHei", sans-serif',
  },
  bodyStrong: {
    font: '700 18px "Noto Sans SC", "Microsoft YaHei", sans-serif',
  },
  bodyEmphasis: {
    font: 'italic 400 18px "Noto Sans SC", "Microsoft YaHei", sans-serif',
  },
  code: {
    fontSize: 16,
    lineHeight: 26,
    font: '400 16px "Cascadia Mono", "Consolas", monospace',
  },
  smallCode: {
    font: '400 16px "Cascadia Mono", "Consolas", monospace',
  },
}

const palette = {
  pageBackground: '#fffdf8',
  pageBorder: '#dfd7c5',
  body: '#1f1b16',
  heading: '#17120f',
  muted: '#7e6f5b',
  accent: '#b38f4d',
  rule: '#ddd2c0',
  quoteBar: '#b38f4d',
  quoteText: '#3b3025',
  codeBackground: '#f2eadf',
  codeBorder: '#d8c6ae',
  codeText: '#3d2d18',
  tableHeaderBackground: '#efe3cf',
  tableRowBackground: '#fffaf1',
  tableAltBackground: '#fbf2e4',
  tableBorder: '#d8c7aa',
  inlineCodeBackground: '#f4ecdf',
  inlineCodeBorder: '#d8c6ae',
  inlineCodeText: '#5a2f1e',
  link: '#1d5f9b',
}

function createMeasureContext() {
  const canvas = document.createElement('canvas')
  return canvas.getContext('2d')!
}

function convertInlineSpansToSegments(spans: InlineSpan[]) {
  const segments: StyledSegment[] = []

  for (const span of spans) {
    if (span.type === 'break') {
      segments.push({
        text: '\n',
        font: typography.body.font,
        color: palette.body,
        strike: false,
        inlineCode: false,
      })
      continue
    }

    const isCode = Boolean(span.marks?.inlineCode)
    const isStrong = Boolean(span.marks?.strong)
    const isEmphasis = Boolean(span.marks?.emphasis)
    const isDelete = Boolean(span.marks?.delete)
    const isLink = Boolean(span.marks?.link)

    let font = typography.body.font

    if (isCode) {
      font = typography.smallCode.font
    } else if (isStrong) {
      font = typography.bodyStrong.font
    } else if (isEmphasis) {
      font = typography.bodyEmphasis.font
    }

    segments.push({
      text: span.text,
      font,
      color: isLink ? palette.link : isCode ? palette.inlineCodeText : palette.body,
      strike: isDelete,
      inlineCode: isCode,
    })
  }

  return segments
}

function wrapSegments(
  context: CanvasRenderingContext2D,
  segments: StyledSegment[],
  maxWidth: number,
) {
  const lines: StyledSegment[][] = []
  let currentLine: StyledSegment[] = []
  let currentWidth = 0

  function flushLine() {
    lines.push(currentLine)
    currentLine = []
    currentWidth = 0
  }

  function appendCharacter(segment: StyledSegment, character: string, characterWidth: number) {
    const previous = currentLine.at(-1)

    if (
      previous &&
      previous.font === segment.font &&
      previous.color === segment.color &&
      previous.strike === segment.strike &&
      previous.inlineCode === segment.inlineCode
    ) {
      previous.text += character
    } else {
      currentLine.push({
        ...segment,
        text: character,
      })
    }

    currentWidth += characterWidth
  }

  for (const segment of segments) {
    for (const character of segment.text) {
      if (character === '\n') {
        flushLine()
        continue
      }

      context.font = segment.font
      const characterWidth = context.measureText(character).width

      if (currentWidth > 0 && currentWidth + characterWidth > maxWidth) {
        flushLine()
      }

      appendCharacter(segment, character, characterWidth)
    }
  }

  if (currentLine.length > 0 || lines.length === 0) {
    flushLine()
  }

  return lines
}

function createEmptyPage(config: LayoutConfig, index: number): NotePage {
  return {
    index,
    width: config.pageWidth,
    height: config.pageHeight,
    items: [],
  }
}

export function layoutNotePages(note: NoteDocument, viewerWidth: number) {
  const pageWidth = Math.max(320, Math.min(980, viewerWidth))
  const pageHeight = Math.max(980, Math.round(pageWidth * 1.4))
  const paddingX = Math.max(24, Math.round(pageWidth * 0.08))
  const paddingTop = Math.max(28, Math.round(pageWidth * 0.06))
  const paddingBottom = Math.max(34, Math.round(pageWidth * 0.07))
  const config: LayoutConfig = {
    pageWidth,
    pageHeight,
    paddingX,
    paddingTop,
    paddingBottom,
    contentWidth: pageWidth - paddingX * 2,
  }

  const context = createMeasureContext()
  const pages: NotePage[] = [createEmptyPage(config, 0)]
  let currentPage = pages[0]
  let cursorY = config.paddingTop
  const bottomLimit = config.pageHeight - config.paddingBottom

  function ensureSpace(requiredHeight: number) {
    if (cursorY + requiredHeight <= bottomLimit || cursorY === config.paddingTop) {
      return
    }

    currentPage = createEmptyPage(config, pages.length)
    pages.push(currentPage)
    cursorY = config.paddingTop
  }

  function pushTextLine(item: Omit<Extract<DrawItem, { kind: 'textLine' }>, 'kind' | 'y'>) {
    ensureSpace(item.lineHeight)
    currentPage.items.push({
      kind: 'textLine',
      y: cursorY,
      ...item,
    })
    cursorY += item.lineHeight
  }

  function layoutHeading(block: Extract<NoteBlock, { type: 'heading' }>) {
    const headingStyle =
      block.depth <= 1 ? typography.title : block.depth === 2 ? typography.heading2 : typography.heading3
    const baseSegments = convertInlineSpansToSegments(block.inlines).map((segment) => ({
      ...segment,
      font: headingStyle.font,
      color: palette.heading,
    }))
    const lines = wrapSegments(context, baseSegments, config.contentWidth)
    const gapBefore = block.depth <= 1 ? 0 : 20
    const gapAfter = block.depth <= 1 ? 22 : 14

    cursorY += gapBefore

    for (const line of lines) {
      pushTextLine({
        x: config.paddingX,
        lineHeight: headingStyle.lineHeight,
        segments: line,
      })
    }

    cursorY += gapAfter
  }

  function layoutParagraph(block: Extract<NoteBlock, { type: 'paragraph' }>) {
    const lines = wrapSegments(
      context,
      convertInlineSpansToSegments(block.inlines),
      config.contentWidth,
    )

    for (const line of lines) {
      pushTextLine({
        x: config.paddingX,
        lineHeight: typography.body.lineHeight,
        segments: line,
      })
    }

    cursorY += 12
  }

  function layoutList(block: Extract<NoteBlock, { type: 'list' }>) {
    const labelWidth = 34
    const lineX = config.paddingX + labelWidth
    const maxWidth = config.contentWidth - labelWidth

    block.items.forEach((item, itemIndex) => {
      item.paragraphs.forEach((paragraph, paragraphIndex) => {
        const lines = wrapSegments(
          context,
          convertInlineSpansToSegments(paragraph),
          maxWidth,
        )

        lines.forEach((line, lineIndex) => {
          const shouldShowPrefix = paragraphIndex === 0 && lineIndex === 0
          const prefix = block.ordered ? `${block.start + itemIndex}.` : '•'

          pushTextLine({
            x: lineX,
            lineHeight: typography.body.lineHeight,
            segments: line,
            prefix: shouldShowPrefix ? prefix : undefined,
            prefixGap: 12,
            prefixFont: typography.bodyStrong.font,
            prefixColor: palette.accent,
          })
        })

        cursorY += paragraphIndex === item.paragraphs.length - 1 ? 6 : 2
      })
    })

    cursorY += 8
  }

  function layoutBlockquote(block: Extract<NoteBlock, { type: 'blockquote' }>) {
    const quoteOffset = 22
    const maxWidth = config.contentWidth - quoteOffset

    cursorY += 6

    for (const paragraph of block.paragraphs) {
      const lines = wrapSegments(
        context,
        convertInlineSpansToSegments(paragraph).map((segment) => ({
          ...segment,
          color: segment.inlineCode ? palette.inlineCodeText : palette.quoteText,
        })),
        maxWidth,
      )

      for (const line of lines) {
        pushTextLine({
          x: config.paddingX + quoteOffset,
          lineHeight: typography.body.lineHeight,
          segments: line,
          quoteBar: true,
        })
      }

      cursorY += 4
    }

    cursorY += 8
  }

  function layoutRule() {
    ensureSpace(24)
    currentPage.items.push({
      kind: 'rule',
      y: cursorY + 10,
    })
    cursorY += 24
  }

  function layoutCodeBlock(block: Extract<NoteBlock, { type: 'code' }>) {
    const lines = block.value.split(/\r?\n/u)
    const lineHeight = typography.code.lineHeight
    const boxHeight = 20 + lines.length * lineHeight

    ensureSpace(boxHeight)

    currentPage.items.push({
      kind: 'codeBlock',
      x: config.paddingX,
      y: cursorY,
      width: config.contentWidth,
      height: boxHeight,
      lines,
      lang: block.lang,
    })

    cursorY += boxHeight + 14
  }

  function createTableColumns(columnCount: number, align: Array<'left' | 'right' | 'center' | null>) {
    const rawColumnWidth = config.contentWidth / columnCount

    return Array.from({ length: columnCount }, (_, columnIndex) => {
      const x = config.paddingX + rawColumnWidth * columnIndex
      const width = rawColumnWidth
      const textAlign =
        align[columnIndex] === 'center'
          ? 'center'
          : align[columnIndex] === 'right'
            ? 'right'
            : 'left'

      return {
        x,
        width,
        align: textAlign as CanvasTextAlign,
      }
    })
  }

  function buildTableRowLayout(columns: TableColumn[], row: InlineSpan[][]) {
    const cells = row.map((cell, columnIndex) => {
      const column = columns[columnIndex]
      const lines = wrapSegments(
        context,
        convertInlineSpansToSegments(cell),
        Math.max(60, column.width - 18),
      )

      return {
        lines,
        lineHeight: typography.body.lineHeight,
      }
    })

    const height =
      Math.max(
        ...cells.map((cell) => cell.lines.length * cell.lineHeight + 18),
      ) || 42

    return {
      height,
      cells,
    }
  }

  function layoutTable(block: Extract<NoteBlock, { type: 'table' }>) {
    if (block.rows.length === 0) {
      return
    }

    const columnCount = Math.max(...block.rows.map((row) => row.length))
    const columns = createTableColumns(columnCount, block.align)
    const headerRow = buildTableRowLayout(columns, block.rows[0])
    let zebra = false

    const pushTableHeader = () => {
      ensureSpace(headerRow.height)
      currentPage.items.push({
        kind: 'tableHeader',
        y: cursorY,
        columns,
        row: headerRow,
      })
      cursorY += headerRow.height
    }

    pushTableHeader()

    for (const bodyRow of block.rows.slice(1)) {
      const rowLayout = buildTableRowLayout(columns, bodyRow)

      if (cursorY + rowLayout.height > bottomLimit && cursorY !== config.paddingTop) {
        currentPage = createEmptyPage(config, pages.length)
        pages.push(currentPage)
        cursorY = config.paddingTop
        pushTableHeader()
      }

      currentPage.items.push({
        kind: 'tableRow',
        y: cursorY,
        columns,
        row: rowLayout,
        zebra,
      })

      zebra = !zebra
      cursorY += rowLayout.height
    }

    cursorY += 16
  }

  for (const block of note.blocks) {
    if (block.type === 'heading') {
      layoutHeading(block)
      continue
    }

    if (block.type === 'paragraph') {
      layoutParagraph(block)
      continue
    }

    if (block.type === 'list') {
      layoutList(block)
      continue
    }

    if (block.type === 'blockquote') {
      layoutBlockquote(block)
      continue
    }

    if (block.type === 'thematicBreak') {
      layoutRule()
      continue
    }

    if (block.type === 'code') {
      layoutCodeBlock(block)
      continue
    }

    if (block.type === 'table') {
      layoutTable(block)
    }
  }

  return pages
}

export function renderPageToCanvas(canvas: HTMLCanvasElement, page: NotePage) {
  const dpr = window.devicePixelRatio || 1
  const context = canvas.getContext('2d')

  if (!context) {
    return
  }

  canvas.width = Math.floor(page.width * dpr)
  canvas.height = Math.floor(page.height * dpr)
  canvas.style.width = `${page.width}px`
  canvas.style.height = `${page.height}px`

  context.setTransform(dpr, 0, 0, dpr, 0, 0)
  context.clearRect(0, 0, page.width, page.height)

  context.fillStyle = palette.pageBackground
  context.fillRect(0, 0, page.width, page.height)

  context.strokeStyle = palette.pageBorder
  context.lineWidth = 1
  context.strokeRect(0.5, 0.5, page.width - 1, page.height - 1)

  for (const item of page.items) {
    if (item.kind === 'rule') {
      context.strokeStyle = palette.rule
      context.lineWidth = 1
      context.beginPath()
      context.moveTo(42, item.y)
      context.lineTo(page.width - 42, item.y)
      context.stroke()
      continue
    }

    if (item.kind === 'codeBlock') {
      context.fillStyle = palette.codeBackground
      context.strokeStyle = palette.codeBorder
      context.lineWidth = 1
      roundRect(context, item.x, item.y, item.width, item.height, 12)
      context.fill()
      context.stroke()

      context.font = '700 13px "Noto Sans SC", "Microsoft YaHei", sans-serif'
      context.fillStyle = palette.muted
      if (item.lang) {
        context.fillText(item.lang, item.x + 16, item.y + 18)
      }

      context.font = typography.code.font
      context.fillStyle = palette.codeText
      item.lines.forEach((line, index) => {
        context.fillText(line, item.x + 16, item.y + 30 + typography.code.lineHeight * (index + 0.5))
      })
      continue
    }

    if (item.kind === 'tableHeader' || item.kind === 'tableRow') {
      const isHeader = item.kind === 'tableHeader'
      const rowBackground = isHeader
        ? palette.tableHeaderBackground
        : item.zebra
          ? palette.tableAltBackground
          : palette.tableRowBackground
      const tableWidth = item.columns.at(-1)!.x + item.columns.at(-1)!.width - item.columns[0].x

      context.fillStyle = rowBackground
      context.strokeStyle = palette.tableBorder
      context.lineWidth = 1
      context.fillRect(item.columns[0].x, item.y, tableWidth, item.row.height)
      context.strokeRect(item.columns[0].x, item.y, tableWidth, item.row.height)

      item.columns.forEach((column, columnIndex) => {
        if (columnIndex > 0) {
          context.beginPath()
          context.moveTo(column.x, item.y)
          context.lineTo(column.x, item.y + item.row.height)
          context.stroke()
        }

        const cell = item.row.cells[columnIndex]
        if (!cell) {
          return
        }

        cell.lines.forEach((line, lineIndex) => {
          let cursorX = column.x + 10
          const baselineY = item.y + 18 + cell.lineHeight * lineIndex + cell.lineHeight * 0.72

          for (const segment of line) {
            context.font = isHeader ? typography.bodyStrong.font : segment.font
            context.fillStyle = isHeader ? palette.heading : segment.color
            context.fillText(segment.text, cursorX, baselineY)
            cursorX += context.measureText(segment.text).width
          }
        })
      })

      continue
    }

    if (item.kind === 'textLine') {
      if (item.quoteBar) {
        context.strokeStyle = palette.quoteBar
        context.lineWidth = 3
        context.beginPath()
        context.moveTo(42, item.y + 4)
        context.lineTo(42, item.y + item.lineHeight - 6)
        context.stroke()
      }

      let cursorX = item.x

      if (item.prefix) {
        context.font = item.prefixFont ?? typography.bodyStrong.font
        context.fillStyle = item.prefixColor ?? palette.accent
        context.fillText(item.prefix, cursorX, item.y + item.lineHeight * 0.74)
        cursorX += context.measureText(item.prefix).width + (item.prefixGap ?? 8)
      }

      for (const segment of item.segments) {
        context.font = segment.font
        const baselineY = item.y + item.lineHeight * 0.74
        const textWidth = context.measureText(segment.text).width

        if (segment.inlineCode) {
          context.fillStyle = palette.inlineCodeBackground
          roundRect(context, cursorX - 2, item.y + 5, textWidth + 8, item.lineHeight - 10, 8)
          context.fill()
          context.strokeStyle = palette.inlineCodeBorder
          context.lineWidth = 1
          context.stroke()
        }

        context.fillStyle = segment.color
        context.fillText(segment.text, cursorX + (segment.inlineCode ? 2 : 0), baselineY)

        if (segment.strike) {
          context.strokeStyle = segment.color
          context.lineWidth = 1.5
          context.beginPath()
          context.moveTo(cursorX, item.y + item.lineHeight * 0.48)
          context.lineTo(cursorX + textWidth, item.y + item.lineHeight * 0.48)
          context.stroke()
        }

        cursorX += textWidth + (segment.inlineCode ? 4 : 0)
      }
    }
  }
}

function roundRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  context.beginPath()
  context.moveTo(x + radius, y)
  context.arcTo(x + width, y, x + width, y + height, radius)
  context.arcTo(x + width, y + height, x, y + height, radius)
  context.arcTo(x, y + height, x, y, radius)
  context.arcTo(x, y, x + width, y, radius)
  context.closePath()
}
