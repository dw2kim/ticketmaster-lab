package lab.ticketmaster;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.server.ResponseStatusException;

import lab.ticketmaster.booking.HoldStore;
import lab.ticketmaster.demo.DemoConcerts;
import lab.ticketmaster.demo.DemoRush;

/** The web demo: a fresh concert per visitor, and the 200-buyer rush. */
@SpringBootTest
@Import(TestcontainersConfig.class)
class DemoTest {

    @Autowired DemoConcerts concerts;
    @Autowired DemoRush rush;
    @Autowired HoldStore holds;
    @Autowired JdbcClient db;

    @AfterEach
    void removeDemoConcerts() {
        makeOld();
        concerts.deleteOld();
    }

    @Test
    void eachVisitorGetsTheirOwnTwentySeats() {
        long mine = concerts.create();
        long yours = concerts.create();
        holds.current().reserve(mine, "ana", List.of(firstTicket(mine)));

        assertThat(seats(mine, "available")).isEqualTo(19);
        assertThat(seats(yours, "available")).isEqualTo(20);
        assertThat(count("SELECT count(*) FROM events WHERE starts_at > now() AND id = " + mine)).isEqualTo(1);
    }

    @Test
    void concertsHaveARandomNameFromTheList() {
        for (int i = 0; i < 20; i++) {
            concerts.create();
        }
        // 20 picks from 30: the same one 20 times would mean it is not random.
        assertThat(count("SELECT count(DISTINCT performer_name) FROM events WHERE demo_created_at IS NOT NULL"))
                .isGreaterThan(1);
        assertThat(count("SELECT count(*) FROM events WHERE performer_name = '' OR name = ''")).isZero();
    }

    @Test
    void rushSellsEverySeatOnce() throws Exception {
        DemoRush.Result result = rush.run();

        assertThat(result.buyers()).isEqualTo(200);
        assertThat(result.sold()).isEqualTo(20);
        assertThat(result.soldOut()).isEqualTo(180);
        assertThat(result.soldTwice()).isZero();
        assertThat(result.errors()).isZero();
        assertThat(seats(result.eventId(), "booked")).isEqualTo(20);
    }

    @Test
    void cleanupRemovesOldDemoConcertsAndNothingElse() {
        long old = concerts.create();
        var hold = holds.current().reserve(old, "ana", List.of(firstTicket(old)));
        var letGo = holds.current().reserve(old, "ben", List.of(firstTicket(old) + 1));
        holds.current().cancel(letGo.bookingId(), "ben");
        db.sql("UPDATE bookings SET created_at = now() - interval '25 hours' WHERE id = " + letGo.bookingId()).update();
        makeOld();
        long fresh = concerts.create();

        assertThat(concerts.deleteOld()).isEqualTo(1);

        assertThat(count("SELECT count(*) FROM events WHERE id = " + old)).isZero();
        assertThat(count("SELECT count(*) FROM bookings WHERE id = " + hold.bookingId())).isZero();
        assertThat(count("SELECT count(*) FROM bookings WHERE id = " + letGo.bookingId())).isZero();
        assertThat(seats(fresh, "available")).isEqualTo(20);
        assertThat(count("SELECT count(*) FROM events WHERE id IN (1, 2)")).isEqualTo(2); // the seed stays
    }

    /** Otherwise anybody with a loop could fill the disk of a small server. */
    @Test
    void thereIsALimitToDemoConcerts() {
        db.sql("""
                INSERT INTO events (name, description, venue_name, performer_name, starts_at, demo_created_at)
                SELECT 'Full', '', 'Small Hall', 'Nobody', now(), now() FROM generate_series(1, :max)
                """).param("max", DemoConcerts.MAX_CONCERTS).update();

        assertThatThrownBy(concerts::create)
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS));

        makeOld();
        concerts.deleteOld();
        assertThat(seats(concerts.create(), "available")).isEqualTo(20); // room again after the cleanup
    }

    private void makeOld() {
        db.sql("UPDATE events SET demo_created_at = now() - interval '25 hours' WHERE demo_created_at IS NOT NULL")
                .update();
    }

    private long firstTicket(long eventId) {
        return count("SELECT min(id) FROM tickets WHERE event_id = " + eventId);
    }

    private long seats(long eventId, String status) {
        return count("SELECT count(*) FROM tickets WHERE status = '" + status + "' AND event_id = " + eventId);
    }

    private long count(String sql) {
        return db.sql(sql).query(Long.class).single();
    }
}
