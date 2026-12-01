package com.parkpredict.api.parking;

import com.parkpredict.api.observability.SentryFailures;
import com.querydsl.core.BooleanBuilder;
import com.querydsl.core.types.Expression;
import com.querydsl.core.types.dsl.BooleanExpression;
import com.querydsl.core.types.dsl.Expressions;
import com.querydsl.core.types.dsl.NumberExpression;
import com.querydsl.jpa.impl.JPAQueryFactory;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.locationtech.jts.geom.Point;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Repository
class ParkingSearchRepository {
    private static final QParkingLot LOT = QParkingLot.parkingLot;
    private static final List<Expression<?>> PROJECTION = List.of(LOT.id, LOT.name, LOT.roadAddress, LOT.lotAddress,
        LOT.ownership, LOT.lotType, LOT.totalSpaces, LOT.feeType, LOT.accessibleParking, LOT.locationStatus, LOT.location);

    @PersistenceContext
    private EntityManager entityManager;

    UUID revision() {
        return (UUID) entityManager.createNativeQuery("""
            SELECT coalesce((
                SELECT id FROM parkpredict.import_run WHERE status = 'SUCCEEDED'
                ORDER BY finished_at DESC, id DESC LIMIT 1
            ), CAST('00000000-0000-0000-0000-000000000000' AS uuid))
            """, UUID.class).getSingleResult();
    }

    List<ParkingSearchResult.Item> search(ParkingSearchCriteria criteria, ParkingSearchCursor cursor) {
        var distance = distance(criteria.target());
        var projection = new ArrayList<>(PROJECTION);
        if (distance != null) projection.add(distance);

        var query = new JPAQueryFactory(entityManager).select(projection.toArray(Expression<?>[]::new))
            .from(LOT).where(predicates(criteria), after(criteria.sort(), cursor, distance))
            .limit(criteria.limit() + 1L);

        switch (criteria.sort()) {
            case ID -> query.orderBy(LOT.id.asc());
            case NAME -> query.orderBy(LOT.name.asc(), LOT.id.asc());
            case SPACES -> query.orderBy(LOT.totalSpaces.desc().nullsLast(), LOT.id.asc());
            case DISTANCE -> query.orderBy(distance.asc(), LOT.id.asc());
        }

        return SentryFailures.sql(query::fetch).stream().map(row -> {
            Point position = row.get(LOT.location);
            return new ParkingSearchResult.Item(row.get(LOT.id), row.get(LOT.name), row.get(LOT.roadAddress),
                row.get(LOT.lotAddress), row.get(LOT.ownership), row.get(LOT.lotType), row.get(LOT.totalSpaces),
                row.get(LOT.feeType), row.get(LOT.accessibleParking), row.get(LOT.locationStatus),
                position == null ? null : position.getX(), position == null ? null : position.getY(),
                distance == null ? null : row.get(distance));
        }).toList();
    }

    List<ParkingRecommendationCatalog.Candidate> candidates(List<UUID> ids, double longitude, double latitude) {
        var distance = distance(new ParkingSearchCriteria.Position(longitude, latitude));
        return new JPAQueryFactory(entityManager).select(LOT.id, LOT.name, LOT.totalSpaces, distance)
            .from(LOT).where(LOT.id.in(ids)).fetch().stream().map(row ->
                new ParkingRecommendationCatalog.Candidate(row.get(LOT.id), row.get(LOT.name),
                    row.get(LOT.totalSpaces), row.get(distance))).toList();
    }

    private static BooleanBuilder predicates(ParkingSearchCriteria criteria) {
        var filters = new BooleanBuilder();
        if (criteria.name() != null) filters.and(LOT.name.containsIgnoreCase(criteria.name()));
        if (criteria.address() != null) filters.and(LOT.roadAddress.containsIgnoreCase(criteria.address())
            .or(LOT.lotAddress.containsIgnoreCase(criteria.address())));
        if (criteria.ownership() != null) filters.and(LOT.ownership.eq(criteria.ownership()));
        if (criteria.lotType() != null) filters.and(LOT.lotType.eq(criteria.lotType()));
        if (criteria.feeType() != null) filters.and(LOT.feeType.eq(criteria.feeType()));
        if (criteria.minSpaces() != null) filters.and(LOT.totalSpaces.goe(criteria.minSpaces()));
        if (criteria.accessibleParking() != null) filters.and(LOT.accessibleParking.eq(criteria.accessibleParking()));
        if (criteria.validLocation() != null) filters.and(criteria.validLocation() ? LOT.location.isNotNull() : LOT.location.isNull());

        switch (criteria.mode()) {
            case LIST -> { }
            case BBOX -> {
                var box = criteria.box();
                filters.and(LOT.location.isNotNull()).and(Expressions.booleanTemplate(
                    "parking_bbox({0}, {1}, {2}, {3}, {4})", LOT.location,
                    Expressions.constant(box.west()), Expressions.constant(box.south()),
                    Expressions.constant(box.east()), Expressions.constant(box.north())));
            }
            case RADIUS -> {
                var target = criteria.target();
                filters.and(LOT.location.isNotNull()).and(Expressions.booleanTemplate(
                    "parking_radius({0}, {1}, {2}, {3})", LOT.location,
                    Expressions.constant(target.longitude()), Expressions.constant(target.latitude()),
                    Expressions.constant(criteria.radius())));
            }
        }
        return filters;
    }

    private static BooleanExpression after(ParkingSearchCriteria.Sort sort, ParkingSearchCursor cursor,
                                           NumberExpression<Double> distance) {
        if (cursor == null) return null;
        var laterId = LOT.id.gt(cursor.id());
        return switch (sort) {
            case ID -> laterId;
            case NAME -> LOT.name.gt(cursor.name()).or(LOT.name.eq(cursor.name()).and(laterId));
            case SPACES -> cursor.spaces() == null
                ? LOT.totalSpaces.isNull().and(laterId)
                : LOT.totalSpaces.lt(cursor.spaces()).or(LOT.totalSpaces.eq(cursor.spaces()).and(laterId))
                    .or(LOT.totalSpaces.isNull());
            case DISTANCE -> distance.gt(cursor.distance()).or(distance.eq(cursor.distance()).and(laterId));
        };
    }

    private static NumberExpression<Double> distance(ParkingSearchCriteria.Position target) {
        if (target == null) return null;
        return Expressions.numberTemplate(Double.class, "parking_distance({0}, {1}, {2})", LOT.location,
            Expressions.constant(target.longitude()), Expressions.constant(target.latitude()));
    }
}
