import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'
import { ArtistPage } from './pages/ArtistPage'
import { HostPage } from './pages/HostPage'
import { VideoPage } from './pages/VideoPage'

function NotFound() {
  return (
    <div className="p-6 text-white">
      <div className="text-xl font-semibold">Not found</div>
      <div className="mt-2 text-white/60">Try /, /host, or /video.</div>
    </div>
  )
}

const router = createBrowserRouter([
  { path: '/', element: <ArtistPage /> },
  // Legacy compatibility
  { path: '/artist', element: <Navigate to="/" replace /> },
  { path: '/artists', element: <Navigate to="/" replace /> },
  { path: '/host', element: <HostPage /> },
  { path: '/video', element: <VideoPage /> },
  { path: '*', element: <NotFound /> },
])

export default function App() {
  return <RouterProvider router={router} />
}
