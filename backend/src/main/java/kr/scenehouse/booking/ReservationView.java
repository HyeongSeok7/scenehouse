package kr.scenehouse.booking;

import java.time.OffsetDateTime;
import java.util.List;

import com.fasterxml.jackson.annotation.JsonUnwrapped;

public final class ReservationView {
    private ReservationView() { }

    public enum BookingStatus { CONFIRMED, CANCELLED, CHECKED_IN }
    public enum WaitlistStatus { WAITING, OFFERED, CLAIMED, CANCELLED, EXPIRED }

    public record Booking(String id, String code, String showTitle, String showSlug, long sessionId,
                          OffsetDateTime startsAt, List<String> seats, int totalPrice, BookingStatus status,
                          OffsetDateTime createdAt) { }

    public record OperatorBooking(@JsonUnwrapped Booking booking, String patronName, String patronEmail) { }

    public record WaitlistEntry(String id, String showTitle, String showSlug, long sessionId, OffsetDateTime startsAt,
                                WaitlistStatus status, int position, String seat, OffsetDateTime offerExpiresAt) { }
}
