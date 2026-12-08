package kr.scenehouse.account;

import java.time.Duration;
import java.util.List;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.web.csrf.HttpSessionCsrfTokenRepository;
import org.springframework.security.web.csrf.XorCsrfTokenRequestAttributeHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
class AuthController {
    private final AccountService accounts;
    private final AuthRateLimit rateLimit;
    private final HttpSessionCsrfTokenRepository csrfRepository;
    private final HttpSessionSecurityContextRepository securityRepository;
    private final XorCsrfTokenRequestAttributeHandler csrfHandler;
    private final boolean secureCookie;

    AuthController(AccountService accounts, AuthRateLimit rateLimit, HttpSessionCsrfTokenRepository csrfRepository,
                   HttpSessionSecurityContextRepository securityRepository,
                   XorCsrfTokenRequestAttributeHandler csrfHandler,
                   @Value("${server.servlet.session.cookie.secure}") boolean secureCookie) {
        this.accounts = accounts;
        this.rateLimit = rateLimit;
        this.csrfRepository = csrfRepository;
        this.securityRepository = securityRepository;
        this.csrfHandler = csrfHandler;
        this.secureCookie = secureCookie;
    }

    @GetMapping("/session")
    SessionReply session(@AuthenticationPrincipal UserView user, CsrfToken csrf) {
        return reply(user, csrf);
    }

    @PostMapping("/register")
    SessionReply register(@Valid @RequestBody Register input, HttpServletRequest request, HttpServletResponse response) {
        rateLimit.record("register:" + request.getRemoteAddr(), 30, Duration.ofHours(1));
        var user = accounts.register(input.name(), AccountService.normalizeEmail(input.email()), input.password());
        return signIn(user, request, response);
    }

    @PostMapping("/login")
    SessionReply login(@Valid @RequestBody Login input, HttpServletRequest request, HttpServletResponse response) {
        String email = AccountService.normalizeEmail(input.email());
        String accountKey = "login-email:" + email;
        rateLimit.record("login-network:" + request.getRemoteAddr(), 90, Duration.ofMinutes(15));
        rateLimit.record(accountKey, 8, Duration.ofMinutes(15));
        var user = accounts.verifyCredentials(email, input.password());
        rateLimit.clear(accountKey);
        return signIn(user, request, response);
    }

    @PostMapping("/demo")
    SessionReply demo(@Valid @RequestBody Demo input, HttpServletRequest request, HttpServletResponse response) {
        rateLimit.record("demo:" + request.getRemoteAddr(), 120, Duration.ofMinutes(15));
        return signIn(accounts.demo(input.role()), request, response);
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void logout(HttpServletRequest request, HttpServletResponse response) {
        var existing = request.getSession(false);
        if (existing != null) {
            existing.invalidate();
        }
        SecurityContextHolder.clearContext();
        securityRepository.saveContext(SecurityContextHolder.createEmptyContext(), request, response);
        response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from("SCENEHOUSE_SESSION", "").path("/")
                .httpOnly(true).secure(secureCookie).sameSite("Lax").maxAge(Duration.ZERO).build().toString());
    }

    private SessionReply signIn(UserView user, HttpServletRequest request, HttpServletResponse response) {
        if (request.getSession(false) != null) {
            request.changeSessionId();
        }
        var authentication = UsernamePasswordAuthenticationToken.authenticated(user, null,
                List.of(new SimpleGrantedAuthority("ROLE_" + user.role().name())));
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        securityRepository.saveContext(context, request, response);
        var rotated = csrfRepository.generateToken(request);
        csrfRepository.saveToken(rotated, request, response);
        csrfHandler.handle(request, response, () -> rotated);
        return reply(user, (CsrfToken) request.getAttribute(CsrfToken.class.getName()));
    }

    private SessionReply reply(UserView user, CsrfToken csrf) {
        return new SessionReply(user, csrf.getToken(), accounts.guestEnabled(), accounts.operatorDemoEnabled());
    }

    record SessionReply(UserView user, String csrfToken, boolean demoEnabled, boolean demoOperatorEnabled) { }
    record Demo(@NotNull(message = "체험 유형을 선택해 주세요.") Role role) { }
    record Login(@NotBlank(message = "이메일을 입력해 주세요.") @Email(message = "이메일 형식을 확인해 주세요.")
                 @Size(max = 254, message = "이메일 길이를 확인해 주세요.") String email,
                 @NotBlank(message = "비밀번호를 입력해 주세요.") @Size(max = 72, message = "비밀번호 길이를 확인해 주세요.")
                 String password) { }
    record Register(@NotBlank(message = "이름을 입력해 주세요.") @Size(max = 60, message = "이름은 60자까지 입력할 수 있습니다.")
                    String name,
                    @NotBlank(message = "이메일을 입력해 주세요.") @Email(message = "이메일 형식을 확인해 주세요.")
                    @Size(max = 254, message = "이메일 길이를 확인해 주세요.") String email,
                    @NotBlank(message = "비밀번호를 입력해 주세요.") @Size(min = 10, max = 72,
                            message = "비밀번호는 10자 이상이어야 합니다.") String password) { }
}
