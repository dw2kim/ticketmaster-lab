-- Web demo: every visitor gets their own concert (ADR-0013).
-- NULL = a normal event. Set = made for a demo visitor, and deleted after a day.
ALTER TABLE events ADD COLUMN demo_created_at TIMESTAMPTZ;

-- Visitors add 20 tickets each, and every page asks for one concert's seats every 2 seconds.
-- Without these indexes, each of those reads (and each confirm) scans everybody's tickets.
CREATE INDEX tickets_event_idx ON tickets (event_id);
CREATE INDEX tickets_booking_idx ON tickets (booking_id);
