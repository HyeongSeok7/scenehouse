package kr.scenehouse.catalog;

import java.time.OffsetDateTime;
import java.util.List;

public final class CatalogView {
    private CatalogView() { }

    public enum SessionStatus { OPEN, CLOSED, CANCELLED }
    public enum SeatStatus { AVAILABLE, BOOKED, HELD }

    public record Show(long id, String slug, String title, String genre, String subtitle, String description,
                       int durationMinutes, String ageLabel, String image, int price, List<ShowSession> sessions) { }

    public record ShowSession(long id, OffsetDateTime startsAt, int price, int availableSeats, int capacity,
                              SessionStatus status) { }

    public record Seat(String id, String label, String row, int number, SeatStatus status) { }

    public record Availability(ShowSession session, List<Seat> seats) { }

    public record SessionInfo(long id, long showId, OffsetDateTime startsAt, int price, SessionStatus status) { }
}
