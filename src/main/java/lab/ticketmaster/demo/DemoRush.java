package lab.ticketmaster.demo;

import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import lab.ticketmaster.booking.HoldStore;
import lab.ticketmaster.booking.Holds;

/**
 * Web demo: 200 buyers want 20 seats at once, 10 buyers per seat (ADR-0013).
 *
 * Each buyer is a virtual thread that calls the same reserve and confirm code as a real visitor,
 * against the real database. They run inside the app, so a visitor sends 1 request, not 200.
 */
@Service
public class DemoRush {

    /** soldTwice: buyers who were told "yes" but have no seat in the database. Must be 0. */
    public record Result(long eventId, int buyers, int seats, int sold, int soldOut, int soldTwice,
                         int errors, long tookMs) {}

    static final int BUYERS = 200;

    private final DemoConcerts concerts;
    private final HoldStore holds;
    private final JdbcClient db;
    private final Semaphore oneAtATime = new Semaphore(1, true); // protects a small server

    public DemoRush(DemoConcerts concerts, HoldStore holds, JdbcClient db) {
        this.concerts = concerts;
        this.holds = holds;
        this.db = db;
    }

    public Result run() throws InterruptedException {
        if (!oneAtATime.tryAcquire(5, TimeUnit.SECONDS)) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "other visitors are running a rush; try again in a few seconds");
        }
        try {
            return race();
        } finally {
            oneAtATime.release();
        }
    }

    private Result race() {
        long eventId = concerts.create();
        List<Long> tickets = db.sql("SELECT id FROM tickets WHERE event_id = :id ORDER BY id")
                .param("id", eventId)
                .query(Long.class)
                .list();

        AtomicInteger toldYes = new AtomicInteger();
        AtomicInteger toldNo = new AtomicInteger();
        AtomicInteger errors = new AtomicInteger();
        CountDownLatch startGun = new CountDownLatch(1);
        long start;
        try (ExecutorService buyers = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int i = 0; i < BUYERS; i++) {
                String user = "rush-" + i;
                long ticket = tickets.get(i % tickets.size());
                buyers.submit(() -> {
                    startGun.await();
                    try {
                        Holds.Hold hold = holds.current().reserve(eventId, user, List.of(ticket));
                        holds.current().confirm(hold.bookingId(), user);
                        toldYes.incrementAndGet();
                    } catch (ResponseStatusException e) {
                        (e.getStatusCode() == HttpStatus.CONFLICT ? toldNo : errors).incrementAndGet();
                    } catch (RuntimeException e) {
                        errors.incrementAndGet();
                    }
                    return null;
                });
            }
            start = System.nanoTime();
            startGun.countDown();
        } // close() waits for every buyer
        long tookMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start);

        // Do not trust the counters: ask the database what was really sold.
        int sold = db.sql("SELECT count(*) FROM tickets WHERE event_id = :id AND status = 'booked'")
                .param("id", eventId)
                .query(Integer.class)
                .single();
        return new Result(eventId, BUYERS, tickets.size(), sold, toldNo.get(), toldYes.get() - sold,
                errors.get(), tookMs);
    }
}
