import { useEffect, useMemo, useState } from 'react'
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useParams,
} from 'react-router-dom'
import { CanvasNoteViewer } from './components/CanvasNoteViewer'
import {
  fetchCatalog,
  fetchNote,
  type CatalogData,
  type NoteDocument,
} from './lib/note-model'
import './App.css'

function HomePage({ catalog }: { catalog: CatalogData }) {
  return (
    <main className="page-shell">
      <section className="hero-panel">
        <h1>张家赫的笔记小站</h1>
      </section>

      <section className="course-grid-section">
        <div className="section-heading">
          <h2>笔记导航</h2>
        </div>

        <div className="course-grid">
          {catalog.courses.map((course) => (
            <Link key={course.id} to={`/course/${encodeURIComponent(course.id)}`} className="course-card">
              <p className="course-card-label">课程</p>
              <h3>{course.title}</h3>
              <p>{course.noteCount} 篇笔记</p>
            </Link>
          ))}
        </div>
      </section>
    </main>
  )
}

function CoursePage({ catalog }: { catalog: CatalogData }) {
  const params = useParams()
  const courseId = decodeURIComponent(params.courseId ?? '')
  const course = catalog.courses.find((item) => item.id === courseId)

  if (!course) {
    return <Navigate to="/" replace />
  }

  return (
    <main className="page-shell">
      <header className="page-header">
        <div>
          <p className="eyebrow">课程页</p>
          <h1>{course.title}</h1>
        </div>
        <Link to="/" className="text-link">
          返回课程导航
        </Link>
      </header>

      <section className="note-list-section">
        <div className="section-heading">
          <h2>课次列表</h2>
          <p>点击任意一课，进入阅读器。</p>
        </div>

        <div className="note-list">
          {course.notes.map((note, index) => (
            <Link
              key={note.id}
              to={`/course/${encodeURIComponent(course.id)}/note/${encodeURIComponent(note.id)}`}
              className="note-list-card"
            >
              <span className="note-order">{String(index + 1).padStart(2, '0')}</span>
              <div>
                <h3>{note.title}</h3>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </main>
  )
}

function NotePage({
  catalog,
  noteCache,
  onNoteLoaded,
  courseId,
  noteId,
}: {
  catalog: CatalogData
  noteCache: Map<string, NoteDocument>
  onNoteLoaded: (cacheKey: string, note: NoteDocument) => void
  courseId: string
  noteId: string
}) {
  const course = catalog.courses.find((item) => item.id === courseId)
  const cacheKey = `${courseId}::${noteId}`
  const cachedNote = noteCache.get(cacheKey)
  // 这里用“初始化函数”读取缓存，保证组件首次挂载时就拿到正确初值，
  // 避免先渲染空状态、再在 effect 里同步 setState 触发额外重渲染。
  const [note, setNote] = useState<NoteDocument | null>(cachedNote ?? null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(!cachedNote)

  useEffect(() => {
    let disposed = false

    if (cachedNote) {
      return
    }

    setLoading(true)
    setError(null)

    fetchNote(courseId, noteId)
      .then((loadedNote) => {
        if (disposed) {
          return
        }

        setNote(loadedNote)
        onNoteLoaded(cacheKey, loadedNote)
      })
      .catch((loadError) => {
        if (disposed) {
          return
        }

        setError(loadError instanceof Error ? loadError.message : '加载笔记失败。')
      })
      .finally(() => {
        if (!disposed) {
          setLoading(false)
        }
      })

    return () => {
      disposed = true
    }
  }, [cacheKey, cachedNote, courseId, noteId, onNoteLoaded])

  if (!course) {
    return <Navigate to="/" replace />
  }

  return (
    <main className="page-shell note-page-shell">
      <header className="page-header">
        <div>
          <p className="eyebrow">笔记阅读页</p>
          <h1>{course.title}</h1>
        </div>
        <div className="header-actions">
          <Link to="/" className="text-link">
            课程导航
          </Link>
          <Link to={`/course/${encodeURIComponent(course.id)}`} className="text-link">
            返回课次列表
          </Link>
        </div>
      </header>

      {loading && <section className="loading-panel">正在加载并布局这篇笔记……</section>}
      {error && <section className="error-panel">{error}</section>}
      {note && !loading && <CanvasNoteViewer note={note} />}
    </main>
  )
}

function NotePageRoute({
  catalog,
  noteCache,
  onNoteLoaded,
}: {
  catalog: CatalogData
  noteCache: Map<string, NoteDocument>
  onNoteLoaded: (cacheKey: string, note: NoteDocument) => void
}) {
  const params = useParams()
  const courseId = decodeURIComponent(params.courseId ?? '')
  const noteId = decodeURIComponent(params.noteId ?? '')

  // 这里显式给页面组件传 key。
  // 当路由从一篇笔记切到另一篇笔记时，React 会把旧实例卸载并重新挂载新实例，
  // 从而自然重置 note / loading / error 这些“只属于当前笔记页面”的局部状态。
  const routeCacheKey = `${courseId}::${noteId}`

  return (
    <NotePage
      key={routeCacheKey}
      catalog={catalog}
      noteCache={noteCache}
      onNoteLoaded={onNoteLoaded}
      courseId={courseId}
      noteId={noteId}
    />
  )
}

function AppRouter() {
  const [catalog, setCatalog] = useState<CatalogData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [noteCache, setNoteCache] = useState<Map<string, NoteDocument>>(new Map())

  useEffect(() => {
    let disposed = false

    fetchCatalog()
      .then((loadedCatalog) => {
        if (!disposed) {
          setCatalog(loadedCatalog)
        }
      })
      .catch((loadError) => {
        if (!disposed) {
          setError(loadError instanceof Error ? loadError.message : '加载课程目录失败。')
        }
      })
      .finally(() => {
        if (!disposed) {
          setLoading(false)
        }
      })

    return () => {
      disposed = true
    }
  }, [])

  const onNoteLoaded = useMemo(
    () => (cacheKey: string, note: NoteDocument) => {
      setNoteCache((previous) => {
        const next = new Map(previous)
        next.set(cacheKey, note)
        return next
      })
    },
    [],
  )

  if (loading) {
    return <main className="center-state">正在加载课程目录……</main>
  }

  if (error || !catalog) {
    return <main className="center-state">{error ?? '课程目录不存在。'}</main>
  }

  return (
    <Routes>
      <Route path="/" element={<HomePage catalog={catalog} />} />
      <Route path="/course/:courseId" element={<CoursePage catalog={catalog} />} />
      <Route
        path="/course/:courseId/note/:noteId"
        element={
          <NotePageRoute
            catalog={catalog}
            noteCache={noteCache}
            onNoteLoaded={onNoteLoaded}
          />
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRouter />
    </BrowserRouter>
  )
}
