package com.parkpredict.api.analytics;

import com.parkpredict.api.observability.RequestTracing;
import com.parkpredict.api.observability.SentryFailures;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.net.URI;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.validation.BindException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import static com.parkpredict.api.analytics.ExplorationQuery.*;

@RestController
@RequestMapping(value = "/api/v1/analytics", produces = MediaType.APPLICATION_JSON_VALUE)
class ExplorationAnalyticsController {
    private static final Logger LOG = LoggerFactory.getLogger(ExplorationAnalyticsController.class);
    private static final Set<String> FILTER = Set.of("from", "to", "origin", "region", "type", "limit");
    private static final Set<String> MAP = Set.of("west", "south", "east", "north", "zoom");
    private final ExplorationAnalyticsRepository repository;

    ExplorationAnalyticsController(ExplorationAnalyticsRepository repository) {
        this.repository = repository;
    }

    @GetMapping("/dashboard")
    @Operation(summary = "탐색 활동 요약과 시계열", description = "시작일과 종료일을 서울 날짜 기준으로 포함합니다. 최대 90일.")
    ExplorationAnalytics.Dashboard dashboard(@Valid @ModelAttribute @ParameterObject Filter filter, HttpServletRequest request) {
        verify(request, false);
        filter.verify();
        return repository.dashboard(filter);
    }

    @GetMapping("/map")
    @Operation(summary = "탐색 활동의 격자 또는 시설별 공간 집계", description = "좌표가 있는 시설의 선택·비교 포함을 최대 400개 반환합니다.")
    ExplorationAnalytics.Spatial spatial(@Valid @ModelAttribute @ParameterObject Filter filter,
                                        @Valid @ModelAttribute @ParameterObject Viewport bounds, HttpServletRequest request) {
        verify(request, true);
        filter.verify();
        bounds.verify();
        return repository.spatial(filter, bounds);
    }

    private void verify(HttpServletRequest request, boolean spatial) {
        for (var field : request.getParameterMap().entrySet()) {
            if ((!FILTER.contains(field.getKey()) && !(spatial && MAP.contains(field.getKey()))) || field.getValue().length != 1) {
                throw new InvalidQuery();
            }
        }
    }

    @ExceptionHandler({InvalidQuery.class, BindException.class})
    ProblemDetail invalid() {
        return problem(HttpStatus.BAD_REQUEST, "INVALID_ANALYTICS_FILTER", "조회 기간과 분석 조건을 확인하세요.");
    }

    @ExceptionHandler({DataAccessException.class, CannotCreateTransactionException.class})
    ProblemDetail unavailable(RuntimeException failure) {
        SentryFailures.report(SentryFailures.Kind.DATABASE, failure);
        var cause = NestedExceptionUtils.getMostSpecificCause(failure);
        LOG.warn("Analytics read failed with {}", cause instanceof java.sql.SQLException sql ? sql.getSQLState() : cause.getClass().getSimpleName());
        return problem(HttpStatus.SERVICE_UNAVAILABLE, "ANALYTICS_UNAVAILABLE", "분석 저장소에 연결할 수 없습니다.");
    }

    private ProblemDetail problem(HttpStatus status, String code, String description) {
        var problem = ProblemDetail.forStatusAndDetail(status, description);
        problem.setType(URI.create("urn:parkpredict:problem:" + code));
        problem.setProperty("code", code);
        problem.setProperty("requestId", RequestTracing.currentId());
        return problem;
    }
}
