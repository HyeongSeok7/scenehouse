package kr.scenehouse.booking;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

import kr.scenehouse.booking.ReservationView.Booking;
import kr.scenehouse.booking.ReservationView.BookingStatus;
import kr.scenehouse.booking.ReservationView.OperatorBooking;
import kr.scenehouse.booking.ReservationView.WaitlistEntry;
import kr.scenehouse.booking.ReservationView.WaitlistStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class ReservationStore {
    private static final String BOOKING_DETAILS = """
            select b.id, b.code, b.patron_id, b.session_id, b.total_price, b.status, b.created_at,
                   s.starts_at, e.slug, e.title, u.name, u.email
            from booking b join show_session s on s.id = b.session_id
            join show_event e on e.id = s.show_id join app_user u on u.id = b.patron_id
            """;
    private static final String WAITLIST_DETAILS = """
            select w.id, w.session_id, w.status, w.seat_id, w.offer_expires_at, w.booking_id, s.starts_at, e.title, e.slug,
                case when w.status = 'WAITING' then 1 + (
                    select count(*) from waitlist_entry preceding where preceding.session_id = w.session_id
                      and preceding.status = 'WAITING' and (preceding.created_at < w.created_at
                       or (preceding.created_at = w.created_at and preceding.id < w.id))
                ) else 0 end as position
            from waitlist_entry w join show_session s on s.id = w.session_id join show_event e on e.id = s.show_id
            """;
    private static final RowMapper<BookingRow> BOOKING_ROW = (result, index) -> new BookingRow(
            result.getObject("id", UUID.class), result.getString("code"), result.getString("title"),
            result.getString("slug"), result.getLong("session_id"), result.getObject("starts_at", OffsetDateTime.class),
            result.getInt("total_price"), BookingStatus.valueOf(result.getString("status")),
            result.getObject("created_at", OffsetDateTime.class), result.getString("name"), result.getString("email"));
    private static final RowMapper<WaitlistRow> WAITLIST_ROW = (result, index) -> new WaitlistRow(
            new WaitlistEntry(result.getObject("id", UUID.class).toString(), result.getString("title"),
                    result.getString("slug"), result.getLong("session_id"), result.getObject("starts_at", OffsetDateTime.class),
                    WaitlistStatus.valueOf(result.getString("status")), result.getInt("position"), result.getString("seat_id"),
                    result.getObject("offer_expires_at", OffsetDateTime.class)), result.getObject("booking_id", UUID.class));

    private final JdbcTemplate jdbc;
    private final NamedParameterJdbcTemplate named;

    ReservationStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
        this.named = new NamedParameterJdbcTemplate(jdbc);
    }

    List<Booking> patronBookings(long patronId) {
        var rows = jdbc.query(BOOKING_DETAILS + " where b.patron_id = ? order by b.created_at desc, b.id desc limit 100",
                BOOKING_ROW, patronId);
        var seats = seatsByBooking(rows);
        return rows.stream().map(row -> row.view(seats.getOrDefault(row.id(), List.of()))).toList();
    }

    List<OperatorBooking> operatorBookings(String query, String status, long sessionId) {
        var rows = jdbc.query(BOOKING_DETAILS + """
                 where (? = '' or position(? in lower(b.code)) > 0 or position(? in lower(e.title)) > 0
                    or position(? in lower(u.name)) > 0 or position(? in lower(u.email)) > 0)
                   and (? = '' or b.status = ?) and (? = 0 or b.session_id = ?)
                 order by b.created_at desc, b.id desc limit 100
                """, BOOKING_ROW, query, query, query, query, query, status, status, sessionId, sessionId);
        var seats = seatsByBooking(rows);
        return rows.stream().map(row -> new OperatorBooking(row.view(seats.getOrDefault(row.id(), List.of())),
                row.patronName(), row.patronEmail())).toList();
    }

    Optional<Booking> booking(UUID id) {
        return oneBooking(" where b.id = ?", id);
    }

    Optional<Booking> ownedBooking(UUID id, long patronId) {
        return oneBooking(" where b.id = ? and b.patron_id = ?", id, patronId);
    }

    Optional<Booking> byRequestKey(long patronId, String key) {
        return oneBooking(" where b.patron_id = ? and b.request_key = ?", patronId, key);
    }

    Optional<Booking> byCode(String code) {
        return oneBooking(" where b.code = ?", code);
    }

    Optional<OperatorBooking> operatorBookingByCode(String code) {
        return jdbc.query(BOOKING_DETAILS + " where b.code = ?", BOOKING_ROW, code).stream().findFirst()
                .map(row -> new OperatorBooking(row.view(bookingSeats(row.id())), row.patronName(), row.patronEmail()));
    }

    private Optional<Booking> oneBooking(String where, Object... args) {
        return jdbc.query(BOOKING_DETAILS + where, BOOKING_ROW, args).stream().findFirst()
                .map(row -> row.view(bookingSeats(row.id())));
    }

    private List<String> bookingSeats(UUID id) {
        return jdbc.queryForList("select seat_id from booking_seat where booking_id = ? order by seat_id", String.class, id);
    }

    private Map<UUID, List<String>> seatsByBooking(List<BookingRow> bookings) {
        if (bookings.isEmpty()) {
            return Map.of();
        }
        return named.query("select booking_id, seat_id from booking_seat where booking_id in (:ids) order by seat_id",
                Map.of("ids", bookings.stream().map(BookingRow::id).toList()),
                (result, index) -> Map.entry(result.getObject("booking_id", UUID.class), result.getString("seat_id")))
                .stream().collect(Collectors.groupingBy(Map.Entry::getKey,
                        Collectors.mapping(Map.Entry::getValue, Collectors.toList())));
    }

    List<String> availableSeats(long sessionId) {
        return jdbc.queryForList("""
                select s.seat_id from session_seat s
                left join seat_assignment a on a.session_id = s.session_id and a.seat_id = s.seat_id
                where s.session_id = ? and a.seat_id is null order by s.seat_row, s.seat_number
                """, String.class, sessionId);
    }

    int seatsHeldByPatron(long patronId, long sessionId) {
        return jdbc.queryForObject("""
                select count(*) from booking_seat seats join booking b on b.id = seats.booking_id
                where b.patron_id = ? and b.session_id = ? and b.status <> 'CANCELLED'
                """, Integer.class, patronId, sessionId);
    }

    void createBooking(UUID id, String code, long patronId, long sessionId, int totalPrice, String key, List<String> seats) {
        jdbc.update("""
                insert into booking (id, code, patron_id, session_id, total_price, status, request_key)
                values (?, ?, ?, ?, ?, 'CONFIRMED', ?)
                """, id, code, patronId, sessionId, totalPrice, key);
        jdbc.batchUpdate("insert into booking_seat (booking_id, session_id, seat_id) values (?, ?, ?)",
                seats.stream().map(seat -> new Object[]{id, sessionId, seat}).toList());
    }

    void assignSeats(UUID bookingId, long sessionId, List<String> seats) {
        jdbc.batchUpdate("insert into seat_assignment (booking_id, session_id, seat_id) values (?, ?, ?)",
                seats.stream().map(seat -> new Object[]{bookingId, sessionId, seat}).toList());
    }

    void releaseBooking(UUID bookingId) {
        jdbc.update("delete from seat_assignment where booking_id = ?", bookingId);
    }

    void bookingStatus(UUID bookingId, BookingStatus status) {
        jdbc.update("update booking set status = ? where id = ?", status.name(), bookingId);
    }

    int checkedInCount(long sessionId) {
        return jdbc.queryForObject("select count(*) from booking where session_id = ? and status = 'CHECKED_IN'",
                Integer.class, sessionId);
    }

    int cancelSessionBookings(long sessionId) {
        jdbc.update("delete from seat_assignment where session_id = ?", sessionId);
        return jdbc.update("update booking set status = 'CANCELLED' where session_id = ? and status = 'CONFIRMED'", sessionId);
    }

    void sessionStatus(long sessionId, String status) {
        jdbc.update("update show_session set status = ? where id = ?", status, sessionId);
    }

    List<WaitlistEntry> patronWaitlist(long patronId) {
        return jdbc.query(WAITLIST_DETAILS + " where w.patron_id = ? order by w.created_at desc, w.id desc limit 100",
                WAITLIST_ROW, patronId).stream().map(WaitlistRow::view).toList();
    }

    Optional<WaitlistRow> ownedWaitlist(UUID id, long patronId) {
        return jdbc.query(WAITLIST_DETAILS + " where w.id = ? and w.patron_id = ?", WAITLIST_ROW, id, patronId)
                .stream().findFirst();
    }

    Optional<WaitlistRow> sessionWaitlist(long patronId, long sessionId) {
        return jdbc.query(WAITLIST_DETAILS + " where w.patron_id = ? and w.session_id = ?", WAITLIST_ROW, patronId,
                sessionId).stream().findFirst();
    }

    void createWaitlist(UUID id, long patronId, long sessionId) {
        jdbc.update("insert into waitlist_entry (id, patron_id, session_id, status) values (?, ?, ?, 'WAITING')",
                id, patronId, sessionId);
    }

    void resetWaitlist(UUID id) {
        jdbc.update("""
                update waitlist_entry set status = 'WAITING', seat_id = null, offer_expires_at = null, booking_id = null,
                    created_at = CURRENT_TIMESTAMP where id = ?
                """, id);
    }

    List<UUID> nextWaiting(long sessionId, int limit) {
        return jdbc.query("""
                select id from waitlist_entry where session_id = ? and status = 'WAITING'
                order by created_at, id limit ?
                """, (result, index) -> result.getObject("id", UUID.class), sessionId, limit);
    }

    void offerSeat(UUID waitlistId, long sessionId, String seatId, OffsetDateTime expires) {
        jdbc.update("update waitlist_entry set status = 'OFFERED', seat_id = ?, offer_expires_at = ? where id = ?",
                seatId, expires, waitlistId);
        jdbc.update("insert into seat_assignment (waitlist_id, session_id, seat_id) values (?, ?, ?)",
                waitlistId, sessionId, seatId);
    }

    boolean transferOffer(UUID waitlistId, UUID bookingId) {
        int changed = jdbc.update("update seat_assignment set booking_id = ?, waitlist_id = null where waitlist_id = ?",
                bookingId, waitlistId);
        if (changed != 1) {
            return false;
        }
        jdbc.update("update waitlist_entry set status = 'CLAIMED', booking_id = ?, offer_expires_at = null where id = ?",
                bookingId, waitlistId);
        return true;
    }

    void stopWaiting(UUID waitlistId, WaitlistStatus status) {
        jdbc.update("delete from seat_assignment where waitlist_id = ?", waitlistId);
        jdbc.update("update waitlist_entry set status = ?, seat_id = null, offer_expires_at = null where id = ?",
                status.name(), waitlistId);
    }

    int cancelSessionWaitlist(long sessionId) {
        return jdbc.update("""
                update waitlist_entry set status = 'CANCELLED', seat_id = null, offer_expires_at = null
                where session_id = ? and status in ('WAITING', 'OFFERED')
                """, sessionId);
    }

    List<Long> sessionsWithExpiredWaitlists(OffsetDateTime now) {
        return jdbc.queryForList("""
                select distinct w.session_id from waitlist_entry w join show_session s on s.id = w.session_id
                where (w.status = 'OFFERED' and w.offer_expires_at <= ?)
                   or (w.status in ('WAITING', 'OFFERED') and s.starts_at <= ?)
                order by w.session_id limit 100
                """, Long.class, now, now);
    }

    List<UUID> expiredWaitlists(long sessionId, OffsetDateTime now, boolean sessionStarted) {
        String sql = "select id from waitlist_entry where session_id = ? and status in ('WAITING', 'OFFERED')";
        var mapper = (RowMapper<UUID>) (result, index) -> result.getObject("id", UUID.class);
        if (sessionStarted) {
            return jdbc.query(sql, mapper, sessionId);
        }
        return jdbc.query(sql + " and status = 'OFFERED' and offer_expires_at <= ?", mapper, sessionId, now);
    }

    long waitlistWaitingCount() {
        return jdbc.queryForObject("select count(*) from waitlist_entry where status in ('WAITING', 'OFFERED')", Long.class);
    }

    record WaitlistRow(WaitlistEntry view, UUID bookingId) { }

    record BookingRow(UUID id, String code, String title, String slug, long sessionId, OffsetDateTime startsAt,
                      int totalPrice, BookingStatus status, OffsetDateTime created, String patronName, String patronEmail) {
        Booking view(List<String> seats) {
            return new Booking(id.toString(), code, title, slug, sessionId, startsAt, seats, totalPrice, status, created);
        }
    }
}
