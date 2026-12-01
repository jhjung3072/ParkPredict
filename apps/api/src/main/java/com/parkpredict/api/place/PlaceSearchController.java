package com.parkpredict.api.place;

import com.parkpredict.api.observability.RequestTracing;
import com.parkpredict.api.observability.SentryFailures;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@RestController
class PlaceSearchController {
    private static final Set<String> PARAMETERS = Set.of("query", "page", "limit");
    private final KakaoPlaceClient kakao;

    PlaceSearchController(KakaoPlaceClient kakao) { this.kakao = kakao; }

    @GetMapping(path = "/api/v1/places/search", produces = "application/json")
    @Operation(summary = "카카오 목적지 검색")
    @ApiResponse(responseCode = "200", description = "장소 검색 성공", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "400", description = "잘못된 요청", content = @Content(mediaType = "application/problem+json", schema = @Schema(implementation = PlaceProblem.class)))
    @ApiResponse(responseCode = "429", description = "제공자 쿼터 제한", content = @Content(mediaType = "application/problem+json", schema = @Schema(implementation = PlaceProblem.class)))
    @ApiResponse(responseCode = "502", description = "제공자 인증 또는 응답 실패", content = @Content(mediaType = "application/problem+json", schema = @Schema(implementation = PlaceProblem.class)))
    @ApiResponse(responseCode = "503", description = "제공자 설정 또는 일시 장애", content = @Content(mediaType = "application/problem+json", schema = @Schema(implementation = PlaceProblem.class)))
    ResponseEntity<KakaoPlaceClient.PlaceSearchResult> search(
        @Parameter(required = true, schema = @Schema(type = "string", minLength = 1, maxLength = 100))
        @RequestParam(required = false) String query,
        @Parameter(schema = @Schema(type = "integer", minimum = "1", maximum = "3"))
        @RequestParam(defaultValue = "1") String page,
        @Parameter(schema = @Schema(type = "integer", minimum = "1", maximum = "15"))
        @RequestParam(defaultValue = "8") String limit,
        HttpServletRequest request) {
        for (var parameter : request.getParameterMap().entrySet()) {
            if (!PARAMETERS.contains(parameter.getKey())) throw new InvalidQuery("query", "UNSUPPORTED_PARAMETER");
            if (parameter.getValue().length != 1) throw new InvalidQuery(parameter.getKey(), "REPEATED_PARAMETER");
        }
        var term = query == null ? "" : query.strip();
        if (term.isEmpty() || term.length() > 100 || term.codePoints().anyMatch(Character::isISOControl)) {
            throw new InvalidQuery("query", "INVALID_VALUE");
        }
        int pageNumber = number(page, 3);
        int pageSize = number(limit, 15);
        if (pageNumber < 1) throw new InvalidQuery("page", "INVALID_VALUE");
        if (pageSize < 1) throw new InvalidQuery("limit", "INVALID_VALUE");
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(kakao.search(term, pageNumber, pageSize));
    }

    private static int number(String value, int max) {
        if (!value.matches("[0-9]{1,2}")) return -1;
        int number = Integer.parseInt(value);
        return number <= max ? number : -1;
    }

    @ExceptionHandler(InvalidQuery.class)
    ResponseEntity<PlaceProblem> invalid(InvalidQuery exception) {
        return failure(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "검색 조건을 확인해 주세요.", List.of(exception.issue));
    }

    @ExceptionHandler(KakaoPlaceClient.PlaceException.class)
    ResponseEntity<PlaceProblem> upstream(KakaoPlaceClient.PlaceException exception) {
        var error = exception.failure;
        if (error.status.is5xxServerError() && error != KakaoPlaceClient.Failure.UNCONFIGURED) {
            SentryFailures.report(SentryFailures.Kind.EXTERNAL_API, exception);
        }
        return failure(error.status, "PLACE_" + error.name(), error.message, List.of());
    }

    private static ResponseEntity<PlaceProblem> failure(HttpStatus status, String code, String detail, List<FieldIssue> issues) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore())
            .contentType(org.springframework.http.MediaType.APPLICATION_PROBLEM_JSON)
            .body(new PlaceProblem(status, code, detail, issues));
    }

    record FieldIssue(String field, String code) {}

    private static final class InvalidQuery extends RuntimeException {
        final FieldIssue issue;

        InvalidQuery(String field, String code) { issue = new FieldIssue(field, code); }
    }

    static final class PlaceProblem extends ProblemDetail {
        private final String code;
        private final UUID requestId = RequestTracing.currentId();
        private final List<FieldIssue> fieldErrors;

        PlaceProblem(HttpStatus status, String code, String detail, List<FieldIssue> fieldErrors) {
            super(status.value());
            this.code = code;
            this.fieldErrors = fieldErrors;
            setType(URI.create("urn:parkpredict:problem:" + code.toLowerCase(Locale.ROOT)));
            setTitle(status.getReasonPhrase());
            setDetail(detail);
            setInstance(URI.create("urn:parkpredict:request:" + requestId));
        }

        public String getCode() { return code; }
        public UUID getRequestId() { return requestId; }
        public List<FieldIssue> getFieldErrors() { return fieldErrors; }
    }
}
