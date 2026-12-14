import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useSocket } from '../context/SocketContext'

export default function Navbar() {
  const navigate = useNavigate()
  const location = useLocation()
  const { isOnline, disconnectSocket } = useSocket()

  const token = localStorage.getItem('token')
  const user = JSON.parse(localStorage.getItem('user') || 'null')
  const isAuth = !!token

  const isAuthPage =
    ['/login', '/register', '/forgot-password'].includes(location.pathname) ||
    location.pathname.startsWith('/reset-password')
  if (isAuthPage) return null

  const dashboardPath = user?.role === 'teacher' ? '/teacher/dashboard' : '/student/dashboard'

  const handleLogout = () => {
    disconnectSocket()
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    navigate('/login')
  }

  return (
    <nav className="navbar">
      <Link to={isAuth ? dashboardPath : '/login'} className="navbar-brand">
        Teacher<span>Connect</span>
      </Link>

      <div className="navbar-actions">
        {isAuth ? (
          <>
            {user?.role !== 'teacher' && <Link to="/search" className="nav-link">Search</Link>}
            {user?.role === 'teacher' && <Link to="/quiz/my" className="nav-link">My Quizzes</Link>}
            {user?.role === 'student' && <Link to="/quiz/available" className="nav-link">Quizzes</Link>}
            <Link to={dashboardPath} className="nav-link">Dashboard</Link>
            <div className="nav-divider" />
            <span className={`role-badge ${user?.role}`}>{user?.role}</span>

            {/* Current user presence dot */}
            <span className="navbar-user">
              <span className={`presence-dot ${isOnline(user?.id) ? 'online' : 'offline'}`} />
              <span className="user-name">{user?.name}</span>
            </span>

            <button className="btn-ghost" onClick={handleLogout}>Logout</button>
          </>
        ) : (
          <>
            <Link to="/login" className="nav-link">Login</Link>
            <Link to="/register" className="btn btn-primary btn-sm">Get started</Link>
          </>
        )}
      </div>
    </nav>
  )
}
