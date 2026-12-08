package kr.scenehouse.booking;

import java.time.Clock;
import java.time.OffsetDateTime;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
class WaitlistExpiry {
    private static final Logger log = LoggerFactory.getLogger(WaitlistExpiry.class);
    private final ReservationStore store;
    private final Reservations reservations;
    private final Clock clock;

    WaitlistExpiry(ReservationStore store, Reservations reservations, Clock clock) {
        this.store = store;
        this.reservations = reservations;
        this.clock = clock;
    }

    @Scheduled(fixedDelayString = "${app.waitlist.sweep-delay-ms:15000}")
    void releaseExpiredOffers() {
        for (long id : store.sessionsWithExpiredWaitlists(OffsetDateTime.now(clock))) {
            try {
                reservations.expireSessionOffers(id);
            } catch (RuntimeException exception) {
                log.warn("Failed to release an expired seat offer for session {}", id, exception);
            }
        }
    }
}
