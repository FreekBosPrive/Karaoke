import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { HostnameRedirect } from './app/HostnameRedirect'
import { ArtistPage } from './pages/ArtistPage'
import { HostPage } from './pages/HostPage'
import { VideoPage } from './pages/VideoPage'

function NotFound() {
  return (
    <div className="p-6 text-white">
      <div className="text-xl font-semibold">Not found</div>
      <div className="mt-2 text-white/60">Try /artist, /host, or /video.</div>
    </div>
  )
}

const router = createBrowserRouter([
  { path: '/', element: <HostnameRedirect /> },
  { path: '/artist', element: <ArtistPage /> },
  { path: '/host', element: <HostPage /> },
  { path: '/video', element: <VideoPage /> },
  { path: '*', element: <NotFound /> },
])

export default function App() {
  return <RouterProvider router={router} />
}
