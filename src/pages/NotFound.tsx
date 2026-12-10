import { Link } from 'react-router-dom'
export default function NotFound() {
  return <div className="page"><h1 className="ti">Page introuvable</h1><p className="lead">Ce lien ne mène nulle part.</p><Link className="btn" to="/">Retour à l'accueil</Link></div>
}
