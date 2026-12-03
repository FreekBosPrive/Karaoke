import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'
import { ArtistLeaderboard, ArtistNowPlaying, ArtistPage, ArtistQueue, ArtistSongs } from './pages/ArtistPage'
import { HostPage } from './pages/HostPage'
import { HostAudioPage } from './pages/HostAudioPage'
import { HostLayout } from './pages/HostLayout'
import { PartyModeControls } from './pages/PartyModeControls'
import { GuestPartySongs } from './pages/GuestPartySongs'
import { StageDisplay } from './pages/StageDisplay'
import { ThemeApplier } from './theme/ThemeApplier'

function NotFound() {
  return (
    <div className="p-6 text-white">
      <div className="text-xl font-semibold">Not found</div>
      <div className="mt-2 text-white/60">Try / or /host.</div>
    </div>
  )
}

const router = createBrowserRouter([
  {
    path: '/', element: <ArtistPage />, children: [
      { index: true, element: <ArtistNowPlaying /> },
      { path: 'songs', element: <ArtistSongs /> },
      { path: 'queue', element: <ArtistQueue /> },
      { path: 'leaderboard', element: <ArtistLeaderboard /> },
      { path: 'party-songs', element: <GuestPartySongs /> },
    ],
  },
  // Legacy compatibility
  { path: '/artist', element: <Navigate to="/" replace /> },
  { path: '/artists', element: <Navigate to="/" replace /> },
  { path: '/host', element: <HostLayout />, children: [
    { index: true, element: <HostPage /> },
    { path: 'pre-party', element: <PartyModeControls key="pre-party" mode="pre-party" /> },
    { path: 'after-party', element: <PartyModeControls key="after-party" mode="after-party" /> },
    { path: 'audio', element: <HostAudioPage /> },
  ] },
  { path: '/stage-display', element: <StageDisplay /> },
  { path: '*', element: <NotFound /> },
])

export default function App() {
  return (
    <ThemeApplier>
      <RouterProvider router={router} />
    </ThemeApplier>
  )
}
