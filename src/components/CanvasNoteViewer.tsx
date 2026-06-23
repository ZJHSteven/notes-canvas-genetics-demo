import { useEffect, useMemo, useRef, useState } from 'react'
import type { NoteDocument } from '../lib/note-model'
import { layoutNotePages, renderPageToCanvas } from '../lib/note-layout'

function LazyCanvasPage({
  page,
}: {
  page: ReturnType<typeof layoutNotePages>[number]
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current

    if (!canvas) {
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true)
        }
      },
      {
        rootMargin: '800px 0px',
      },
    )

    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!visible || !canvasRef.current) {
      return
    }

    renderPageToCanvas(canvasRef.current, page)
  }, [page, visible])

  return (
    <canvas
      ref={canvasRef}
      className="note-canvas-page"
      aria-label={`笔记第 ${page.index + 1} 页`}
    />
  )
}

export function CanvasNoteViewer({ note }: { note: NoteDocument }) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [viewerWidth, setViewerWidth] = useState(900)

  useEffect(() => {
    const host = hostRef.current

    if (!host) {
      return
    }

    const updateWidth = () => {
      setViewerWidth(Math.max(320, Math.floor(host.clientWidth - 8)))
    }

    updateWidth()

    const observer = new ResizeObserver(() => {
      updateWidth()
    })

    observer.observe(host)

    return () => observer.disconnect()
  }, [])

  const pages = useMemo(() => layoutNotePages(note, viewerWidth), [note, viewerWidth])

  return (
    <div className="note-viewer" ref={hostRef}>
      <div className="note-meta-card">
        <div>
          <p className="note-meta-label">当前笔记</p>
          <h2>{note.title}</h2>
        </div>
        <dl className="note-meta-grid">
          <div>
            <dt>来源文件</dt>
            <dd>{note.sourceFileName}</dd>
          </div>
          <div>
            <dt>块数量</dt>
            <dd>{note.blockCount}</dd>
          </div>
          <div>
            <dt>分页结果</dt>
            <dd>{pages.length} 页</dd>
          </div>
        </dl>
      </div>

      <div className="note-page-stack">
        {pages.map((page) => (
          <LazyCanvasPage key={page.index} page={page} />
        ))}
      </div>
    </div>
  )
}
