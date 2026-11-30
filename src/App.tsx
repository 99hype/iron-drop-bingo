import { BrowserRouter, Route, Routes } from 'react-router-dom'
import './styles/osrs.css'
import { useEventData } from './state/useEventData'
import Dashboard from './pages/Dashboard'
import TeamPage from './pages/TeamPage'
import HostPlaceholder from './pages/HostPlaceholder' // Task 10 replaces this

export default function App() {
  const data = useEventData()
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Dashboard data={data} />} />
        <Route path="/team/:id" element={<TeamPage data={data} />} />
        <Route path="/host" element={<HostPlaceholder />} />
      </Routes>
    </BrowserRouter>
  )
}
