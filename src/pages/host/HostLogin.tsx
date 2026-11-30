import { useState } from 'react'

type Props = {
  error: string
  pending: boolean
  onLogin: (password: string) => Promise<void>
}

export default function HostLogin({ error, pending, onLogin }: Props) {
  const [password, setPassword] = useState('')

  return (
    <form className="panel host-form host-login" onSubmit={event => {
      event.preventDefault()
      void onLogin(password)
    }}>
      <label>
        Password
        <input type="password" autoComplete="current-password" required disabled={pending}
          value={password} onChange={event => setPassword(event.target.value)} />
      </label>
      <div><button disabled={pending}>{pending ? 'Logging in…' : 'Log in'}</button></div>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}
