import { Navigate, useParams } from 'react-router-dom'

// /jeu est devenu Commu › Accueil
export default function Jeu() { const p = useParams(); const rest = p['*'] ? '/' + p['*'] : ''; return <Navigate to={'/commu/accueil' + rest.replace('/bareme', '/points')} replace /> }
