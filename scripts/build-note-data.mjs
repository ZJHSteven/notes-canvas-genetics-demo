/**
 * 这个脚本负责把 data 目录里的 Markdown 笔记在编译期转换成前端可直接读取的静态 JSON。
 *
 * 设计目标：
 * 1. 前端不再做 Markdown 语法解析，只消费预处理后的块结构数据。
 * 2. 课程目录和笔记目录在构建时一次性扫描，输出课程导航索引。
 * 3. 只导出当前演示规则允许公开的笔记：Notes 目录下，文件名满足 “数字-标题.md”。
 * 4. 表格要保留为结构化数据，交给前端 Canvas 阅读器绘制，而不是退化成纯文本。
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'

/**
 * 通过当前脚本文件的 URL 反推出脚本所在目录，避免依赖运行时 cwd 的偶然正确。
 */
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

/**
 * 项目根目录。脚本位于 scripts/，所以根目录就是它的上一层。
 */
const projectRoot = path.resolve(__dirname, '..')

/**
 * 原始样例数据目录。当前先只服务于用户要求的单课程演示项目。
 */
const dataRoot = path.join(projectRoot, 'data')

/**
 * 生成后的静态 JSON 输出目录。
 * 放在 public 下是为了让 Vite 在开发和构建时都能直接把它当静态资源处理。
 */
const outputRoot = path.join(projectRoot, 'public', 'generated')

/**
 * 课程笔记的公开规则。
 * 当前规则非常保守：只收 Notes 目录下以 “数字-” 开头的 Markdown。
 */
const noteFilePattern = /^\d+-.*\.md$/u

/**
 * 创建一个 remark 处理器。
 * 这里只需要“解析”能力，不需要把 Markdown 再转回 HTML，所以不使用 rehype。
 */
const processor = unified().use(remarkParse).use(remarkGfm)

/**
 * 递归删除旧生成目录，确保每次构建得到的 generated 目录只包含本次扫描结果。
 */
async function resetOutputDirectory() {
  await fs.rm(outputRoot, { force: true, recursive: true })
  await fs.mkdir(path.join(outputRoot, 'notes'), { recursive: true })
}

/**
 * 读取 data 根目录下所有课程目录。
 * 当前只认一级目录，保持规则简单直观，方便后续人工复制课程目录进来。
 */
async function readCourseDirectories() {
  const entries = await fs.readdir(dataRoot, { withFileTypes: true })
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name)
}

/**
 * 读取一个课程目录下符合规则的 Markdown 笔记文件，并按自然顺序排序。
 */
async function readNoteFiles(courseName) {
  const notesDirectory = path.join(dataRoot, courseName, 'Notes')
  const entries = await fs.readdir(notesDirectory, { withFileTypes: true })

  return entries
    .filter((entry) => entry.isFile() && noteFilePattern.test(entry.name))
    .map((entry) => entry.name)
    .sort((left, right) =>
      left.localeCompare(right, 'zh-Hans-CN-u-kn-true', {
        numeric: true,
        sensitivity: 'base',
      }),
    )
}

/**
 * 生成一个稳定的笔记 ID。
 * ID 要能和生成出来的 JSON 文件名、URL 参数长期对应，所以这里只去掉 `.md` 扩展名，
 * 不额外删除课程序号，避免不同笔记标题相近时互相撞名。
 */
function getNoteIdFromFilename(fileName) {
  return fileName.replace(/\.md$/iu, '')
}

/**
 * 从文件名生成面向读者展示的课次标题。
 *
 * 为什么不用 Markdown 正文里的一级标题：
 * - 很多课堂笔记正文 H1 是“医学基础”“课堂笔记”这类通用标题，放到课程列表里没有辨识度。
 * - Notes 文件名才是人工整理过的课次标题，例如 `1-消化病理：食管、胃...md`。
 *
 * 清洗规则：
 * - 先去掉 `.md` 扩展名。
 * - 再去掉开头的数字序号和连接符，例如 `1-开课介绍` -> `开课介绍`。
 * - `PBL1-Case...` 这种不是普通课程序号，保留原样，因为它本身就是标题信息。
 */
