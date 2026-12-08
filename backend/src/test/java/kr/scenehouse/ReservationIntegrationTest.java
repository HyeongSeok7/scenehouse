package kr.scenehouse;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import kr.scenehouse.account.AccountStore;
import kr.scenehouse.booking.Reservations;
import kr.scenehouse.catalog.CatalogStore;
import kr.scenehouse.catalog.CatalogView.Seat;
import kr.scenehouse.catalog.ShowInput;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest(properties = {"app.seed-catalog=false", "app.demo.operator-enabled=false",
        "app.operator.email=integration-operator@example.test", "app.operator.password=test-operator-password-01",
        "app.waitlist.sweep-delay-ms=3600000"})
@ActiveProfiles("local")
@AutoConfigureMockMvc
class ReservationIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired CatalogStore catalog;
    @Autowired AccountStore accounts;
    @Autowired Reservations reservations;
    @Autowired JdbcTemplate jdbc;

    @Test
    void onlyOneConcurrentReservationWinsAndWaitlistOffersExpireInOrder() throws Exception {
        long sessionId = createSession();
        var seatIds = catalog.seats(sessionId).seats().stream().map(Seat::id).toList();
        var lastSeat = seatIds.getLast();
        reservations.seed(accounts.fixturePatron(), sessionId, seatIds.subList(0, seatIds.size() - 1));
        var first = demoPatron();
        var second = demoPatron();
        var third = demoPatron();
        String firstKey = UUID.randomUUID().toString();
        String secondKey = UUID.randomUUID().toString();
        var queue = new CountDownLatch(2);
        var concurrentStart = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var left = pool.submit(() -> reserveAtBarrier(first, sessionId, lastSeat, firstKey, queue, concurrentStart));
            var right = pool.submit(() -> reserveAtBarrier(second, sessionId, lastSeat, secondKey, queue, concurrentStart));
            assertThat(queue.await(10, TimeUnit.SECONDS)).isTrue();
            concurrentStart.countDown();
            var leftResult = left.get(10, TimeUnit.SECONDS);
            var rightResult = right.get(10, TimeUnit.SECONDS);
            assertThat(List.of(leftResult.getResponse().getStatus(), rightResult.getResponse().getStatus()))
                    .containsExactlyInAnyOrder(200, 409);
            boolean leftWon = leftResult.getResponse().getStatus() == 200;
            var winner = leftWon ? first : second;
            var loser = leftWon ? second : first;
            String key = leftWon ? firstKey : secondKey;
            String bookingId = body(leftWon ? leftResult : rightResult).path("id").asText();
            assertThat(body(reserve(winner, sessionId, lastSeat, key)).path("id").asText()).isEqualTo(bookingId);
            assertThat(reserve(winner, sessionId, seatIds.getFirst(), key).getResponse().getStatus()).isEqualTo(409);
            assertThat(jdbc.queryForObject("select count(*) from seat_assignment where session_id = ? and seat_id = ?",
                    Integer.class, sessionId, lastSeat)).isEqualTo(1);

            var originalQueueEntry = joinWaitlist(loser, sessionId, 1);
            var nextEntry = joinWaitlist(third, sessionId, 2);
            mvc.perform(post("/api/bookings/{id}/cancel", bookingId).session(loser.session()).header("X-CSRF-Token", loser.csrf()))
                    .andExpect(status().isNotFound());
            mvc.perform(post("/api/bookings/{id}/cancel", bookingId).session(winner.session()).header("X-CSRF-Token", winner.csrf()))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CANCELLED"));
            verifyWaitlist(loser, "OFFERED", lastSeat);
            verifyWaitlist(third, "WAITING", null);
            int held = jdbc.queryForObject("select count(*) from seat_assignment where session_id = ? and waitlist_id = ?",
                    Integer.class, sessionId, UUID.fromString(originalQueueEntry));
            assertThat(held).isEqualTo(1);

            jdbc.update("update waitlist_entry set offer_expires_at = ? where id = ?", OffsetDateTime.now(ZoneOffset.UTC).minusSeconds(2),
                    UUID.fromString(originalQueueEntry));
            reservations.expireSessionOffers(sessionId);
            verifyWaitlist(loser, "EXPIRED", null);
            verifyWaitlist(third, "OFFERED", lastSeat);
            mvc.perform(post("/api/waitlist/{id}/claim", nextEntry).session(loser.session()).header("X-CSRF-Token", loser.csrf()))
                    .andExpect(status().isNotFound());
            var claim = mvc.perform(post("/api/waitlist/{id}/claim", nextEntry).session(third.session()).header("X-CSRF-Token", third.csrf()))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.seats[0]").value(lastSeat)).andReturn();
            mvc.perform(post("/api/waitlist/{id}/claim", nextEntry).session(third.session()).header("X-CSRF-Token", third.csrf()))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(body(claim).path("id").asText()));
        }
    }

    @Test
    void cookieAuthenticationRotatesCsrfAndBlocksUnauthorizedOperations() throws Exception {
        var anonymous = anonymous();
        String oldSessionId = anonymous.session().getId();
        mvc.perform(get("/api/bookings").session(anonymous.session())).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/auth/demo").session(anonymous.session()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"role\":\"PATRON\"}"))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("CSRF_INVALID"));
        mvc.perform(post("/api/auth/demo").session(anonymous.session()).header("X-CSRF-Token", anonymous.csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"role\":\"OPERATOR\"}"))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("DEMO_DISABLED"));

        String email = UUID.randomUUID() + "@example.test";
        var registration = mvc.perform(post("/api/auth/register").session(anonymous.session())
                        .header("X-CSRF-Token", anonymous.csrf()).contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsBytes(Map.of("email", email, "name", "테스트 관객", "password", "a-real-test-password"))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.user.role").value("PATRON")).andReturn();
        var customer = session(registration);
        assertThat(customer.csrf()).isNotEqualTo(anonymous.csrf());
        assertThat(customer.session().getId()).isNotEqualTo(oldSessionId);
        assertThat(jdbc.queryForObject("select password_hash from app_user where email = ?", String.class, email)).startsWith("$2a$12$");

        mvc.perform(get("/api/operator/bookings").session(customer.session())).andExpect(status().isForbidden());
        mvc.perform(post("/api/auth/logout").session(customer.session()).header("X-CSRF-Token", anonymous.csrf()))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/auth/logout").session(customer.session()).header("X-CSRF-Token", customer.csrf()))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/bookings")).andExpect(status().isUnauthorized());

        var staff = login("integration-operator@example.test", "test-operator-password-01");
        mvc.perform(get("/api/bookings").session(staff.session())).andExpect(status().isForbidden());
        mvc.perform(get("/actuator/health")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    void operatorActionsAreAuditedAndCheckedInSessionCannotBeCancelled() throws Exception {
        long sessionId = createSession();
        var patron = demoPatron();
        var staff = login("integration-operator@example.test", "test-operator-password-01");
        String key = UUID.randomUUID().toString();
        var booked = body(reserve(patron, sessionId, "A1", key));
        var code = booked.path("code").asText();
        mvc.perform(get("/api/operator/bookings/by-code/{code}", code).session(staff.session()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.code").value(code))
                .andExpect(jsonPath("$.patronName").value("체험 관객"));
        mvc.perform(get("/api/operator/bookings").param("q", code).param("sessionId", String.valueOf(sessionId))
                        .session(staff.session()))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].code").value(code));
        mvc.perform(patch("/api/operator/sessions/{id}", sessionId).session(staff.session()).header("X-CSRF-Token", staff.csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"CLOSED\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CLOSED"));
        assertThat(reserve(patron, sessionId, "A2", UUID.randomUUID().toString()).getResponse().getStatus()).isEqualTo(409);
        for (int attempt = 0; attempt < 2; attempt++) {
            mvc.perform(post("/api/operator/check-in").session(staff.session()).header("X-CSRF-Token", staff.csrf())
                            .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(Map.of("code", code))))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CHECKED_IN"));
        }
        assertThat(jdbc.queryForObject("select count(*) from audit_event where action = 'CHECKED_IN' and detail like ?",
                Integer.class, "%" + code + "%")).isEqualTo(1);
        mvc.perform(patch("/api/operator/sessions/{id}", sessionId).session(staff.session()).header("X-CSRF-Token", staff.csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"CANCELLED\"}"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("SESSION_ALREADY_CHECKED_IN"));
        mvc.perform(get("/api/operator/audit").session(staff.session()))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].action").value("CHECKED_IN"));

        long cancellable = createSession();
        var secondBooking = body(reserve(patron, cancellable, "A1", UUID.randomUUID().toString()));
        mvc.perform(patch("/api/operator/sessions/{id}", cancellable).session(staff.session()).header("X-CSRF-Token", staff.csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"CANCELLED\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CANCELLED"));
        mvc.perform(get("/api/operator/bookings/by-code/{code}", secondBooking.path("code").asText()).session(staff.session()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CANCELLED"));
        mvc.perform(get("/api/operator/overview").session(staff.session()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.cancelledCount").isNumber());
    }

    private long createSession() {
        var slug = "fixture-" + UUID.randomUUID();
        var show = catalog.createShow(new ShowInput(slug, "동시 예매 시험 공연", "테스트 공연", "연극", "통합 테스트용 공연",
                60, "전체 관람가", "/art/last-signal.webp", 25_000));
        var newestSession = jdbc.queryForObject("select max(starts_at) from show_session", OffsetDateTime.class);
        var now = OffsetDateTime.now(ZoneOffset.UTC);
        var startsAt = newestSession != null && newestSession.isAfter(now) ? newestSession.plusDays(1) : now.plusDays(7);
        return catalog.createSession(show.id(), startsAt, 25_000).id();
    }

    private MvcResult reserveAtBarrier(Client client, long id, String seat, String key, CountDownLatch waiting,
                                       CountDownLatch start) throws Exception {
        waiting.countDown();
        if (!start.await(10, TimeUnit.SECONDS)) {
            throw new IllegalStateException("Concurrency test barrier timed out");
        }
        return reserve(client, id, seat, key);
    }

    private MvcResult reserve(Client client, long id, String seat, String key) throws Exception {
        return mvc.perform(post("/api/bookings").session(client.session()).header("X-CSRF-Token", client.csrf())
                .header("Idempotency-Key", key).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(Map.of("sessionId", id, "seatIds", List.of(seat))))).andReturn();
    }

    private String joinWaitlist(Client client, long id, int expectedPosition) throws Exception {
        var result = mvc.perform(post("/api/waitlist").session(client.session()).header("X-CSRF-Token", client.csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(Map.of("sessionId", id))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.position").value(expectedPosition)).andReturn();
        return body(result).path("id").asText();
    }

    private void verifyWaitlist(Client client, String state, String seat) throws Exception {
        var entry = body(mvc.perform(get("/api/waitlist").session(client.session())).andExpect(status().isOk()).andReturn()).get(0);
        assertThat(entry.path("status").asText()).isEqualTo(state);
        assertThat(entry.path("seat").asText(null)).isEqualTo(seat);
    }

    private Client anonymous() throws Exception {
        return session(mvc.perform(get("/api/auth/session")).andExpect(status().isOk()).andReturn());
    }

    private Client demoPatron() throws Exception {
        var visitor = anonymous();
        return session(mvc.perform(post("/api/auth/demo").session(visitor.session()).header("X-CSRF-Token", visitor.csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"role\":\"PATRON\"}"))
                .andExpect(status().isOk()).andReturn());
    }

    private Client login(String email, String password) throws Exception {
        var visitor = anonymous();
        return session(mvc.perform(post("/api/auth/login").session(visitor.session()).header("X-CSRF-Token", visitor.csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(Map.of("email", email, "password", password))))
                .andExpect(status().isOk()).andReturn());
    }

    private Client session(MvcResult result) throws Exception {
        return new Client((MockHttpSession) result.getRequest().getSession(false), body(result).path("csrfToken").asText());
    }

    private JsonNode body(MvcResult result) throws Exception {
        return json.readTree(result.getResponse().getContentAsByteArray());
    }

    private record Client(MockHttpSession session, String csrf) { }
}
