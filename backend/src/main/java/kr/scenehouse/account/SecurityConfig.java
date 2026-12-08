package kr.scenehouse.account;

import java.io.IOException;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletResponse;
import kr.scenehouse.web.ApiError;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.CsrfException;
import org.springframework.security.web.csrf.HttpSessionCsrfTokenRepository;
import org.springframework.security.web.csrf.XorCsrfTokenRequestAttributeHandler;

@Configuration
class SecurityConfig {
    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    HttpSessionCsrfTokenRepository csrfRepository() {
        var repository = new HttpSessionCsrfTokenRepository();
        repository.setHeaderName("X-CSRF-Token");
        return repository;
    }

    @Bean
    HttpSessionSecurityContextRepository securityRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    @Bean
    XorCsrfTokenRequestAttributeHandler csrfHandler() {
        return new XorCsrfTokenRequestAttributeHandler();
    }

    @Bean
    SecurityFilterChain apiSecurity(HttpSecurity http, HttpSessionCsrfTokenRepository csrfRepository,
                                    HttpSessionSecurityContextRepository securityRepository,
                                    XorCsrfTokenRequestAttributeHandler csrfHandler,
                                    ObjectMapper json) throws Exception {
        http.csrf(csrf -> csrf.csrfTokenRepository(csrfRepository)
                        .csrfTokenRequestHandler(csrfHandler))
                .securityContext(context -> context.securityContextRepository(securityRepository))
                .requestCache(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .headers(headers -> headers.frameOptions(frame -> frame.deny())
                        .contentTypeOptions(Customizer.withDefaults()))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(HttpMethod.GET, "/actuator/health", "/api/auth/session",
                                "/api/shows", "/api/shows/*", "/api/sessions/*/seats").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/auth/register", "/api/auth/login", "/api/auth/demo").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/auth/logout").authenticated()
                        .requestMatchers("/api/operator/**").hasRole("OPERATOR")
                        .requestMatchers("/api/bookings", "/api/bookings/**", "/api/waitlist", "/api/waitlist/**").hasRole("PATRON")
                        .anyRequest().denyAll())
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint((request, response, failure) -> write(json, response,
                                401, "UNAUTHENTICATED", "로그인 후 이용해 주세요."))
                        .accessDeniedHandler((request, response, failure) -> {
                            if (failure instanceof CsrfException) {
                                write(json, response, 403, "CSRF_INVALID", "세션이 변경되었습니다. 화면을 새로고침해 주세요.");
                                return;
                            }
                            write(json, response, 403, "FORBIDDEN", "이 기능을 사용할 권한이 없습니다.");
                        }));
        return http.build();
    }

    private static void write(ObjectMapper json, HttpServletResponse response, int status, String code,
                              String message) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json;charset=UTF-8");
        json.writeValue(response.getOutputStream(), new ApiError(code, message));
    }
}
