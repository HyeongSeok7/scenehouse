package kr.scenehouse.booking;

import java.util.List;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import kr.scenehouse.account.UserView;
import kr.scenehouse.booking.ReservationView.Booking;
import kr.scenehouse.booking.ReservationView.WaitlistEntry;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
class ReservationsController {
    private final Reservations reservations;

    ReservationsController(Reservations reservations) {
        this.reservations = reservations;
    }

    @GetMapping("/bookings")
    List<Booking> bookings(@AuthenticationPrincipal UserView patron) {
        return reservations.patronBookings(patron);
    }

    @PostMapping("/bookings")
    Booking reserve(@AuthenticationPrincipal UserView patron, @Valid @RequestBody Reservation input,
                    @RequestHeader("Idempotency-Key") String requestKey) {
        return reservations.reserve(patron, input.sessionId(), input.seatIds(), requestKey);
    }

    @PostMapping("/bookings/{id}/cancel")
    Booking cancel(@AuthenticationPrincipal UserView patron, @PathVariable UUID id) {
        return reservations.cancel(patron, id);
    }

    @GetMapping("/waitlist")
    List<WaitlistEntry> waitlist(@AuthenticationPrincipal UserView patron) {
        return reservations.patronWaitlist(patron);
    }

    @PostMapping("/waitlist")
    WaitlistEntry join(@AuthenticationPrincipal UserView patron, @Valid @RequestBody JoinWaitlist input) {
        return reservations.joinWaitlist(patron, input.sessionId());
    }

    @PostMapping("/waitlist/{id}/claim")
    Booking claim(@AuthenticationPrincipal UserView patron, @PathVariable UUID id) {
        return reservations.claimWaitlist(patron, id);
    }

    @PostMapping("/waitlist/{id}/cancel")
    WaitlistEntry cancelWaitlist(@AuthenticationPrincipal UserView patron, @PathVariable UUID id) {
        return reservations.cancelWaitlist(patron, id);
    }

    record Reservation(@Positive(message = "공연 회차를 선택해 주세요.") long sessionId,
                       @NotEmpty(message = "좌석을 선택해 주세요.") @Size(max = 4, message = "최대 4석까지 선택할 수 있습니다.")
                       List<@NotBlank @Pattern(regexp = "[A-Z][1-9][0-9]?", message = "좌석 번호를 확인해 주세요.") String> seatIds) { }

    record JoinWaitlist(@Positive(message = "공연 회차를 선택해 주세요.") long sessionId) { }
}
