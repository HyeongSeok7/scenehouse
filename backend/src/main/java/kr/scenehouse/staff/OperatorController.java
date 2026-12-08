package kr.scenehouse.staff;

import java.time.OffsetDateTime;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import kr.scenehouse.account.UserView;
import kr.scenehouse.booking.ReservationView;
import kr.scenehouse.booking.Reservations;
import kr.scenehouse.catalog.CatalogStore;
import kr.scenehouse.catalog.CatalogView;
import kr.scenehouse.catalog.ShowInput;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/operator")
public class OperatorController {
    private final JdbcTemplate jdbc;
    private final CatalogStore catalog;
    private final Reservations reservations;
    private final AuditLog audit;

    public OperatorController(JdbcTemplate jdbc, CatalogStore catalog, Reservations reservations, AuditLog audit) {
        this.jdbc = jdbc;
        this.catalog = catalog;
        this.reservations = reservations;
        this.audit = audit;
    }

    @GetMapping("/overview")
    public Overview overview() {
        var waiting = reservations.waitlistWaitingCount();
        return jdbc.queryForObject("""
                select (select count(*) from show_event) as shows,
                       (select count(*) from show_session) as sessions,
                       count(*) filter (where status = 'CONFIRMED') as confirmed,
                       count(*) filter (where status = 'CHECKED_IN') as checked_in,
                       count(*) filter (where status = 'CANCELLED') as cancelled
                from booking
                """, (row, index) -> new Overview(row.getLong("shows"), row.getLong("sessions"),
                row.getLong("confirmed"), row.getLong("checked_in"), row.getLong("cancelled"), waiting));
    }

    @GetMapping("/bookings")
    public List<ReservationView.OperatorBooking> bookings(@RequestParam(required = false) String q,
            @RequestParam(required = false) ReservationView.BookingStatus status,
            @RequestParam(required = false) Long sessionId) {
        return reservations.operatorBookings(q, status, sessionId);
    }

    @GetMapping("/bookings/by-code/{code}")
    public ReservationView.OperatorBooking bookingByCode(@PathVariable String code) {
        return reservations.operatorBookingByCode(code);
    }

    @PostMapping("/check-in")
    public ReservationView.Booking checkIn(@AuthenticationPrincipal UserView actor, @Valid @RequestBody CheckIn input) {
        return reservations.checkIn(actor, input.code());
    }

    @GetMapping("/audit")
    public List<AuditLog.Entry> audit() {
        return audit.recent();
    }

    @PostMapping("/shows")
    @Transactional
    public CatalogView.Show createShow(@AuthenticationPrincipal UserView actor, @Valid @RequestBody ShowInput input) {
        var show = catalog.createShow(input);
        audit.record(actor, "SHOW_CREATED", show.title());
        return show;
    }

    @PatchMapping("/shows/{id}")
    @Transactional
    public CatalogView.Show updateShow(@AuthenticationPrincipal UserView actor, @PathVariable long id,
                                      @Valid @RequestBody ShowInput input) {
        var show = catalog.updateShow(id, input);
        audit.record(actor, "SHOW_UPDATED", show.title());
        return show;
    }

    @PostMapping("/sessions")
    @Transactional
    public CatalogView.ShowSession createSession(@AuthenticationPrincipal UserView actor,
                                                  @Valid @RequestBody NewSession input) {
        var session = catalog.createSession(input.showId(), input.startsAt(), input.price());
        audit.record(actor, "SESSION_CREATED", "회차 " + session.id() + " · " + session.startsAt());
        return session;
    }

    @PatchMapping("/sessions/{id}")
    public CatalogView.ShowSession changeSession(@AuthenticationPrincipal UserView actor, @PathVariable long id,
                                                  @Valid @RequestBody SessionUpdate input) {
        return reservations.changeSessionStatus(actor, id, input.status());
    }

    public record Overview(long showCount, long sessionCount, long confirmedCount, long checkedInCount,
                           long cancelledCount, long waitingCount) { }

    public record NewSession(@NotNull @Positive Long showId, @NotNull OffsetDateTime startsAt,
                             @NotNull @Min(0) @Max(1000000) Integer price) { }

    public record SessionUpdate(@NotNull CatalogView.SessionStatus status) { }

    public record CheckIn(@NotBlank @Size(max = 20) String code) { }
}
