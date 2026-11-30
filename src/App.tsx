import { BrowserRouter, Route, Routes } from 'react-router-dom'
import './styles/osrs.css'
import { useEventData } from './state/useEventData'
import Dashboard from './pages/Dashboard'
import TeamPage from './pages/TeamPage'
import HostPage from './pages/host/HostPage'

export default function App() {
  const data = useEventData()
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Dashboard data={data} />} />
        <Route path="/team/:id" element={<TeamPage data={data} />} />
        <Route path="/host" element={<HostPage data={data} />} />
      </Routes>
    </BrowserRouter>
  )
}
