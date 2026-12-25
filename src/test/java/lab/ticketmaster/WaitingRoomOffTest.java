package lab.ticketmaster;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

/** With the waiting room off (the default) nobody lets people in, so nobody may join: the line would only grow. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfig.class)
class WaitingRoomOffTest {

    @Autowired MockMvc http;

    @Test
    void thereIsNoLineToJoin() throws Exception {
        http.perform(post("/events/1/queue").header("X-User-Id", "ana")).andExpect(status().isNotFound());
        http.perform(get("/events/1/queue").header("X-User-Id", "ana")).andExpect(status().isNotFound());
    }
}
