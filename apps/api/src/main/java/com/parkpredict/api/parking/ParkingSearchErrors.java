package com.parkpredict.api.parking;

import com.parkpredict.api.observability.RequestTracing;
import com.parkpredict.api.observability.SentryFailures;
import com.parkpredict.api.availability.ParkingAvailabilityController;
import com.parkpredict.api.pricing.FeeRequestProblem;
import com.parkpredict.api.pricing.ParkingFeeController;
import com.parkpredict.api.recommendation.ParkingRecommendationController;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.validation.BindException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.net.URI;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

@RestControllerAdvice(assignableTypes = {ParkingSearchController.class, ParkingAvailabilityController.class,
    ParkingFeeController.class, ParkingRecommendationController.class})
class ParkingSearchErrors {
    @ExceptionHandler(ParkingSearchProblem.class)
    Problem searchFailure(ParkingSearchProblem failure) {
        var issues = failure.field == null ? List.<FieldIssue>of() : List.of(new FieldIssue(failure.field, failure.fieldCode));
        var detail = switch (failure.status) {
            case NOT_FOUND -> "요청한 주차장이 없습니다.";
            case CONFLICT -> "기본정보 판본이 변경되었습니다. 처음부터 검색하세요.";
            default -> "검색 조건을 확인하세요.";
        };
        return new Problem(failure.status, failure.code, detail, issues);
    }

    @ExceptionHandler(BindException.class)
    Problem invalidFields(BindException failure) {
        var issues = failure.getFieldErrors().stream().map(error -> new FieldIssue(error.getField(),
            error.isBindingFailure() ? "INVALID_TYPE" : "INVALID_VALUE"))
            .distinct().sorted(Comparator.comparing(FieldIssue::field).thenComparing(FieldIssue::code)).toList();
        return new Problem(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "검색 조건을 확인하세요.", issues);
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    Problem invalidPath(MethodArgumentTypeMismatchException failure) {
        return new Problem(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "요청한 ID 형식을 확인하세요.",
            List.of(new FieldIssue(failure.getName(), "INVALID_TYPE")));
    }

    @ExceptionHandler({DataAccessResourceFailureException.class, CannotCreateTransactionException.class})
    Problem databaseUnavailable(RuntimeException failure) {
        SentryFailures.report(SentryFailures.Kind.DATABASE, failure);
        return new Problem(HttpStatus.SERVICE_UNAVAILABLE, "DATABASE_UNAVAILABLE", "기본정보 조회를 잠시 후 다시 시도하세요.", List.of());
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    Problem invalidBody() {
        return new Problem(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "요청 본문의 형식을 확인하세요.", List.of());
    }

    @ExceptionHandler(FeeRequestProblem.class)
    Problem pricingFailure(FeeRequestProblem failure) {
        if (failure.facilityMissing()) {
            return new Problem(HttpStatus.NOT_FOUND, "PARKING_LOT_NOT_FOUND", "요청한 주차장이 없습니다.", List.of());
        }
        return new Problem(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "도착 예정 시각과 주차 시간을 확인하세요.", List.of());
    }

    public record FieldIssue(String field, String code) {}

    public static final class Problem extends ProblemDetail {
        private final String code;
        private final UUID requestId;
        private final List<FieldIssue> fieldErrors;

        private Problem(HttpStatus status, String code, String detail, List<FieldIssue> issues) {
            super(status.value());
            this.code = code;
            requestId = RequestTracing.currentId();
            fieldErrors = issues;
            setType(URI.create("urn:parkpredict:problem:" + code.toLowerCase(java.util.Locale.ROOT)));
            setTitle(status.getReasonPhrase());
            setDetail(detail);
            setInstance(URI.create("urn:parkpredict:request:" + requestId));
        }

        public String getCode() { return code; }
        public UUID getRequestId() { return requestId; }
        public List<FieldIssue> getFieldErrors() { return fieldErrors; }
    }
}
