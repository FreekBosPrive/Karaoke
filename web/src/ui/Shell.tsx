import { Link } from 'react-router-dom'

export function Shell({
  title,
  children,
  showNav = true,
  className,
  headerAction,
}: {
  title: string
  children: React.ReactNode
  showNav?: boolean
  className?: string
  headerAction?: React.ReactNode
}) {
  return (
    <div className={`min-h-screen${className ? ` ${className}` : ''}`}>
      <header className="sticky top-0 z-10 border-b border-white/10 bg-black/30 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div className="text-lg font-semibold tracking-tight">{title}</div>
          {showNav ? (
            <nav className="flex items-center gap-3 text-sm text-white/70">
              <Link className="hover:text-white" to="/" reloadDocument>
                Artists
              </Link>
              <Link className="hover:text-white" to="/host" reloadDocument>
                Host
              </Link>
            </nav>
          ) : null}
          {headerAction}
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </div>
  )
}
