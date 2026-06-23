/**
 * 这个文件放项目里“静态笔记数据”的公共类型与读取函数。
 * 前端只认识这些已经编译好的 JSON，不再直接解析 Markdown。
 */

/**
 * 行内文本片段。
 * 每个片段只保留 Canvas 绘制真正需要的信息：文本内容和少量样式标记。
 */
export type InlineSpan =
  | {
      type: 'break'
    }
  | {
      type: 'text'
      text: string
      marks?: {
        strong?: boolean
        emphasis?: boolean
        delete?: boolean
        inlineCode?: boolean
        link?: boolean
        href?: string
      }
    }

/**
 * 顶层块：当前最小演示只覆盖笔记样例里真正出现的几类内容。
 */
export type NoteBlock =
  | {
      type: 'heading'
      depth: number
      inlines: InlineSpan[]
    }
  | {
      type: 'paragraph'
      inlines: InlineSpan[]
    }
  | {
      type: 'thematicBreak'
    }
  | {
      type: 'list'
      ordered: boolean
      start: number
      items: Array<{
        paragraphs: InlineSpan[][]
      }>
    }
  | {
      type: 'blockquote'
      paragraphs: InlineSpan[][]
    }
  | {
      type: 'table'
      align: Array<'left' | 'right' | 'center' | null>
      rows: InlineSpan[][][]
    }
  | {
      type: 'code'
      lang: string | null
      value: string
    }

/**
 * 课程目录里的单篇笔记摘要。
 */
export interface NoteSummary {
  id: string
  title: string
  sourceFileName: string
  sourcePath: string
  blockCount: number
}

/**
 * 单课程摘要。
 */
export interface CourseSummary {
  id: string
  title: string
  noteCount: number
  notes: NoteSummary[]
}

/**
 * 首页课程目录结构。
 */
export interface CatalogData {
  generatedAt: string
  courseCount: number
  courses: CourseSummary[]
}

/**
 * 单篇笔记的完整结构。
 */
export interface NoteDocument extends NoteSummary {
  blocks: NoteBlock[]
}

/**
 * 读取课程目录。
 */
export async function fetchCatalog() {
  const response = await fetch('/generated/catalog.json')

  if (!response.ok) {
    throw new Error(`加载课程目录失败：HTTP ${response.status}`)
  }

  return (await response.json()) as CatalogData
}

/**
 * 读取单篇笔记。
 * 课程名和笔记名当前保留原始中文标题，统一通过 encodeURIComponent 编码成安全 URL。
 */
export async function fetchNote(courseId: string, noteId: string) {
  const response = await fetch(
    `/generated/notes/${encodeURIComponent(courseId)}/${encodeURIComponent(noteId)}.json`,
  )

  if (!response.ok) {
    throw new Error(`加载笔记失败：HTTP ${response.status}`)
  }

  return (await response.json()) as NoteDocument
}
