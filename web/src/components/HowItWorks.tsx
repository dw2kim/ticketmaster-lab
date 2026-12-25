export default function HowItWorks() {
  return (
    <details>
      <summary>How it works</summary>
      <p>
        The trap is doing it in two steps: look if the seat is free, then take it. Two buyers can
        both look before either one takes it. So the check and the change are one statement:
      </p>
      <pre><code>{`UPDATE tickets
SET status = 'reserved',
    reserved_until = in 10 minutes
WHERE id = :seat
AND (status = 'available'
  OR reserved_until < now())`}</code></pre>
      <ul>
        <li>
          <b>One winner.</b> PostgreSQL lets one buyer at a time change a row. The next one checks
          again, finds the seat taken, changes 0 rows, and is told no.
        </li>
        <li>
          <b>Holds end by themselves.</b> A hold past its time counts as free (the last line above).
          No clean-up job has to run on time.
        </li>
        <li>
          <b>Nothing stays locked while you think.</b> Holding and paying are two short
          transactions. The 10 minutes in between cost the database nothing.
        </li>
        <li>
          <b>Paying twice is safe.</b> If the answer gets lost and you press Buy again, you get the
          same answer and no second ticket.
        </li>
      </ul>
      <p className="hint">Built with Java, Spring Boot and PostgreSQL.</p>
    </details>
  )
}
