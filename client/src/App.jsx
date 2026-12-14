import { Routes, Route, Navigate } from 'react-router-dom'
import Navbar from './components/Navbar'
import Login from './components/Login'
import Register from './components/Register'
import ForgotPassword from './components/ForgotPassword'
import ResetPassword from './components/ResetPassword'
import StudentDashboard from './components/StudentDashboard'
import TeacherDashboard from './components/TeacherDashboard'
import ProtectedRoute from './components/ProtectedRoute'
import SearchPage from './components/SearchPage'
import ChatPage from './components/ChatPage'
import GenerateQuiz from './components/GenerateQuiz'
import MyQuizzes from './components/MyQuizzes'
import AvailableQuizzes from './components/AvailableQuizzes'
import TakeQuiz from './components/TakeQuiz'
import QuizResults from './components/QuizResults'
import './App.css'

function App() {
  return (
    <div className="page">
      <Navbar />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password/:token" element={<ResetPassword />} />
        <Route element={<ProtectedRoute allowedRoles={['student']} />}>
          <Route path="/search" element={<SearchPage />} />
        </Route>
        <Route element={<ProtectedRoute />}>
          <Route path="/student/dashboard" element={<StudentDashboard />} />
          <Route path="/teacher/dashboard" element={<TeacherDashboard />} />
          <Route path="/chat/:conversationId" element={<ChatPage />} />
          <Route path="/quiz/:id/results" element={<QuizResults />} />
        </Route>
        <Route element={<ProtectedRoute allowedRoles={['teacher']} />}>
          <Route path="/quiz/generate" element={<GenerateQuiz />} />
          <Route path="/quiz/my" element={<MyQuizzes />} />
        </Route>
        <Route element={<ProtectedRoute allowedRoles={['student']} />}>
          <Route path="/quiz/available" element={<AvailableQuizzes />} />
          <Route path="/quiz/:id/take" element={<TakeQuiz />} />
        </Route>
        <Route path="/" element={<Navigate to="/login" replace />} />
      </Routes>
    </div>
  )
}

export default App