function getDisplayTitleFromFilename(fileName) {
  return getNoteIdFromFilename(fileName).replace(/^\d+\s*[-_—–.、]\s*/u, '').trim()
}

/**
 * 把 Markdown AST 里的行内节点转换成前端可消费的 span 数组。
 * 这里保留常见的加粗、斜体、删除线、行内代码和链接。
 */
function extractInlineSpans(nodes, inheritedMarks = {}) {
  const spans = []

  for (const node of nodes ?? []) {
    if (node.type === 'text') {
      spans.push({
        type: 'text',
        text: node.value,
        marks: { ...inheritedMarks },
      })
      continue
    }

    if (node.type === 'inlineCode') {
      spans.push({
        type: 'text',
        text: node.value,
        marks: { ...inheritedMarks, inlineCode: true },
      })
      continue
    }

    if (node.type === 'break') {
      spans.push({
        type: 'break',
      })
      continue
    }

    if (node.type === 'strong') {
      spans.push(
        ...extractInlineSpans(node.children, {
          ...inheritedMarks,
          strong: true,
        }),
      )
      continue
    }

    if (node.type === 'emphasis') {
      spans.push(
        ...extractInlineSpans(node.children, {
          ...inheritedMarks,
          emphasis: true,
        }),
      )
      continue
    }

    if (node.type === 'delete') {
      spans.push(
        ...extractInlineSpans(node.children, {
          ...inheritedMarks,
          delete: true,
        }),
      )
      continue
    }

    if (node.type === 'link') {
      spans.push(
        ...extractInlineSpans(node.children, {
          ...inheritedMarks,
          link: true,
          href: node.url,
        }),
      )
      continue
    }

    if (node.children) {
      spans.push(...extractInlineSpans(node.children, inheritedMarks))
    }
  }

  return mergeAdjacentTextSpans(spans)
}

/**
 * 为了减少前端绘制时的 segment 数量，构建阶段先把相邻且样式一致的文本片段合并。
 */
function mergeAdjacentTextSpans(spans) {
  const merged = []

  for (const span of spans) {
    const previous = merged.at(-1)

    if (
      previous &&
      previous.type === 'text' &&
      span.type === 'text' &&
      JSON.stringify(previous.marks) === JSON.stringify(span.marks)
    ) {
      previous.text += span.text
      continue
    }

    merged.push(span)
  }

  return merged
}

/**
 * 提取列表项中的正文。
 * 当前样例里列表项绝大多数是单段落或少量多段落说明，所以输出为 paragraphs 数组。
 */
function extractListItemParagraphs(listItemNode) {
  const paragraphs = []

  for (const child of listItemNode.children ?? []) {
    if (child.type === 'paragraph') {
      paragraphs.push(extractInlineSpans(child.children))
      continue
    }

    if (child.type === 'list') {
      child.children?.forEach((nestedItem, nestedIndex) => {
        const nestedParagraphs = extractListItemParagraphs(nestedItem)
        for (const paragraph of nestedParagraphs) {
          paragraphs.push([
            {
              type: 'text',
              text: child.ordered ? `${(child.start ?? 1) + nestedIndex}. ` : '• ',
              marks: { strong: true },
            },
            ...paragraph,
          ])
        }
      })
      continue
    }

    if (child.children) {
      paragraphs.push(extractInlineSpans(child.children))
    }
  }

  return paragraphs
}

/**
 * 提取引用块中的段落。
 * 当前演示里先把引用看作“有边框样式的多段正文块”。
 */
function extractQuoteParagraphs(blockquoteNode) {
  const paragraphs = []

  for (const child of blockquoteNode.children ?? []) {
    if (child.type === 'paragraph') {
      paragraphs.push(extractInlineSpans(child.children))
      continue
    }

    if (child.type === 'list') {
      child.children?.forEach((listItem, index) => {
        const nestedParagraphs = extractListItemParagraphs(listItem)
        nestedParagraphs.forEach((paragraph, paragraphIndex) => {
          const prefix =
            paragraphIndex === 0
              ? [
                  {
                    type: 'text',
                    text: `${index + 1}. `,
                    marks: { strong: true },
                  },
                ]
              : []

          paragraphs.push([...prefix, ...paragraph])
        })
      })
      continue
    }
  }

  return paragraphs
}

