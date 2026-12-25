package lab.ticketmaster.demo;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;

import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Web demo: a fresh 20-seat concert for each visitor (ADR-0013).
 *
 * With one shared concert the demo would be over once 20 seats are sold. A concert per visitor
 * needs no reset, so nothing can wipe a seat while somebody is holding it.
 */
@Service
public class DemoConcerts {

    static final int SEATS = 20;

    /** Concerts are public and free to make, so there must be a limit, or a loop could fill the disk. */
    public static final int MAX_CONCERTS = 5000;

    record Show(String artist, String tour) {}

    private final JdbcClient db;
    private final List<Show> shows;

    public DemoConcerts(JdbcClient db) throws IOException {
        this.db = db;
        this.shows = new ClassPathResource("demo/concerts.txt").getContentAsString(StandardCharsets.UTF_8)
                .lines()
                .filter(line -> !line.isBlank() && !line.startsWith("#"))
                .map(line -> line.split("\\|"))
                .map(parts -> new Show(parts[0].strip(), parts[1].strip()))
                .toList();
    }

    /** A random show from demo/concerts.txt, a month from now, seats A1..A20, all available. Returns its event id. */
    @Transactional
    public long create() {
        long live = db.sql("SELECT count(*) FROM events WHERE demo_created_at IS NOT NULL")
                .query(Long.class)
                .single();
        if (live >= MAX_CONCERTS) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "too many demo concerts right now; old ones are deleted after a day");
        }
        Show show = shows.get(ThreadLocalRandom.current().nextInt(shows.size()));
        long eventId = db.sql("""
                INSERT INTO events (name, description, venue_name, performer_name, starts_at, demo_created_at)
                VALUES (:tour, 'A made-up show for the web demo.', 'Small Hall', :artist,
                        date_trunc('day', now()) + interval '30 days 20 hours', now())
                RETURNING id
                """)
                .param("tour", show.tour())
                .param("artist", show.artist())
                .query(Long.class)
                .single();
        db.sql("""
                INSERT INTO tickets (event_id, seat, price_cents)
                SELECT :eventId, 'A' || n, 5000 FROM generate_series(1, :seats) AS n
                """)
                .param("eventId", eventId)
                .param("seats", SEATS)
                .update();
        return eventId;
    }

    /** Every hour: delete demo concerts older than a day, with their tickets and bookings. */
    @Scheduled(fixedDelayString = "PT1H")
    @Transactional
    public int deleteOld() {
        db.sql("""
                WITH gone AS (
                    DELETE FROM tickets USING events
                     WHERE tickets.event_id = events.id
                       AND events.demo_created_at < now() - interval '1 day'
                    RETURNING tickets.booking_id
                )
                DELETE FROM bookings WHERE id IN (SELECT booking_id FROM gone)
                """).update();
        // A cancelled booking has no seat, so the statement above cannot find it.
        db.sql("DELETE FROM bookings WHERE status = 'cancelled' AND created_at < now() - interval '1 day'")
                .update();
        return db.sql("DELETE FROM events WHERE demo_created_at < now() - interval '1 day'").update();
    }
}
