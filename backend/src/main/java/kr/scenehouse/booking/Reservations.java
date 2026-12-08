package kr.scenehouse.booking;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

import kr.scenehouse.account.UserView;
import kr.scenehouse.booking.ReservationStore.WaitlistRow;
import kr.scenehouse.booking.ReservationView.Booking;
import kr.scenehouse.booking.ReservationView.BookingStatus;
import kr.scenehouse.booking.ReservationView.OperatorBooking;
import kr.scenehouse.booking.ReservationView.WaitlistEntry;
import kr.scenehouse.booking.ReservationView.WaitlistStatus;
import kr.scenehouse.catalog.CatalogStore;
import kr.scenehouse.catalog.CatalogView.SessionInfo;
import kr.scenehouse.catalog.CatalogView.SessionStatus;
import kr.scenehouse.catalog.CatalogView.ShowSession;
import kr.scenehouse.staff.AuditLog;
import kr.scenehouse.web.ApiException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class Reservations {
    private static final int MAX_SEATS_PER_PATRON = 4;
    private static final int OFFER_MINUTES = 30;
    private final ReservationStore store;
    private final CatalogStore catalog;
    private final AuditLog audit;
    private final Clock clock;

    Reservations(ReservationStore store, CatalogStore catalog, AuditLog audit, Clock clock) {
        this.store = store;
        this.catalog = catalog;
        this.audit = audit;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<Booking> patronBookings(UserView patron) {
        return store.patronBookings(patron.id());
    }

    @Transactional
    public Booking reserve(UserView patron, long sessionId, List<String> selectedSeats, String requestKey) {
        validateSelection(selectedSeats, requestKey);
        var session = catalog.lockSession(sessionId);
        var earlier = store.byRequestKey(patron.id(), requestKey);
        if (earlier.isPresent()) {
            var booking = earlier.get();
            if (booking.sessionId() != sessionId || !new HashSet<>(booking.seats()).equals(new HashSet<>(selectedSeats))) {
                throw requestKeyConflict();
            }
            return booking;
        }
        requireOpen(session);
        requirePatronCapacity(patron.id(), sessionId, selectedSeats.size());
        if (!store.availableSeats(sessionId).containsAll(selectedSeats)) {
            throw ApiException.conflict("SEATS_UNAVAILABLE", "다른 관객이 먼저 선택한 좌석이 있습니다. 좌석을 다시 확인해 주세요.");
        }
        var booking = insertBooking(patron.id(), session, selectedSeats, requestKey);
        store.assignSeats(UUID.fromString(booking.id()), sessionId, selectedSeats);
        audit.record(patron, "BOOKING_CREATED", "예매 " + booking.code() + " · " + String.join(", ", booking.seats()));
        return booking;
    }

    @Transactional
    public Booking cancel(UserView patron, UUID id) {
        var original = ownedBooking(patron.id(), id);
        var session = catalog.lockSession(original.sessionId());
        var booking = ownedBooking(patron.id(), id);
        if (booking.status() == BookingStatus.CANCELLED) {
            return booking;
        }
        if (booking.status() != BookingStatus.CONFIRMED || !session.startsAt().isAfter(now())) {
            throw ApiException.conflict("CANCELLATION_UNAVAILABLE", "입장했거나 이미 시작한 공연은 취소할 수 없습니다.");
        }
        store.bookingStatus(id, BookingStatus.CANCELLED);
        store.releaseBooking(id);
        audit.record(patron, "BOOKING_CANCELLED", "예매 " + booking.code() + " 취소");
        promote(session);
        return booking(id);
    }

    @Transactional(readOnly = true)
    public List<WaitlistEntry> patronWaitlist(UserView patron) {
        return store.patronWaitlist(patron.id());
    }

    @Transactional
    public WaitlistEntry joinWaitlist(UserView patron, long sessionId) {
        var session = catalog.lockSession(sessionId);
        requireOpen(session);
        var previous = store.sessionWaitlist(patron.id(), sessionId);
        if (previous.isPresent() && isActive(previous.get().view().status())) {
            return previous.get().view();
        }
        requirePatronCapacity(patron.id(), sessionId, 1);
        if (!store.availableSeats(sessionId).isEmpty()) {
            throw ApiException.conflict("SEATS_AVAILABLE", "예약할 수 있는 좌석이 있습니다. 좌석을 선택해 주세요.");
        }
        UUID id;
        if (previous.isPresent()) {
            id = UUID.fromString(previous.get().view().id());
            store.resetWaitlist(id);
        } else {
            id = UUID.randomUUID();
            store.createWaitlist(id, patron.id(), sessionId);
        }
        audit.record(patron, "WAITLIST_JOINED", "회차 #" + sessionId + " 대기 등록");
        return ownedWaitlist(patron.id(), id).view();
    }

    @Transactional
    public Booking claimWaitlist(UserView patron, UUID id) {
        var original = ownedWaitlist(patron.id(), id).view();
        var session = catalog.lockSession(original.sessionId());
        var current = ownedWaitlist(patron.id(), id);
        var entry = current.view();
        if (entry.status() == WaitlistStatus.CLAIMED) {
            return ownedBooking(patron.id(), current.bookingId());
        }
        requireOpen(session);
        if (entry.status() != WaitlistStatus.OFFERED || !entry.offerExpiresAt().isAfter(now())) {
            throw ApiException.conflict("OFFER_UNAVAILABLE", "현재 확정할 수 있는 좌석 제안이 없습니다.");
        }
        requirePatronCapacity(patron.id(), session.id(), 1);
        var booking = insertBooking(patron.id(), session, List.of(entry.seat()), null);
        if (!store.transferOffer(id, UUID.fromString(booking.id()))) {
            throw ApiException.conflict("OFFER_UNAVAILABLE", "좌석 제안이 종료되었습니다.");
        }
        audit.record(patron, "WAITLIST_CLAIMED", "대기 좌석 " + entry.seat() + " 확정 · " + booking.code());
        return booking;
    }

    @Transactional
    public WaitlistEntry cancelWaitlist(UserView patron, UUID id) {
        var original = ownedWaitlist(patron.id(), id).view();
        var session = catalog.lockSession(original.sessionId());
        var entry = ownedWaitlist(patron.id(), id).view();
        if (entry.status() == WaitlistStatus.CANCELLED || entry.status() == WaitlistStatus.EXPIRED) {
            return entry;
        }
        if (entry.status() == WaitlistStatus.CLAIMED) {
            throw ApiException.conflict("ALREADY_CLAIMED", "확정된 좌석은 내 예매에서 취소해 주세요.");
        }
        store.stopWaiting(id, WaitlistStatus.CANCELLED);
        audit.record(patron, "WAITLIST_CANCELLED", "회차 #" + session.id() + " 대기 취소");
        promote(session);
        return ownedWaitlist(patron.id(), id).view();
    }

    @Transactional(readOnly = true)
    public List<OperatorBooking> operatorBookings(String q, BookingStatus status, Long sessionId) {
        String query = q == null ? "" : q.strip().toLowerCase(Locale.ROOT);
        if (query.length() > 100) {
            throw ApiException.badRequest("INVALID_FILTER", "검색어는 100자까지 입력할 수 있습니다.");
        }
        return store.operatorBookings(query, status == null ? "" : status.name(), sessionId == null ? 0 : sessionId);
    }

    @Transactional(readOnly = true)
    public OperatorBooking operatorBookingByCode(String code) {
        return store.operatorBookingByCode(normalizeBookingCode(code)).orElseThrow(Reservations::missingBooking);
    }

    @Transactional
    public Booking checkIn(UserView actor, String rawCode) {
        String code = normalizeBookingCode(rawCode);
        var original = store.byCode(code).orElseThrow(() -> ApiException.notFound("BOOKING_NOT_FOUND", "해당 예매 번호를 찾을 수 없습니다."));
        catalog.lockSession(original.sessionId());
        UUID id = UUID.fromString(original.id());
        var booking = booking(id);
        if (booking.status() == BookingStatus.CHECKED_IN) {
            return booking;
        }
        if (booking.status() != BookingStatus.CONFIRMED) {
            throw ApiException.conflict("CHECK_IN_UNAVAILABLE", "확정 상태인 예매만 입장 처리할 수 있습니다.");
        }
        store.bookingStatus(id, BookingStatus.CHECKED_IN);
        audit.record(actor, "CHECKED_IN", "예매 " + code + " 입장 확인");
        return booking(id);
    }

    @Transactional
    public ShowSession changeSessionStatus(UserView actor, long id, SessionStatus status) {
        var session = catalog.lockSession(id);
        if (session.status() == status) {
            return catalog.sessionView(id);
        }
        if (session.status() == SessionStatus.CANCELLED || !session.startsAt().isAfter(now())) {
            throw ApiException.conflict("SESSION_STATUS_FINAL", "취소되었거나 시작한 회차의 상태는 변경할 수 없습니다.");
        }
        String detail = "회차 #" + id + " · " + statusLabel(session.status()) + " → " + statusLabel(status);
        if (status == SessionStatus.CANCELLED) {
            if (store.checkedInCount(id) > 0) {
                throw ApiException.conflict("SESSION_ALREADY_CHECKED_IN", "입장 확인된 관객이 있는 회차는 취소할 수 없습니다.");
            }
            int cancelled = store.cancelSessionBookings(id);
            int waiting = store.cancelSessionWaitlist(id);
            detail += " · 예매 " + cancelled + "건, 대기 " + waiting + "건 종료";
        }
        store.sessionStatus(id, status.name());
        if (status == SessionStatus.OPEN) {
            promote(catalog.session(id));
        }
        audit.record(actor, "SESSION_STATUS_CHANGED", detail);
        return catalog.sessionView(id);
    }

    @Transactional(readOnly = true)
    public long waitlistWaitingCount() {
        return store.waitlistWaitingCount();
    }

    @Transactional
    public void seed(long patronId, long sessionId, List<String> seats) {
        var session = catalog.lockSession(sessionId);
        for (int start = 0; start < seats.size(); start += MAX_SEATS_PER_PATRON) {
            var selected = seats.subList(start, Math.min(start + MAX_SEATS_PER_PATRON, seats.size()));
            var booking = insertBooking(patronId, session, selected, null);
            store.assignSeats(UUID.fromString(booking.id()), sessionId, selected);
        }
    }

    @Transactional
    public void expireSessionOffers(long sessionId) {
        var session = catalog.lockSession(sessionId);
        var now = now();
        var expired = store.expiredWaitlists(sessionId, now, !session.startsAt().isAfter(now));
        for (UUID id : expired) {
            store.stopWaiting(id, WaitlistStatus.EXPIRED);
            audit.record(null, "WAITLIST_EXPIRED", "회차 #" + session.id() + " 대기 종료");
        }
        if (!expired.isEmpty()) {
            promote(session);
        }
    }

    private void promote(SessionInfo session) {
        var now = now();
        if (session.status() != SessionStatus.OPEN || !session.startsAt().isAfter(now)) {
            return;
        }
        var available = store.availableSeats(session.id());
        if (available.isEmpty()) {
            return;
        }
        var waiting = store.nextWaiting(session.id(), available.size());
        var defaultExpiry = now.plusMinutes(OFFER_MINUTES);
        var expiry = defaultExpiry.isBefore(session.startsAt()) ? defaultExpiry : session.startsAt();
        for (int index = 0; index < waiting.size(); index++) {
            String seat = available.get(index);
            store.offerSeat(waiting.get(index), session.id(), seat, expiry);
            audit.record(null, "WAITLIST_OFFERED", "회차 #" + session.id() + " 대기 좌석 " + seat + " 제안");
        }
    }

    private Booking insertBooking(long patronId, SessionInfo session, List<String> seats, String key) {
        var id = UUID.randomUUID();
        String code = "SH-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12).toUpperCase(Locale.ROOT);
        try {
            store.createBooking(id, code, patronId, session.id(), session.price() * seats.size(), key, seats);
        } catch (DuplicateKeyException exception) {
            if (key != null) {
                throw requestKeyConflict();
            }
            throw exception;
        }
        return booking(id);
    }

    private Booking booking(UUID id) {
        return store.booking(id).orElseThrow(Reservations::missingBooking);
    }

    private Booking ownedBooking(long patronId, UUID id) {
        return store.ownedBooking(id, patronId).orElseThrow(Reservations::missingBooking);
    }

    private WaitlistRow ownedWaitlist(long patronId, UUID id) {
        return store.ownedWaitlist(id, patronId)
                .orElseThrow(() -> ApiException.notFound("WAITLIST_NOT_FOUND", "대기 신청을 찾을 수 없습니다."));
    }

    private void requirePatronCapacity(long patronId, long sessionId, int selected) {
        if (store.seatsHeldByPatron(patronId, sessionId) + selected > MAX_SEATS_PER_PATRON) {
            throw ApiException.conflict("PATRON_SEAT_LIMIT", "한 회차에 관객당 4석까지 예매할 수 있습니다.");
        }
    }

    private void requireOpen(SessionInfo session) {
        if (session.status() != SessionStatus.OPEN || !session.startsAt().isAfter(now())) {
            throw ApiException.conflict("SESSION_NOT_OPEN", "현재 예매할 수 없는 공연 회차입니다.");
        }
    }

    private static void validateSelection(List<String> seats, String key) {
        if (seats.isEmpty() || seats.size() > MAX_SEATS_PER_PATRON || new HashSet<>(seats).size() != seats.size()) {
            throw ApiException.badRequest("INVALID_SEATS", "서로 다른 좌석을 1석 이상 4석 이하로 선택해 주세요.");
        }
        if (!key.matches("[A-Za-z0-9][A-Za-z0-9._:-]{7,119}")) {
            throw ApiException.badRequest("INVALID_IDEMPOTENCY_KEY", "예매 요청 식별자를 확인해 주세요.");
        }
    }

    private static ApiException requestKeyConflict() {
        return ApiException.conflict("IDEMPOTENCY_CONFLICT", "같은 요청 식별자가 다른 예매에 사용되었습니다.");
    }

    private static ApiException missingBooking() {
        return ApiException.notFound("BOOKING_NOT_FOUND", "예매를 찾을 수 없습니다.");
    }

    private static String normalizeBookingCode(String code) {
        var normalized = code.strip().toUpperCase(Locale.ROOT);
        if (!normalized.matches("SH-[0-9A-F]{12}")) {
            throw ApiException.badRequest("INVALID_BOOKING_CODE", "예매 번호 형식을 확인해 주세요.");
        }
        return normalized;
    }

    private static boolean isActive(WaitlistStatus status) {
        return status == WaitlistStatus.WAITING || status == WaitlistStatus.OFFERED;
    }

    private static String statusLabel(SessionStatus status) {
        return switch (status) {
            case OPEN -> "예매 열림";
            case CLOSED -> "예매 닫힘";
            case CANCELLED -> "회차 취소";
        };
    }

    private OffsetDateTime now() {
        return OffsetDateTime.now(clock);
    }
}
