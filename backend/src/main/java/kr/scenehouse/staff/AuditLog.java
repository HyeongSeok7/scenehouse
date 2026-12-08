package kr.scenehouse.staff;

import java.time.OffsetDateTime;
import java.util.List;

import kr.scenehouse.account.UserView;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class AuditLog {
    private final JdbcTemplate jdbc;

    public AuditLog(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public void record(UserView actor, String action, String detail) {
        if (actor == null) {
            jdbc.update("insert into audit_event (actor, action, detail) values (?, ?, ?)", "시스템", action, detail);
            return;
        }
        jdbc.update("insert into audit_event (actor_id, actor, action, detail) values (?, ?, ?, ?)",
                actor.id(), actor.name(), action, detail);
    }

    List<Entry> recent() {
        return jdbc.query("""
                select id, action, detail, actor, created_at from audit_event order by id desc limit 100
                """, (result, index) -> new Entry(result.getLong("id"), result.getString("action"),
                result.getString("detail"), result.getString("actor"), result.getObject("created_at", OffsetDateTime.class)));
    }

    public record Entry(long id, String action, String detail, String actor, OffsetDateTime createdAt) { }
}
