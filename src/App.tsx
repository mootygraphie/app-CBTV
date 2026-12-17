import { BrowserRouter, HashRouter, Route, Routes } from 'react-router-dom'
const Router = import.meta.env.VITE_PROTO === '1' ? HashRouter : BrowserRouter
import { lazy, Suspense } from 'react'
import Layout from './components/Layout'
import FxTest from './components/FxTest'
import Reglages from './pages/Reglages'
import { VideoPlayerProvider } from './components/UI'
import { AuthProvider } from './lib/auth'
import { PlayerProvider } from './components/Player'
import Jeu from './pages/Jeu'
import Notifs from './pages/Notifs'
import Home from './pages/Home'
import Live from './pages/Live'
import Videos from './pages/Videos'
import Potes from './pages/Potes'
import Programme from './pages/Programme'
import Soutenir from './pages/Soutenir'
import Jauges from './pages/Jauges'
import Caster from './pages/Caster'
import Commu from './pages/Commu'
import Compte from './pages/Compte'
import Espace from './pages/Espace'
import NotFound from './pages/NotFound'
const Admin = lazy(() => import('./pages/Admin'))
const Scan = lazy(() => import('./pages/Scan'))

export default function App() {
  return (
    <AuthProvider>
      <Router>
        <PlayerProvider>
        <VideoPlayerProvider>
          <Layout>
            <Suspense fallback={<div className="page" />}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/live/:ch?/:panel?" element={<Live />} />
                <Route path="/videos/:f?/:s?" element={<Videos />} />
                <Route path="/jeu/*" element={<Jeu />} />
                <Route path="/notifs/:tab?" element={<Notifs />} />
                <Route path="/potes" element={<Potes />} />
                <Route path="/programme/:view?/:who?" element={<Programme />} />
                <Route path="/soutenir" element={<Soutenir />} />
                <Route path="/jauges" element={<Jauges />} />
                <Route path="/caster/:id" element={<Caster />} />
                <Route path="/commu/:tab?/:sub?/:sub2?" element={<Commu />} />
                <Route path="/compte" element={<Compte />} />
                <Route path="/reglages" element={<Reglages />} />
                <Route path="/espace/:tab?" element={<Espace />} />
                <Route path="/admin/:sec?" element={<Admin />} />
                <Route path="/scan/:code?" element={<Scan />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </Layout>
          {import.meta.env.VITE_UXTEST === '1' ? <FxTest /> : null}
        </VideoPlayerProvider>
        </PlayerProvider>
      </Router>
    </AuthProvider>
  )
}
