package lab.ticketmaster.demo;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Two endpoints for the web demo only (web/, ADR-0013). Not part of the design.
 *   POST /demo/events   a fresh 20-seat concert          -> 201 {eventId}
 *   POST /demo/rush     200 buyers, 20 seats, right now  -> 200 {sold, soldOut, soldTwice, ...}
 */
@RestController
public class DemoController {

    public record Created(long eventId) {}

    private final DemoConcerts concerts;
    private final DemoRush rush;

    public DemoController(DemoConcerts concerts, DemoRush rush) {
        this.concerts = concerts;
        this.rush = rush;
    }

    @PostMapping("/demo/events")
    @ResponseStatus(HttpStatus.CREATED)
    public Created create() {
        return new Created(concerts.create());
    }

    @PostMapping("/demo/rush")
    public DemoRush.Result rush() throws InterruptedException {
        return rush.run();
    }
}
