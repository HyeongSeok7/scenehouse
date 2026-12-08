package kr.scenehouse.catalog;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record ShowInput(
        @NotBlank @Pattern(regexp = "[a-z0-9]+(?:-[a-z0-9]+)*", message = "공연 주소는 소문자·숫자·하이픈을 사용해 주세요.")
        @Size(max = 72) String slug,
        @NotBlank @Size(max = 100) String title,
        @NotBlank @Size(max = 160) String subtitle,
        @NotBlank @Pattern(regexp = "연극|무용|음악|퍼포먼스", message = "공연 장르를 선택해 주세요.") String genre,
        @NotBlank @Size(max = 3000) String description,
        @NotNull @Min(10) @Max(300) Integer durationMinutes,
        @NotBlank @Size(max = 36) String ageLabel,
        @NotBlank @Pattern(regexp = "/art/(last-signal|blue-hour|moon-letters|late-jazz|quiet-room|silver-night|fallback)\\.webp",
                message = "씬하우스 공연 이미지 중 하나를 선택해 주세요.") String image,
        @NotNull @Min(0) @Max(1000000) Integer price) { }
