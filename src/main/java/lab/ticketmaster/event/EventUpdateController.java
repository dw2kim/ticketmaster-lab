package lab.ticketmaster.event;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * Step 10: PUT /events/{id} {"name":"..."} renames an event (to create changes to sync).
 * No login: this is a lab. See EventUpdates.
 * The public demo turns it off (event.rename-enabled=false), or any visitor could rename events.
 */
@RestController
@ConditionalOnProperty("event.rename-enabled")
public class EventUpdateController {

    public record Rename(String name) {}

    private final EventUpdates updates;

    public EventUpdateController(EventUpdates updates) {
        this.updates = updates;
    }

    @PutMapping("/events/{id}")
    public Rename rename(@PathVariable long id, @RequestBody Rename body) {
        if (body.name() == null || body.name().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "name is empty");
        }
        updates.rename(id, body.name());
        return body;
    }
}
