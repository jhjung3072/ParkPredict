package com.parkpredict.api.parking;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import org.locationtech.jts.geom.Point;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;

@Entity
@Table(name = "parking_lot")
public class ParkingLot {
    @Id
    private UUID id;
    private String sourceCode;
    private String externalId;
    private String name;
    private String roadAddress;
    private String lotAddress;
    private String ownership;
    private String lotType;
    private Integer totalSpaces;
    private Boolean accessibleParking;
    @Column(columnDefinition = "geometry(Point,4326)")
    private Point location;
    private String locationStatus;
    private String feeType;
    @JdbcTypeCode(SqlTypes.JSON)
    private Map<String, Object> operatingHours;
    @JdbcTypeCode(SqlTypes.JSON)
    private Map<String, Object> feeTerms;
    private String managerName;
    private String providerCode;
    private String providerName;
    private LocalDate referenceDate;
    private Instant createdAt;
    private Instant updatedAt;

    protected ParkingLot() {}

    public UUID getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public Point getLocation() {
        return location;
    }

    ParkingSearchResult.Detail toDetail() {
        return new ParkingSearchResult.Detail(id, name, roadAddress, lotAddress, ownership, lotType, totalSpaces, feeType,
            accessibleParking, locationStatus, location == null ? null : location.getX(),
            location == null ? null : location.getY(), sourceCode, referenceDate, managerName, providerName,
            operatingHours, feeTerms);
    }
}
