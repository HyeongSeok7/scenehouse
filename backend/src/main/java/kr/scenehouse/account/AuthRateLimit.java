package kr.scenehouse.account;

import java.time.Clock;
import java.time.Duration;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

import kr.scenehouse.web.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
class AuthRateLimit {
    private static final int MAX_KEYS = 20_000;
    private final ConcurrentHashMap<String, Bucket> requests = new ConcurrentHashMap<>();
    private final Clock clock;

    AuthRateLimit(Clock clock) {
        this.clock = clock;
    }

    void record(String key, int maxAttempts, Duration window) {
        if (requests.size() >= MAX_KEYS && !requests.containsKey(key)) {
            throw tooManyRequests();
        }
        long now = clock.millis();
        var denied = new AtomicBoolean();
        requests.compute(key, (ignored, bucket) -> {
            if (bucket == null || now >= bucket.expiresAt()) {
                return new Bucket(1, now + window.toMillis());
            }
            if (bucket.count() >= maxAttempts) {
                denied.set(true);
                return bucket;
            }
            return new Bucket(bucket.count() + 1, bucket.expiresAt());
        });
        if (denied.get()) {
            throw tooManyRequests();
        }
    }

    void clear(String key) {
        requests.remove(key);
    }

    @Scheduled(fixedDelay = 60_000)
    void removeExpired() {
        long now = clock.millis();
        requests.entrySet().removeIf(entry -> now >= entry.getValue().expiresAt());
    }

    private static ApiException tooManyRequests() {
        return new ApiException(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED",
                "요청이 많습니다. 잠시 후 다시 시도해 주세요.");
    }

    private record Bucket(int count, long expiresAt) { }
}
