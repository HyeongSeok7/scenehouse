package kr.scenehouse.account;

import java.sql.Statement;
import java.util.Optional;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
public class AccountStore {
    private final JdbcTemplate jdbc;

    public AccountStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    Optional<Account> findByEmail(String email) {
        return jdbc.query("select id, name, email, role, password_hash, is_demo from app_user where email = ?",
                (result, index) -> new Account(new UserView(result.getLong("id"), result.getString("name"),
                        result.getString("email"), Role.valueOf(result.getString("role"))),
                        result.getString("password_hash"), result.getBoolean("is_demo")), email).stream().findFirst();
    }

    UserView create(String name, String email, String passwordHash, Role role, boolean demo) {
        var key = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            var statement = connection.prepareStatement("""
                    insert into app_user (name, email, password_hash, role, is_demo) values (?, ?, ?, ?, ?)
                    """, new String[]{"id"});
            statement.setString(1, name);
            statement.setString(2, email);
            statement.setString(3, passwordHash);
            statement.setString(4, role.name());
            statement.setBoolean(5, demo);
            return statement;
        }, key);
        return new UserView(key.getKey().longValue(), name, email, role);
    }

    public long fixturePatron() {
        String email = "seed-patron@scenehouse.invalid";
        return findByEmail(email).map(account -> account.view().id())
                .orElseGet(() -> create("시연 예매자", email, null, Role.PATRON, true).id());
    }

    record Account(UserView view, String passwordHash, boolean demo) { }
}
