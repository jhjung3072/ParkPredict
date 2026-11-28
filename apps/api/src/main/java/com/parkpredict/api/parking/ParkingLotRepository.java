package com.parkpredict.api.parking;

import org.springframework.data.repository.Repository;

import java.util.Optional;
import java.util.UUID;

public interface ParkingLotRepository extends Repository<ParkingLot, UUID> {
    Optional<ParkingLot> findById(UUID id);
    Optional<ParkingLot> findBySourceCodeAndExternalId(String sourceCode, String externalId);
}
