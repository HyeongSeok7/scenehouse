package kr.scenehouse.catalog;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

import kr.scenehouse.catalog.CatalogView.Availability;
import kr.scenehouse.catalog.CatalogView.Seat;
import kr.scenehouse.catalog.CatalogView.SeatStatus;
import kr.scenehouse.catalog.CatalogView.SessionInfo;
import kr.scenehouse.catalog.CatalogView.SessionStatus;
import kr.scenehouse.catalog.CatalogView.Show;
import kr.scenehouse.catalog.CatalogView.ShowSession;
import kr.scenehouse.web.ApiException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class CatalogStore {
    private static final int ROWS = 6;
    private static final int SEATS_PER_ROW = 8;
    private static final RowMapper<Show> SHOW_MAPPER = (result, index) -> new Show(result.getLong("id"),
            result.getString("slug"), result.getString("title"), result.getString("genre"), result.getString("subtitle"),
            result.getString("description"), result.getInt("duration_minutes"), result.getString("age_label"),
            result.getString("image"), result.getInt("price"), List.of());
    private static final RowMapper<SessionInfo> SESSION_MAPPER = (result, index) -> new SessionInfo(result.getLong("id"),
            result.getLong("show_id"), result.getObject("starts_at", OffsetDateTime.class), result.getInt("price"),
            SessionStatus.valueOf(result.getString("status")));
    private final JdbcTemplate jdbc;
    private final NamedParameterJdbcTemplate named;
    private final Clock clock;

    public CatalogStore(JdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.named = new NamedParameterJdbcTemplate(jdbc);
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<Show> shows(String query, String genre) {
        String title = query == null ? "" : query.strip().toLowerCase(Locale.ROOT);
        if (title.length() > 100 || genre != null && genre.length() > 12) {
            throw ApiException.badRequest("INVALID_FILTER", "검색 조건을 확인해 주세요.");
        }
        var shows = jdbc.query("""
                select * from show_event
                where (? = '' or position(? in lower(title)) > 0 or position(? in lower(subtitle)) > 0)
                  and (? = '' or genre = ?)
                order by id limit 100
                """, SHOW_MAPPER, title, title, title, genre == null ? "" : genre, genre == null ? "" : genre);
        if (shows.isEmpty()) {
            return List.of();
        }
        var sessions = sessionsByShow(shows.stream().map(Show::id).toList());
        return shows.stream().map(show -> withSessions(show, sessions)).toList();
    }

    @Transactional(readOnly = true)
    public Show show(String slug) {
        var show = jdbc.query("select * from show_event where slug = ?", SHOW_MAPPER, slug).stream().findFirst()
                .orElseThrow(() -> ApiException.notFound("SHOW_NOT_FOUND", "공연을 찾을 수 없습니다."));
        return withSessions(show, sessionsByShow(List.of(show.id())));
    }

    public boolean showExists(String slug) {
        return Boolean.TRUE.equals(jdbc.queryForObject("select exists (select 1 from show_event where slug = ?)",
                Boolean.class, slug));
    }

    @Transactional(readOnly = true)
    public Availability seats(long id) {
        var session = session(id);
        var seats = jdbc.query("""
                select s.seat_id, s.seat_row, s.seat_number, a.booking_id, a.waitlist_id
                from session_seat s left join seat_assignment a on (a.session_id, a.seat_id) = (s.session_id, s.seat_id)
                where s.session_id = ? order by s.seat_row, s.seat_number
                """, (result, row) -> {
            String seatId = result.getString("seat_id");
            SeatStatus status = SeatStatus.AVAILABLE;
            if (result.getObject("booking_id") != null) {
                status = SeatStatus.BOOKED;
            } else if (result.getObject("waitlist_id") != null) {
                status = SeatStatus.HELD;
            }
            return new Seat(seatId, seatId, result.getString("seat_row"), result.getInt("seat_number"), status);
        }, id);
        long free = seats.stream().filter(seat -> seat.status() == SeatStatus.AVAILABLE).count();
        return new Availability(toView(session, seats.size(), (int) free), seats);
    }

    public ShowSession sessionView(long id) {
        return seats(id).session();
    }

    public SessionInfo session(long id) {
        return findSession(id, false);
    }

    // Every inventory writer takes this lock before changing seats, bookings or the waiting queue.
    public SessionInfo lockSession(long id) {
        return findSession(id, true);
    }

    private SessionInfo findSession(long id, boolean lock) {
        String sql = "select id, show_id, starts_at, price, status from show_session where id = ?";
        return jdbc.query(lock ? sql + " for update" : sql, SESSION_MAPPER, id).stream().findFirst()
                .orElseThrow(() -> ApiException.notFound("SESSION_NOT_FOUND", "공연 회차를 찾을 수 없습니다."));
    }

    public Show createShow(ShowInput input) {
        try {
            jdbc.update("""
                    insert into show_event (slug, title, subtitle, genre, description, duration_minutes, age_label, image, price)
                    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, input.slug(), input.title().strip(), input.subtitle().strip(), input.genre(),
                    input.description().strip(), input.durationMinutes(), input.ageLabel().strip(), input.image(), input.price());
        } catch (DuplicateKeyException exception) {
            throw ApiException.conflict("DUPLICATE_SLUG", "이미 사용 중인 공연 주소입니다.");
        }
        return show(input.slug());
    }

    public Show updateShow(long id, ShowInput input) {
        int changed = jdbc.update("""
                update show_event set title = ?, subtitle = ?, genre = ?, description = ?, duration_minutes = ?,
                    age_label = ?, image = ?, price = ? where id = ? and slug = ?
                """, input.title().strip(), input.subtitle().strip(), input.genre(), input.description().strip(),
                input.durationMinutes(), input.ageLabel().strip(), input.image(), input.price(), id, input.slug());
        if (changed == 0) {
            throw ApiException.notFound("SHOW_NOT_FOUND", "공연을 찾을 수 없습니다. 공연 주소는 생성 후 변경할 수 없습니다.");
        }
        return show(input.slug());
    }

    @Transactional
    public ShowSession createSession(long showId, OffsetDateTime startsAt, int price) {
        var show = jdbc.query("select * from show_event where id = ?", SHOW_MAPPER, showId).stream().findFirst()
                .orElseThrow(() -> ApiException.notFound("SHOW_NOT_FOUND", "공연을 찾을 수 없습니다."));
        if (!startsAt.isAfter(now())) {
            throw ApiException.badRequest("INVALID_SESSION_TIME", "현재 이후 회차를 등록해 주세요.");
        }
        jdbc.queryForObject("select id from venue_schedule where id = 1 for update", Integer.class);
        var endsAt = startsAt.plusMinutes(show.durationMinutes());
        boolean overlap = jdbc.query("""
                select starts_at, duration_minutes from show_session
                where starts_at >= ? and starts_at < ? and status <> 'CANCELLED'
                """, (result, index) -> result.getObject("starts_at", OffsetDateTime.class)
                        .plusMinutes(result.getInt("duration_minutes")), startsAt.minusHours(5), endsAt)
                .stream().anyMatch(end -> end.isAfter(startsAt));
        if (overlap) {
            throw ApiException.conflict("SESSION_TIME_CONFLICT", "같은 공연장에 시간이 겹치는 회차가 있습니다.");
        }
        var key = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            var statement = connection.prepareStatement("""
                    insert into show_session (show_id, starts_at, duration_minutes, price, status) values (?, ?, ?, ?, 'OPEN')
                    """, new String[]{"id"});
            statement.setLong(1, showId);
            statement.setObject(2, startsAt);
            statement.setInt(3, show.durationMinutes());
            statement.setInt(4, price);
            return statement;
        }, key);
        long id = key.getKey().longValue();
        var rows = new java.util.ArrayList<Object[]>(ROWS * SEATS_PER_ROW);
        for (char row = 'A'; row < 'A' + ROWS; row++) {
            for (int number = 1; number <= SEATS_PER_ROW; number++) {
                rows.add(new Object[]{id, String.valueOf(row) + number, String.valueOf(row), number});
            }
        }
        jdbc.batchUpdate("insert into session_seat (session_id, seat_id, seat_row, seat_number) values (?, ?, ?, ?)", rows);
        return new ShowSession(id, startsAt.withOffsetSameInstant(ZoneOffset.UTC), price, rows.size(), rows.size(), SessionStatus.OPEN);
    }

    private Map<Long, List<ShowSession>> sessionsByShow(List<Long> shows) {
        return named.query("""
                with candidate as (
                    select id, show_id, starts_at, price, status,
                           row_number() over (partition by show_id order by starts_at, id) as schedule_position
                    from show_session where show_id in (:shows) and starts_at >= :earliest
                )
                select c.id, c.show_id, c.starts_at, c.price, c.status, count(s.seat_id) as capacity,
                       count(s.seat_id) - count(a.seat_id) as available
                from candidate c
                left join session_seat s on s.session_id = c.id
                left join seat_assignment a on (a.session_id, a.seat_id) = (s.session_id, s.seat_id)
                where c.schedule_position <= 40
                group by c.id, c.show_id, c.starts_at, c.price, c.status
                order by c.starts_at, c.id
                """, Map.of("shows", shows, "earliest", now().minusDays(1)),
                (result, index) -> Map.entry(result.getLong("show_id"), toView(SESSION_MAPPER.mapRow(result, index),
                        result.getInt("capacity"), result.getInt("available"))))
                .stream().collect(Collectors.groupingBy(Map.Entry::getKey, LinkedHashMap::new,
                        Collectors.mapping(Map.Entry::getValue, Collectors.toList())));
    }

    private static Show withSessions(Show show, Map<Long, List<ShowSession>> sessions) {
        return new Show(show.id(), show.slug(), show.title(), show.genre(), show.subtitle(), show.description(),
                show.durationMinutes(), show.ageLabel(), show.image(), show.price(), sessions.getOrDefault(show.id(), List.of()));
    }

    private static ShowSession toView(SessionInfo session, int capacity, int available) {
        return new ShowSession(session.id(), session.startsAt(), session.price(), available, capacity, session.status());
    }

    private OffsetDateTime now() {
        return OffsetDateTime.now(clock);
    }
}
