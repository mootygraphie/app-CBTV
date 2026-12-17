import { Navigate, useLocation } from 'react-router-dom'

// « Mon compte » vit maintenant dans Commu › Accueil. On garde /compte pour les anciens liens,
// les ?next= et le retour de Twitch / Discord (le jeton arrive dans le # de l'adresse).
export default function Compte() {
  const l = useLocation()
  return <Navigate to={{ pathname: '/commu/accueil', search: l.search, hash: l.hash }} replace />
}
