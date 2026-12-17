// Réglages du compte : accessibles depuis l'avatar (menu du compte), plus dans la Commu
import { Navigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { ReglagesBody } from './CommuAccueil'

export default function Reglages() {
  const { user, ready } = useAuth()
  if (ready && !user) return <Navigate to="/commu/compte?next=/reglages" replace />
  return (
    <div className="page reglages">
      <h1 className="ti">Réglages</h1>
      <ReglagesBody />
    </div>
  )
}
