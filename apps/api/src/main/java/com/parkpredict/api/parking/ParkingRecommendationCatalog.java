package com.parkpredict.api.parking;

import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ParkingRecommendationCatalog {
    private final ParkingSearchRepository repository;

    ParkingRecommendationCatalog(ParkingSearchRepository repository) { this.repository = repository; }

    @Transactional(readOnly = true)
    public List<Candidate> find(List<UUID> ids, double longitude, double latitude) {
        return repository.candidates(ids, longitude, latitude);
    }

    public record Candidate(UUID id, String name, Integer totalSpaces, Double distanceM) {}
}
