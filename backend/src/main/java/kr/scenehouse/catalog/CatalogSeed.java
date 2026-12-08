package kr.scenehouse.catalog;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import kr.scenehouse.account.AccountStore;
import kr.scenehouse.booking.Reservations;
import kr.scenehouse.staff.AuditLog;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@ConditionalOnProperty(name = "app.seed-catalog", havingValue = "true")
public class CatalogSeed implements ApplicationRunner {
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final List<ShowInput> PROGRAM = List.of(
            show("last-signal", "마지막 신호", "연극", "모두가 떠난 무대에서 마주한 한 사람의 이야기",
                    "밤마다 같은 시각, 비어 있는 극장에 신호가 도착합니다. 무대 기술자 선우는 오래 닫혀 있던 객석에 불을 켜고, 잊힌 약속을 되짚기 시작합니다. 빛과 침묵으로 이야기를 들려주는 2인극입니다.", 80, "만 13세 이상", 28000),
            show("blue-hour", "블루 아워", "무용", "낮과 밤 사이, 몸이 먼저 알아챈 변화",
                    "해가 진 직후 짧게 이어지는 푸른 시간. 세 무용수가 움직임과 호흡으로 서로의 거리를 바꿔 갑니다. 전자음과 조명이 몸짓을 따라 흐르는 현대무용 공연입니다.", 55, "만 8세 이상", 26000),
            show("moon-letters", "달에게 쓰는 편지", "연극", "전하지 못한 말들을 모아 만든 작은 이야기",
                    "이사를 앞둔 지우가 창문 아래 쌓인 편지들을 읽습니다. 보내지 못한 문장 사이로 아버지와 이웃, 이 방을 지나간 사람들의 목소리가 돌아옵니다. 일상의 말로 천천히 풀어 가는 독백극입니다.", 70, "만 12세 이상", 24000),
            show("late-jazz", "늦은 밤의 재즈", "음악", "색소폰과 콘트라베이스가 대화하는 밤",
                    "색소폰, 콘트라베이스, 피아노가 스탠더드와 자작곡을 오갑니다. 객석 가까이에서 즉흥 연주의 작은 신호와 악기 사이에 놓인 여백을 들어보세요.", 65, "만 8세 이상", 32000),
            show("quiet-room", "고요한 방", "연극", "빈 의자 하나가 남긴 질문",
                    "비워진 방에 의자와 배우 한 사람만 남았습니다. 익숙했던 장소에서 무엇을 기억하고 무엇을 잊는지, 단출한 무대에서 조용히 묻습니다.", 60, "만 13세 이상", 22000),
            show("silver-night", "은빛의 밤", "퍼포먼스", "가면과 그림자가 만드는 한밤의 축제",
                    "한 장의 가면이 무대 위를 건너며 여러 얼굴로 바뀝니다. 한국의 가면극과 움직임, 직접 만든 인형을 엮은 가족 관람용 퍼포먼스입니다.", 50, "만 6세 이상", 20000));

    private final Clock clock;
    private final JdbcTemplate jdbc;
    private final CatalogStore catalog;
    private final Reservations reservations;
    private final AccountStore accounts;
    private final AuditLog audit;

    public CatalogSeed(Clock clock, JdbcTemplate jdbc, CatalogStore catalog, Reservations reservations,
                       AccountStore accounts, AuditLog audit) {
        this.clock = clock;
        this.jdbc = jdbc;
        this.catalog = catalog;
        this.reservations = reservations;
        this.accounts = accounts;
        this.audit = audit;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments arguments) {
        jdbc.queryForObject("select id from venue_schedule where id = 1 for update", Integer.class);
        if (catalog.showExists(PROGRAM.getFirst().slug())) return;

        long patron = accounts.fixturePatron();
        LocalDate firstDate = LocalDate.now(clock.withZone(SEOUL)).plusDays(2);
        for (int index = 0; index < PROGRAM.size(); index++) {
            var show = catalog.createShow(PROGRAM.get(index));
            for (int week = 0; week < 3; week++) {
                var day = firstDate.plusDays(index).plusWeeks(week);
                var time = day.atTime(index % 3 == 2 ? 16 : 19, 30).atZone(SEOUL).toOffsetDateTime();
                long session = catalog.createSession(show.id(), time, show.price()).id();
                if (index == 0 && week == 0) reservations.seed(patron, session, seats(15));
                if (index == 0 && week == 1) reservations.seed(patron, session, seats(47));
                if (index == 1 && week == 0) reservations.seed(patron, session, seats(48));
            }
        }
        audit.record(null, "SHOW_CREATED", "시연 공연 6편 등록");
        audit.record(null, "SESSION_CREATED", "시연 공연 회차 18건 편성");
    }

    private static List<String> seats(int count) {
        return java.util.stream.IntStream.range(0, count)
                .mapToObj(index -> String.valueOf((char) ('A' + index / 8)) + (index % 8 + 1)).toList();
    }

    private static ShowInput show(String slug, String title, String genre, String subtitle, String description,
                                  int duration, String age, int price) {
        return new ShowInput(slug, title, subtitle, genre, description, duration, age, "/art/" + slug + ".webp", price);
    }
}
