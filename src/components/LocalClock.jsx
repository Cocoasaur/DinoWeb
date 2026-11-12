import { useEffect, useState } from 'react'

function format(timeZone) {
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date())
}

/** Live local time for the given zone, as telemetry in the hero. */
export function LocalClock({ timeZone, suffix }) {
  const [time, setTime] = useState(() => format(timeZone))

  useEffect(() => {
    const timer = window.setInterval(() => setTime(format(timeZone)), 1000)
    return () => window.clearInterval(timer)
  }, [timeZone])

  return <time dateTime={time} suppressHydrationWarning>{time} {suffix}</time>
}
