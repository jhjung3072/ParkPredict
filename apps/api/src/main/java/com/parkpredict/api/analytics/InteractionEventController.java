package com.parkpredict.api.analytics;

import com.parkpredict.api.observability.RequestTracing;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.net.URI;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/analytics/events")
class InteractionEventController {
    private final InteractionEventCodec codec;
    private final ObjectProvider<InteractionEventPublisher> publisher;

    InteractionEventController(InteractionEventCodec codec, ObjectProvider<InteractionEventPublisher> publisher) {
        this.codec = codec;
        this.publisher = publisher;
    }

    @Operation(summary = "탐색 행동 이벤트 발행", description = "Kafka 승인 확인 후에만 202를 반환합니다. 본문 최대 4096바이트.",
        requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(required = true,
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = InteractionEvent.Input.class))))
    @ApiResponse(responseCode = "202", description = "브로커 승인", content = @Content(schema = @Schema(implementation = Receipt.class)))
    @ApiResponse(responseCode = "400", description = "지원하지 않는 이벤트 계약", content = @Content(
        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE, schema = @Schema(implementation = EventProblem.class)))
    @ApiResponse(responseCode = "413", description = "본문 크기 초과", content = @Content(
        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE, schema = @Schema(implementation = EventProblem.class)))
    @ApiResponse(responseCode = "415", description = "지원하지 않는 콘텐츠 유형", content = @Content)
    @ApiResponse(responseCode = "503", description = "기능 비활성, 처리 한도 또는 발행 결과 미확인",
        content = @Content(mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE, schema = @Schema(implementation = EventProblem.class)))
    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    CompletableFuture<ResponseEntity<?>> publish(HttpServletRequest request) {
        var requestId = RequestTracing.id(request);
        var target = publisher.getIfAvailable();
        if (target == null) return done(problem(requestId, HttpStatus.SERVICE_UNAVAILABLE, "ANALYTICS_DISABLED", "분석 기능이 비활성 상태입니다."));
        if (request.getContentLengthLong() > InteractionEventCodec.MAX_BYTES) return done(tooLarge(requestId));

        InteractionEvent event;
        try {
            var bytes = request.getInputStream().readNBytes(InteractionEventCodec.MAX_BYTES + 1);
            if (bytes.length > InteractionEventCodec.MAX_BYTES) return done(tooLarge(requestId));
            event = codec.readInput(bytes, Instant.now());
        } catch (IOException | InteractionEventCodec.InvalidEvent e) {
            return done(problem(requestId, HttpStatus.BAD_REQUEST, "INVALID_EVENT", "이벤트 계약을 확인하세요."));
        }
        return target.publish(event).thenApply(outcome -> switch (outcome) {
            case ACCEPTED -> ResponseEntity.accepted().cacheControl(CacheControl.noStore()).body(new Receipt(event.eventId()));
            case BUSY -> problem(requestId, HttpStatus.SERVICE_UNAVAILABLE, "ANALYTICS_BUSY", "분석 처리 한도에 도달했습니다.");
            case UNCONFIRMED -> problem(requestId, HttpStatus.SERVICE_UNAVAILABLE, "PUBLISH_UNCONFIRMED", "브로커의 발행 승인 여부를 확인하지 못했습니다.");
        });
    }

    private ResponseEntity<?> tooLarge(UUID requestId) {
        return problem(requestId, HttpStatus.CONTENT_TOO_LARGE, "EVENT_TOO_LARGE", "이벤트 본문의 크기 한도를 확인하세요.");
    }

    private CompletableFuture<ResponseEntity<?>> done(ResponseEntity<?> response) {
        return CompletableFuture.completedFuture(response);
    }

    private ResponseEntity<ProblemDetail> problem(UUID requestId, HttpStatus status, String code, String detail) {
        var problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setType(URI.create("urn:parkpredict:problem:" + code.toLowerCase(Locale.ROOT)));
        problem.setInstance(URI.create("urn:parkpredict:request:" + requestId));
        problem.setProperty("code", code);
        problem.setProperty("requestId", requestId);
        problem.setProperty("fieldErrors", List.of());
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).contentType(MediaType.APPLICATION_PROBLEM_JSON).body(problem);
    }

    record Receipt(@Schema(format = "uuid") String eventId) {}

    @Schema(name = "InteractionEventProblem")
    record EventProblem(URI type, String title, int status, String detail, URI instance,
                        String code, UUID requestId, List<FieldIssue> fieldErrors) {}
    record FieldIssue(String field, String code) {}
}