/**
 * 将单个 Markdown 顶层块转换成项目内部的块结构。
 */
function convertBlock(node) {
  if (node.type === 'heading') {
    return {
      type: 'heading',
      depth: node.depth,
      inlines: extractInlineSpans(node.children),
    }
  }

  if (node.type === 'paragraph') {
    return {
      type: 'paragraph',
      inlines: extractInlineSpans(node.children),
    }
  }

  if (node.type === 'thematicBreak') {
    return {
      type: 'thematicBreak',
    }
  }

  if (node.type === 'list') {
    return {
      type: 'list',
      ordered: Boolean(node.ordered),
      start: node.start ?? 1,
      items: node.children.map((item) => ({
        paragraphs: extractListItemParagraphs(item),
      })),
    }
  }

  if (node.type === 'blockquote') {
    return {
      type: 'blockquote',
      paragraphs: extractQuoteParagraphs(node),
    }
  }

  if (node.type === 'table') {
    return {
      type: 'table',
      align: node.align ?? [],
      rows: node.children.map((row) =>
        row.children.map((cell) => extractInlineSpans(cell.children)),
      ),
    }
  }

  if (node.type === 'code') {
    return {
      type: 'code',
      lang: node.lang ?? null,
      value: node.value,
    }
  }

  return null
}

/**
 * 把整篇 Markdown 转成块数组，并顺手去掉构建阶段不打算渲染的空块。
 */
function convertMarkdownTree(tree) {
  return tree.children.map(convertBlock).filter(Boolean)
}

/**
 * 构建课程目录与每篇笔记的独立 JSON 文件。
 */
async function buildCourseData(courseName) {
  const noteFiles = await readNoteFiles(courseName)
  const courseOutputDirectory = path.join(outputRoot, 'notes', courseName)

  await fs.mkdir(courseOutputDirectory, { recursive: true })

  const notes = []

  for (const fileName of noteFiles) {
    const sourcePath = path.join(dataRoot, courseName, 'Notes', fileName)
    const markdown = await fs.readFile(sourcePath, 'utf8')
    const parsedTree = processor.parse(markdown)
    const blocks = convertMarkdownTree(parsedTree)
    const noteId = getNoteIdFromFilename(fileName)
    const noteTitle = getDisplayTitleFromFilename(fileName) || noteId

    const noteRecord = {
      id: noteId,
      title: noteTitle,
      sourceFileName: fileName,
      sourcePath: path.relative(projectRoot, sourcePath).replaceAll('\\', '/'),
      blockCount: blocks.length,
      blocks,
    }

    await fs.writeFile(
      path.join(courseOutputDirectory, `${noteId}.json`),
      `${JSON.stringify(noteRecord, null, 2)}\n`,
      'utf8',
    )

    notes.push({
      id: noteId,
      title: noteTitle,
      sourceFileName: fileName,
      sourcePath: noteRecord.sourcePath,
      blockCount: blocks.length,
    })
  }

  return {
    id: courseName,
    title: courseName,
    noteCount: notes.length,
    notes,
  }
}

/**
 * 主构建入口。
 */
async function main() {
  await resetOutputDirectory()

  const courseNames = await readCourseDirectories()
  const courses = []

  for (const courseName of courseNames) {
    const courseData = await buildCourseData(courseName)
    if (courseData.noteCount === 0) {
      continue
    }

    courses.push(courseData)
  }

  const catalog = {
    generatedAt: new Date().toISOString(),
    courseCount: courses.length,
    courses,
  }

  await fs.writeFile(
    path.join(outputRoot, 'catalog.json'),
    `${JSON.stringify(catalog, null, 2)}\n`,
    'utf8',
  )

  console.log(
    `已生成 ${courses.length} 门课程的静态数据，共 ${courses.reduce((sum, course) => sum + course.noteCount, 0)} 篇笔记。`,
  )
}

main().catch((error) => {
  console.error('生成静态笔记数据失败：', error)
  process.exitCode = 1
})
