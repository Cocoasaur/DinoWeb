import { useEffect, useState } from 'react'

function format(timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date())
}

/** Live local time for the given zone, as 13:15h {PHT}. */
export function LocalClock({ timeZone, suffix }: { timeZone: string; suffix?: string }) {
  const [time, setTime] = useState(() => format(timeZone))

  useEffect(() => {
    const timer = window.setInterval(() => setTime(format(timeZone)), 10_000)
    return () => window.clearInterval(timer)
  }, [timeZone])

  return <time dateTime={time}>{time}h {suffix}</time>
}
