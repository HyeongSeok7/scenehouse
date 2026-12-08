package kr.scenehouse.account;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.UUID;

import kr.scenehouse.web.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

@Service
class AccountService implements ApplicationRunner {
    private final AccountStore accounts;
    private final PasswordEncoder passwords;
    private final String fallbackHash;
    private final boolean guestEnabled;
    private final boolean operatorDemoEnabled;
    private final String operatorEmail;
    private final String operatorPassword;

    AccountService(AccountStore accounts, PasswordEncoder passwords,
                   @Value("${app.demo.guest-enabled}") boolean guestEnabled,
                   @Value("${app.demo.operator-enabled}") boolean operatorDemoEnabled,
                   @Value("${app.operator.email}") String operatorEmail,
                   @Value("${app.operator.password}") String operatorPassword) {
        this.accounts = accounts;
        this.passwords = passwords;
        this.fallbackHash = passwords.encode(UUID.randomUUID().toString());
        this.guestEnabled = guestEnabled;
        this.operatorDemoEnabled = operatorDemoEnabled;
        this.operatorEmail = normalizeEmail(operatorEmail);
        this.operatorPassword = operatorPassword;
    }

    @Override
    public void run(ApplicationArguments arguments) {
        if (operatorEmail.isEmpty() && operatorPassword.isEmpty()) {
            return;
        }
        if (!operatorEmail.contains("@") || operatorEmail.length() > 254 || operatorPassword.length() < 12) {
            throw new IllegalStateException("Set a valid APP_OPERATOR_EMAIL and APP_OPERATOR_PASSWORD of at least 12 characters.");
        }
        validatePasswordBytes(operatorPassword);
        var existing = accounts.findByEmail(operatorEmail);
        if (existing.isPresent()) {
            if (existing.get().demo() || existing.get().view().role() != Role.OPERATOR) {
                throw new IllegalStateException("Configured operator email belongs to an existing non-operator account.");
            }
            return;
        }
        accounts.create("씬하우스 운영자", operatorEmail, passwords.encode(operatorPassword), Role.OPERATOR, false);
    }

    UserView register(String name, String email, String password) {
        validatePasswordBytes(password);
        if (email.endsWith("@scenehouse.invalid") || email.equals(operatorEmail)) {
            throw ApiException.badRequest("INVALID_EMAIL", "사용할 수 없는 이메일입니다.");
        }
        try {
            return accounts.create(name.strip(), email, passwords.encode(password), Role.PATRON, false);
        } catch (DuplicateKeyException exception) {
            throw ApiException.conflict("EMAIL_UNAVAILABLE", "이 이메일로 가입할 수 없습니다. 로그인 화면을 확인해 주세요.");
        }
    }

    UserView verifyCredentials(String email, String password) {
        validatePasswordBytes(password);
        var account = accounts.findByEmail(email);
        String hash = account.map(AccountStore.Account::passwordHash).orElse(fallbackHash);
        if (!passwords.matches(password, hash) || account.isEmpty() || account.get().demo()) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "이메일 또는 비밀번호를 확인해 주세요.");
        }
        return account.get().view();
    }

    UserView demo(Role role) {
        if (role == Role.OPERATOR && !operatorDemoEnabled || role == Role.PATRON && !guestEnabled) {
            throw new ApiException(HttpStatus.FORBIDDEN, "DEMO_DISABLED", "이 체험은 현재 이용할 수 없습니다.");
        }
        String name = role == Role.OPERATOR ? "체험 운영자" : "체험 관객";
        return accounts.create(name, "demo-" + UUID.randomUUID() + "@scenehouse.invalid", null, role, true);
    }

    boolean guestEnabled() {
        return guestEnabled;
    }

    boolean operatorDemoEnabled() {
        return operatorDemoEnabled;
    }

    static String normalizeEmail(String email) {
        return email.strip().toLowerCase(Locale.ROOT);
    }

    private static void validatePasswordBytes(String password) {
        if (password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw ApiException.badRequest("INVALID_PASSWORD", "비밀번호 길이를 줄여 주세요.");
        }
    }
}
