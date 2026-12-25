package lab.ticketmaster;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/** On the public demo nobody may rename an event (event.rename-enabled=false). */
@SpringBootTest(properties = "event.rename-enabled=false")
@AutoConfigureMockMvc
@Import(TestcontainersConfig.class)
class RenameOffTest {

    @Autowired MockMvc http;

    @Test
    void renameIsRefused() throws Exception {
        http.perform(put("/events/1").contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"hacked\"}"))
                .andExpect(status().isMethodNotAllowed());
    }
}
